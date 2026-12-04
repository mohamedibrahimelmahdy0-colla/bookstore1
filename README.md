# Prism & Pages Bookstore

Local run (Node.js 22.13+, no install needed):

    node server/server.js

Open http://localhost:3000. Data is stored in server/data/bookstore.db.

Cloud database (permanent data): set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN,
run `npm install`, then start the server. See db.js.

Optional env vars: PORT, JWT_SECRET, CORS_ORIGIN, DATA_DIR
