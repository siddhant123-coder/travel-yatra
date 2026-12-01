import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const STORE_PATH = fileURLToPath(new URL('../prisma/local-db.json', import.meta.url));

const EMPTY_STORE = () => ({
  users: [],
  wishlistItems: [],
  cartItems: [],
  bookings: [],
  tripRequests: [],
});

function genId(prefix = 'loc') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function loadStore() {
  try {
    if (!fs.existsSync(STORE_PATH)) return EMPTY_STORE();
    const parsed = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      wishlistItems: Array.isArray(parsed.wishlistItems) ? parsed.wishlistItems : [],
      cartItems: Array.isArray(parsed.cartItems) ? parsed.cartItems : [],
      bookings: Array.isArray(parsed.bookings) ? parsed.bookings : [],
      tripRequests: Array.isArray(parsed.tripRequests) ? parsed.tripRequests : [],
    };
  } catch {
    return EMPTY_STORE();
  }
}

function saveStore(store) {
  fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true });
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf8');
}

export function isDbOfflineError(err) {
  const code = err?.code || '';
  const msg = String(err?.message || '');
  return (
    code === 'P1001' ||
    code === 'P1002' ||
    code === 'P1008' ||
    code === 'P1017' ||
    /Can't reach database server|ECONNREFUSED|ETIMEDOUT|ECONNRESET|ENOTFOUND|Connection terminated/i.test(msg)
  );
}

let useLocalUntil = 0;

export async function runWithDb(pgFn, localFn) {
  const now = Date.now();
  if (now >= useLocalUntil) {
    try {
      return await pgFn();
    } catch (err) {
      if (!isDbOfflineError(err)) throw err;
      useLocalUntil = Date.now() + 30000;
      console.warn('[DB] Neon PostgreSQL unreachable — using local fallback store (server/prisma/local-db.json) for 30s.');
    }
  }
  const store = loadStore();
  const result = await localFn(store, genId);
  saveStore(store);
  return result;
}
