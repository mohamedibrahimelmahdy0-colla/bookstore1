/**
 * Prism & Pages — Backend (zero dependencies)
 * Requires Node.js 22.13+. Data lives in Turso if TURSO_DATABASE_URL is set,
 * otherwise in a local SQLite file (see db.js).
 * Run:  node server/server.js     then open http://localhost:3000
 */
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { openDb } = require('./db');

const PORT = Number(process.env.PORT) || 3000;
const ROOT = path.resolve(__dirname, '..');            // static site root
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');   // only used for the local secret file
const TOKEN_TTL = 60 * 60 * 24 * 7;                    // 7 days (seconds)
const MAX_BODY = 100 * 1024;
const FREE_SHIPPING_THRESHOLD = 50;
const SHIPPING_FEE = 6;
const PROMO_CODES = { PRISM20: 0.2, READ10: 0.1 };

fs.mkdirSync(DATA_DIR, { recursive: true });

/* ---------- secret for signing tokens (persisted) ---------- */
function loadSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const f = path.join(DATA_DIR, '.secret');
  if (fs.existsSync(f)) return fs.readFileSync(f, 'utf8');
  const s = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(f, s, { mode: 0o600 });
  return s;
}
const SECRET = loadSecret();

/* ---------- database ---------- */
let db;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS books (
    id INTEGER PRIMARY KEY, data TEXT NOT NULL,
    rating REAL NOT NULL, reviews_count INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    book_id INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
    user TEXT NOT NULL, rating INTEGER NOT NULL,
    date TEXT NOT NULL, comment TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE, pass_salt TEXT NOT NULL, pass_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS orders (
    order_id TEXT PRIMARY KEY, user_id TEXT, guest_id TEXT,
    status TEXT NOT NULL, created_at TEXT NOT NULL, payload TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS newsletter (
    email TEXT PRIMARY KEY, created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY, name TEXT, email TEXT, topic TEXT,
    message TEXT, created_at TEXT NOT NULL
  );
`;

/* seed the catalog from js/data.js the first time */
async function seed() {
  const { n } = await db.get('SELECT COUNT(*) AS n FROM books');
  if (n > 0) return;
  const src = fs.readFileSync(path.join(ROOT, 'js', 'data.js'), 'utf8');
  const { INITIAL_BOOKS } = vm.runInNewContext(src + '\n;({ INITIAL_BOOKS })');
  const stmts = [];
  for (const b of INITIAL_BOOKS) {
    const { reviews = [], rating, reviewsCount, ...rest } = b;
    stmts.push(['INSERT OR IGNORE INTO books (id, data, rating, reviews_count) VALUES (?,?,?,?)',
      [b.id, JSON.stringify(rest), rating, reviewsCount]]);
    // oldest first so ORDER BY id DESC returns newest first
    [...reviews].reverse().forEach(r => stmts.push(
      ['INSERT INTO reviews (book_id, user, rating, date, comment) VALUES (?,?,?,?,?)',
        [b.id, r.user, r.rating, r.date, r.comment]]));
  }
  await db.batch(stmts);
  console.log(`Seeded ${INITIAL_BOOKS.length} books.`);
}

/* ---------- helpers ---------- */
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const b64 = (b) => Buffer.from(b).toString('base64url');
const nowISO = () => new Date().toISOString();
const clean = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const isEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 254;

function signToken(user) {
  const header = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64(JSON.stringify({ sub: user.id, exp: Math.floor(Date.now() / 1000) + TOKEN_TTL }));
  const sig = crypto.createHmac('sha256', SECRET).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${sig}`;
}
function verifyToken(token) {
  const parts = String(token).split('.');
  if (parts.length !== 3) return null;
  const expected = crypto.createHmac('sha256', SECRET).update(`${parts[0]}.${parts[1]}`).digest();
  const given = Buffer.from(parts[2], 'base64url');
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    const p = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
    return p.exp > Date.now() / 1000 ? p : null;
  } catch { return null; }
}
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}
async function authUser(req) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Bearer ')) return null;
  const p = verifyToken(h.slice(7));
  if (!p) return null;
  return (await db.get('SELECT id, name, email FROM users WHERE id = ?', [p.sub])) || null;
}
function guestId(req) {
  const g = String(req.headers['x-guest-id'] || '');
  return /^[A-Za-z0-9_-]{8,64}$/.test(g) ? g : null;
}
function publicUser(u) { return { id: u.id, name: u.name, email: u.email, token: signToken(u) }; }

/* simple in-memory rate limit: max N hits per window per ip+key */
const hits = new Map();
function rateLimit(req, key, max, windowMs) {
  const k = `${req.socket.remoteAddress}|${key}`;
  const now = Date.now();
  const arr = (hits.get(k) || []).filter(t => now - t < windowMs);
  if (arr.length >= max) throw new HttpError(429, 'Too many attempts, please try again later');
  arr.push(now);
  hits.set(k, arr);
}

/* ---------- books ---------- */
let booksCache = null;                 // avoids hitting the database on every page view
const invalidateBooks = () => { booksCache = null; };

async function loadBooks() {
  if (booksCache) return booksCache;
  const rows = await db.all('SELECT * FROM books ORDER BY id');
  const revs = await db.all('SELECT book_id, user, rating, date, comment FROM reviews ORDER BY id DESC');
  const byBook = new Map();
  for (const r of revs) {
    if (!byBook.has(r.book_id)) byBook.set(r.book_id, []);
    byBook.get(r.book_id).push({ user: r.user, rating: r.rating, date: r.date, comment: r.comment });
  }
  booksCache = rows.map(r => ({
    ...JSON.parse(r.data), id: r.id, rating: r.rating,
    reviewsCount: r.reviews_count, reviews: byBook.get(r.id) || []
  }));
  return booksCache;
}
async function getBook(id) { return (await loadBooks()).find(b => b.id === id) || null; }

function getFormatPrice(base, format) {
  if (format === 'eBook') return Math.round(base * 0.8);
  if (format === 'Audiobook') return Math.round(base * 0.9);
  return base;
}

/* ---------- route handlers ---------- */
const routes = [];
const route = (method, pattern, handler) => routes.push({ method, re: new RegExp(`^${pattern}$`), handler });

route('GET', '/api/health', () => ({ ok: true }));

route('GET', '/api/books', async ({ query }) => {
  let books = await loadBooks();
  const { category, author, search } = Object.fromEntries(query);
  if (category && category !== 'all') books = books.filter(b => b.category === category);
  if (author) books = books.filter(b => b.author === author);
  if (search) {
    const q = search.toLowerCase();
    books = books.filter(b => [b.title, b.author, b.category].some(v => String(v).toLowerCase().includes(q)));
  }
  return books;
});

route('GET', '/api/books/(\\d+)', async ({ params }) => {
  const b = await getBook(Number(params[0]));
  if (!b) throw new HttpError(404, 'Book not found');
  return b;
});

route('POST', '/api/books/(\\d+)/reviews', async ({ params, body, user }) => {
  const id = Number(params[0]);
  if (!(await db.get('SELECT 1 AS ok FROM books WHERE id = ?', [id]))) throw new HttpError(404, 'Book not found');
  const rating = Math.round(Number(body.rating));
  const comment = clean(body.comment, 1000);
  if (!(rating >= 1 && rating <= 5)) throw new HttpError(400, 'Rating must be between 1 and 5');
  if (comment.length < 2) throw new HttpError(400, 'Please write a comment');
  const review = {
    user: user ? user.name : (clean(body.user, 60) || 'Guest Reader'),
    rating, date: nowISO().slice(0, 10), comment
  };
  // the average is updated inside SQL so two simultaneous reviews can't overwrite each other
  await db.batch([
    ['INSERT INTO reviews (book_id, user, rating, date, comment) VALUES (?,?,?,?,?)',
      [id, review.user, review.rating, review.date, review.comment]],
    ['UPDATE books SET rating = ROUND((rating * reviews_count + ?) / (reviews_count + 1), 1), reviews_count = reviews_count + 1 WHERE id = ?',
      [rating, id]]
  ]);
  invalidateBooks();
  return { book: await getBook(id), review };
});

route('POST', '/api/auth/register', async ({ req, body }) => {
  rateLimit(req, 'auth', 10, 15 * 60 * 1000);
  const name = clean(body.name, 60), email = clean(body.email, 254).toLowerCase(), password = String(body.password || '');
  if (name.length < 2) throw new HttpError(400, 'Please enter your name');
  if (!isEmail(email)) throw new HttpError(400, 'Please enter a valid email');
  if (password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
  if (await db.get('SELECT 1 AS ok FROM users WHERE email = ?', [email])) throw new HttpError(409, 'This email is already registered');
  const { salt, hash } = hashPassword(password);
  const user = { id: 'usr_' + crypto.randomUUID(), name, email };
  try {
    await db.run('INSERT INTO users (id, name, email, pass_salt, pass_hash, created_at) VALUES (?,?,?,?,?,?)',
      [user.id, name, email, salt, hash, nowISO()]);
  } catch (e) {
    if (/UNIQUE/i.test(String(e.message))) throw new HttpError(409, 'This email is already registered');
    throw e;
  }
  return publicUser(user);
});

route('POST', '/api/auth/login', async ({ req, body }) => {
  rateLimit(req, 'auth', 10, 15 * 60 * 1000);
  const email = clean(body.email, 254).toLowerCase(), password = String(body.password || '');
  const row = await db.get('SELECT * FROM users WHERE email = ?', [email]);
  const fail = new HttpError(401, 'Invalid email or password');
  if (!row) { hashPassword(password, 'x'.repeat(32)); throw fail; }  // keep timing similar
  const { hash } = hashPassword(password, row.pass_salt);
  const ok = crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(row.pass_hash, 'hex'));
  if (!ok) throw fail;
  return publicUser(row);
});

route('GET', '/api/auth/me', ({ user }) => {
  if (!user) throw new HttpError(401, 'Not signed in');
  return user;
});

route('POST', '/api/orders', async ({ body, user, guest }) => {
  const c = body.customer || {};
  const customer = {
    name: clean(c.name, 100), phone: clean(c.phone, 40),
    city: clean(c.city, 100), address: clean(c.address, 300)
  };
  if (!customer.name || !customer.city || !customer.address) throw new HttpError(400, 'Please complete the shipping details');
  const methods = ['Credit / Debit Card', 'Digital Wallet', 'Cash on Delivery'];
  const paymentMethod = methods.includes(body.paymentMethod) ? body.paymentMethod : null;
  if (!paymentMethod) throw new HttpError(400, 'Invalid payment method');
  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) throw new HttpError(400, 'Your cart is empty');

  // Prices and totals are recomputed on the server — never trust the browser.
  const formats = ['Hardcover', 'eBook', 'Audiobook'];
  const items = [];
  const catalog = new Map((await loadBooks()).map(b => [b.id, b]));
  let subtotal = 0, hasPhysical = false;
  for (const it of body.items) {
    const book = catalog.get(Number(it.bookId));
    if (!book) throw new HttpError(400, 'A book in your cart no longer exists');
    const format = formats.includes(it.format) ? it.format : 'Hardcover';
    const qty = Math.max(1, Math.min(20, Math.floor(Number(it.qty)) || 1));
    if (!book.inStock) throw new HttpError(409, `"${book.title}" is out of stock`);
    const unitPrice = getFormatPrice(book.price, format);
    subtotal += unitPrice * qty;
    if (format === 'Hardcover') hasPhysical = true;
    items.push({ bookId: Number(it.bookId), title: book.title, format, qty, unitPrice });
  }
  const code = clean(body.promoCode, 30).toUpperCase();
  const rate = PROMO_CODES[code] || 0;
  const discount = Math.round(subtotal * rate);
  const afterDiscount = subtotal - discount;
  const shipping = !hasPhysical || afterDiscount >= FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_FEE;
  const totals = { subtotal, discount, shipping, total: afterDiscount + shipping };

  const orderId = 'PRM-' + crypto.randomInt(100000, 1000000);
  const createdAt = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  const order = { orderId, createdAt, status: 'Processing', customer, paymentMethod, items, totals, promoCode: rate ? code : null };
  await db.run('INSERT INTO orders (order_id, user_id, guest_id, status, created_at, payload) VALUES (?,?,?,?,?,?)',
    [orderId, user?.id ?? null, guest, order.status, nowISO(), JSON.stringify(order)]);
  return order;
});

route('GET', '/api/orders', async ({ user, guest }) => {
  if (!user && !guest) return [];
  const rows = await db.all(
    'SELECT payload, status FROM orders WHERE (user_id IS NOT NULL AND user_id = ?) OR (guest_id IS NOT NULL AND guest_id = ?) ORDER BY created_at DESC',
    [user?.id ?? '', guest ?? '']);
  return rows.map(r => ({ ...JSON.parse(r.payload), status: r.status }));
});

route('POST', '/api/newsletter', async ({ req, body }) => {
  rateLimit(req, 'newsletter', 10, 60 * 60 * 1000);
  const email = clean(body.email, 254).toLowerCase();
  if (!isEmail(email)) throw new HttpError(400, 'Please enter a valid email');
  await db.run('INSERT OR IGNORE INTO newsletter (email, created_at) VALUES (?,?)', [email, nowISO()]);
  return { ok: true, email };
});

route('POST', '/api/contact', async ({ req, body }) => {
  rateLimit(req, 'contact', 10, 60 * 60 * 1000);
  const m = {
    name: clean(body.name, 100), email: clean(body.email, 254).toLowerCase(),
    topic: clean(body.topic, 100), message: clean(body.message, 3000)
  };
  if (!m.name || !isEmail(m.email) || m.message.length < 3) throw new HttpError(400, 'Please complete the form');
  const saved = { id: 'MSG-' + Date.now(), ...m, createdAt: nowISO() };
  await db.run('INSERT INTO messages (id, name, email, topic, message, created_at) VALUES (?,?,?,?,?,?)',
    [saved.id, m.name, m.email, m.topic, m.message, saved.createdAt]);
  return saved;
});

/* ---------- http plumbing ---------- */
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new HttpError(413, 'Request too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new HttpError(400, 'Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

function send(res, status, data, extra = {}) {
  const body = typeof data === 'string' ? data : JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': typeof data === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    ...extra
  });
  res.end(body);
}

async function handleApi(req, res, url) {
  const match = routes.map(r => ({ r, m: r.re.exec(url.pathname) })).filter(x => x.m);
  if (!match.length) throw new HttpError(404, 'Endpoint not found');
  const hit = match.find(x => x.r.method === req.method);
  if (!hit) throw new HttpError(405, 'Method not allowed');
  const body = req.method === 'POST' ? await readBody(req) : {};
  const result = await hit.r.handler({
    req, body, query: url.searchParams, params: hit.m.slice(1),
    user: await authUser(req), guest: guestId(req)
  });
  send(res, req.method === 'POST' ? 201 : 200, result, { 'Cache-Control': 'no-store' });
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.webp': 'image/webp', '.woff2': 'font/woff2'
};

function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { return send(res, 400, 'Bad request'); }
  if (rel === '/') rel = '/index.html';
  const file = path.resolve(ROOT, '.' + rel);
  const inRoot = file === ROOT || file.startsWith(ROOT + path.sep);
  const blocked = file.startsWith(path.join(ROOT, 'server') + path.sep);   // never expose db / secret / source
  const ext = path.extname(file).toLowerCase();
  if (!inRoot || blocked || !MIME[ext]) return send(res, 404, 'Not found');
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, 'Not found');
    res.writeHead(200, { 'Content-Type': MIME[ext], 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : buf);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (process.env.CORS_ORIGIN) {   // only needed if the frontend is hosted on another origin
    res.setHeader('Access-Control-Allow-Origin', process.env.CORS_ORIGIN);
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Guest-Id');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  }
  try {
    if (url.pathname.startsWith('/api/')) await handleApi(req, res, url);
    else serveStatic(req, res, url);
  } catch (err) {
    if (err instanceof HttpError) return send(res, err.status, { error: err.message });
    console.error(err);
    send(res, 500, { error: 'Internal server error' });
  }
});

(async () => {
  db = await openDb();
  await db.exec(SCHEMA);
  await seed();
  server.listen(PORT, () => console.log(`Prism & Pages running on http://localhost:${PORT} (database: ${db.kind})`));
})().catch((err) => { console.error('Startup failed:', err); process.exit(1); });

process.on('SIGINT', () => { try { db?.close(); } catch {} process.exit(0); });
