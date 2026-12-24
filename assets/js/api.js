import { config, demo } from './config.js';
export { demo };

// ---- Demo: the real schema.sql running in a Postgres inside this browser. Nothing leaves the device.
const VERSION = 2;
const DEMO_USERS = { owner: '00000000-0000-0000-0000-000000000001', client: '00000000-0000-0000-0000-000000000002' };
const dbName = () => `thk-demo-${VERSION}-${localStorage.getItem('thk.demo.run') || 0}`;
let dbReady;
const demoDb = () => (dbReady ??= (async () => {
  const { PGliteWorker } = await import('./pglite/worker/index.js');
  const db = await PGliteWorker.create(new Worker(new URL('./demo-worker.js', import.meta.url), { type: 'module' }), { dataDir: 'idb://' + dbName(), id: dbName() });
  localStorage.setItem('thk.demo.started', dbName());
  return db;
})().catch((e) => { dbReady = null; throw e; }));
export const demoStarted = () => localStorage.getItem('thk.demo.started') === dbName();
export const resetDemo = () => {
  localStorage.setItem('thk.demo.run', String(Number(localStorage.getItem('thk.demo.run') || 0) + 1));
  sessionStorage.removeItem('thk.demo.role');
};

async function demoRpc(name, args) {
  const db = await demoDb();
  const uid = DEMO_USERS[sessionStorage.getItem('thk.demo.role')] || '';
  const keys = Object.keys(args);
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.uid', $1, true)`, [uid]);
    await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
    const { rows } = await tx.query(`select ${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, keys.map((k) => args[k]));
    return rows[0].r;
  });
}

// ---- Live: Supabase over plain HTTPS.
const KEY = 'thk.session';
const saved = () => JSON.parse(localStorage.getItem(KEY) || 'null');
const store = (s) => localStorage.setItem(KEY, JSON.stringify({ access: s.access_token, refresh: s.refresh_token, until: Date.now() + (s.expires_in - 60) * 1000 }));

async function http(path, { headers = {}, ...rest } = {}) {
  const r = await fetch(config.supabaseUrl + path, { ...rest, headers: { apikey: config.supabaseKey, ...headers } });
  const text = await r.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!r.ok) throw Object.assign(new Error(body?.message || body?.msg || body?.error_description || 'http_' + r.status), { status: r.status });
  return body;
}
const auth = (grant, data) => http('/auth/v1/token?grant_type=' + grant, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }).then(store);

let refreshing;
async function token() {
  const s = saved();
  if (!s) return null;
  if (Date.now() < s.until) return s.access;
  refreshing ??= auth('refresh_token', { refresh_token: s.refresh })
    .catch((e) => { if (e.status) localStorage.removeItem(KEY); throw e.status ? new Error('not_allowed') : e; })
    .finally(() => { refreshing = null; });
  await refreshing;
  return saved().access;
}

// ---- Used by the pages
export async function rpc(name, args = {}, { visitor = false } = {}) {
  if (demo) return demoRpc(name, args);
  const t = visitor ? null : await token();
  return http('/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(t && { Authorization: 'Bearer ' + t }) }, body: JSON.stringify(args) });
}
export const signedIn = () => (demo ? !!sessionStorage.getItem('thk.demo.role') : !!saved());
export const signIn = (email, password) => auth('password', { email, password });
export const demoSignIn = (role) => sessionStorage.setItem('thk.demo.role', role);
export async function signOut() {
  if (demo) return sessionStorage.removeItem('thk.demo.role');
  const t = await token().catch(() => null);
  localStorage.removeItem(KEY);
  if (t) await http('/auth/v1/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + t } }).catch(() => {});
}
export async function shopData() {
  // The demo catalogue shows at once; the browser database only starts when it is needed.
  if (demo && !demoStarted()) return (await fetch(new URL('../demo/shop.json', import.meta.url))).json();
  return rpc('shop_data', {}, { visitor: true });
}
export async function uploadPhoto(file) {
  const bmp = await createImageBitmap(file), k = Math.min(1, 900 / Math.max(bmp.width, bmp.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  if (demo) return c.toDataURL('image/webp', 0.8);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/webp', 0.85));
  const name = crypto.randomUUID() + '.webp', t = await token();
  await http('/storage/v1/object/products/' + name, { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': blob.type }, body: blob });
  return `${config.supabaseUrl}/storage/v1/object/public/products/${name}`;
}
