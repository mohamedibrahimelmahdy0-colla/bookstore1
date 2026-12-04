/**
 * Backend-Ready API Service Layer (Prism & Pages)
 * -------------------------------------------------------------------
 * When connecting your real backend (Node/Express, Laravel, Django, FastAPI):
 * 1. Set USE_MOCK = false
 * 2. Set BASE_URL to your backend API root (e.g., 'https://api.prismpages.com/api')
 */

const API_CONFIG = {
  USE_MOCK: false,   // false = talk to the real backend (server/server.js)
  BASE_URL: '/api',
  STORAGE_KEYS: {
    BOOKS: 'prism_books_v1',
    USER: 'prism_user_v1',
    ORDERS: 'prism_orders_v1',
    WISHLIST: 'prism_wishlist_v1',
    CART: 'prism_cart_v1',
    THEME: 'prism_theme_v1',
    MESSAGES: 'prism_messages_v1',
    GUEST: 'prism_guest_v1'
  }
};

/** Anonymous id so guests can see their own orders on this device. */
function getGuestId() {
  let id = localStorage.getItem(API_CONFIG.STORAGE_KEYS.GUEST);
  if (!id) {
    id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2)).replace(/[^A-Za-z0-9_-]/g, '');
    localStorage.setItem(API_CONFIG.STORAGE_KEYS.GUEST, id);
  }
  return id;
}

/** Single place that talks to the backend: JSON, auth header, readable errors. */
async function apiRequest(path, { method = 'GET', body } = {}) {
  const headers = { 'X-Guest-Id': getGuestId() };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const user = JSON.parse(localStorage.getItem(API_CONFIG.STORAGE_KEYS.USER) || 'null');
  if (user && user.token) headers['Authorization'] = 'Bearer ' + user.token;

  let res;
  try {
    res = await fetch(API_CONFIG.BASE_URL + path, {
      method, headers, body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new Error('Cannot reach the server. Please try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

function saveSession(user) {
  localStorage.setItem(API_CONFIG.STORAGE_KEYS.USER, JSON.stringify(user));
  return user;
}

const BookstoreAPI = {
  /** GET /api/books */
  async getBooks(filters = {}) {
    if (!API_CONFIG.USE_MOCK) {
      const params = new URLSearchParams(filters);
      return apiRequest('/books?' + params.toString());
    }

    let books = JSON.parse(localStorage.getItem(API_CONFIG.STORAGE_KEYS.BOOKS));
    if (!books || !Array.isArray(books) || books.length === 0) {
      books = structuredClone(INITIAL_BOOKS);
      localStorage.setItem(API_CONFIG.STORAGE_KEYS.BOOKS, JSON.stringify(books));
    }
    return books;
  },

  /** POST /api/books/:id/reviews */
  async addReview(bookId, reviewPayload) {
    if (!API_CONFIG.USE_MOCK) {
      return apiRequest(`/books/${bookId}/reviews`, { method: 'POST', body: reviewPayload });
    }

    const books = await this.getBooks();
    const book = books.find(b => b.id === Number(bookId));
    if (!book) throw new Error('Book not found');

    const newReview = {
      user: reviewPayload.user || 'Guest Reader',
      rating: Number(reviewPayload.rating) || 5,
      date: new Date().toISOString().split('T')[0],
      comment: reviewPayload.comment
    };

    book.reviews.unshift(newReview);
    book.reviewsCount += 1;
    const sum = book.reviews.reduce((acc, r) => acc + r.rating, 0);
    const avg = (book.rating * 3 + sum) / (3 + book.reviews.length);
    book.rating = Number(avg.toFixed(1));

    localStorage.setItem(API_CONFIG.STORAGE_KEYS.BOOKS, JSON.stringify(books));
    return { book, review: newReview };
  },

  /** POST /api/auth/login */
  async login(email, password) {
    if (!API_CONFIG.USE_MOCK) {
      return saveSession(await apiRequest('/auth/login', { method: 'POST', body: { email, password } }));
    }

    const user = {
      id: 'usr_' + Date.now(),
      name: email.split('@')[0] || 'Reader',
      email,
      token: 'mock-jwt-token-' + Math.random().toString(36).slice(2)
    };
    localStorage.setItem(API_CONFIG.STORAGE_KEYS.USER, JSON.stringify(user));
    return user;
  },

  /** POST /api/auth/register */
  async register(name, email, password) {
    if (!API_CONFIG.USE_MOCK) {
      return saveSession(await apiRequest('/auth/register', { method: 'POST', body: { name, email, password } }));
    }

    const user = {
      id: 'usr_' + Date.now(),
      name,
      email,
      token: 'mock-jwt-token-' + Math.random().toString(36).slice(2)
    };
    localStorage.setItem(API_CONFIG.STORAGE_KEYS.USER, JSON.stringify(user));
    return user;
  },

  /** POST /api/orders */
  async createOrder(orderPayload) {
    if (!API_CONFIG.USE_MOCK) {
      return apiRequest('/orders', { method: 'POST', body: orderPayload });
    }

    const orders = JSON.parse(localStorage.getItem(API_CONFIG.STORAGE_KEYS.ORDERS) || '[]');
    const newOrder = {
      orderId: 'PRM-' + Math.floor(100000 + Math.random() * 900000),
      createdAt: new Date().toLocaleDateString('en-US', {
        year: 'numeric', month: 'short', day: 'numeric'
      }),
      status: 'Processing',
      ...orderPayload
    };
    orders.unshift(newOrder);
    localStorage.setItem(API_CONFIG.STORAGE_KEYS.ORDERS, JSON.stringify(orders));
    return newOrder;
  },

  /** GET /api/orders */
  async getOrders() {
    if (!API_CONFIG.USE_MOCK) {
      return apiRequest('/orders');
    }
    return JSON.parse(localStorage.getItem(API_CONFIG.STORAGE_KEYS.ORDERS) || '[]');
  },

  /** POST /api/newsletter */
  async subscribeNewsletter(email) {
    if (!API_CONFIG.USE_MOCK) {
      return apiRequest('/newsletter', { method: 'POST', body: { email } });
    }
    return { ok: true, email };
  },

  /** POST /api/contact */
  async submitContactMessage(payload) {
    if (!API_CONFIG.USE_MOCK) {
      return apiRequest('/contact', { method: 'POST', body: payload });
    }

    const messages = JSON.parse(localStorage.getItem(API_CONFIG.STORAGE_KEYS.MESSAGES) || '[]');
    const saved = { id: 'MSG-' + Date.now(), ...payload, createdAt: new Date().toISOString() };
    messages.unshift(saved);
    localStorage.setItem(API_CONFIG.STORAGE_KEYS.MESSAGES, JSON.stringify(messages));
    return saved;
  }
};
