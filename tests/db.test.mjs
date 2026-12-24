// Runs the real schema in an in-memory Postgres. Usage: node tests/db.test.mjs <folder that has @electric-sql/pglite>
import { readFileSync } from 'node:fs'; import { pathToFileURL } from 'node:url'; import { join } from 'node:path';
import test from 'node:test'; import assert from 'node:assert/strict'; import { randomUUID } from 'node:crypto';
const { PGlite } = await import(pathToFileURL(join(process.env.PGLITE_DIR, 'node_modules/@electric-sql/pglite/dist/index.js')));
const sql = (f) => readFileSync(new URL('../supabase/' + f, import.meta.url), 'utf8');
const OWNER = '00000000-0000-0000-0000-000000000001', CLIENT = '00000000-0000-0000-0000-000000000002', NOBODY = '00000000-0000-0000-0000-000000000003';
const db = new PGlite();
await db.exec(readFileSync(new URL('../assets/js/demo-auth.sql', import.meta.url), 'utf8') + sql('schema.sql') + sql('starter.sql') + sql('demo.sql'));
await db.exec(`insert into profiles values ('${OWNER}','owner','O'),('${CLIENT}','client','C')`);
const as = (who, q, args = []) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.uid', $1, true)`, [who || '']);
  await tx.exec(`set local role ${who ? 'authenticated' : 'anon'}`);
  return (await tx.query(q, args)).rows;
});
const place = (over = {}) => as(null, 'select place_order($1) r', [{ request_key: randomUUID(), name: 'Test Client', phone: '0611111111', city: 'Casablanca', address: 'Rue test 12', items: [{ product_id: 1, qty: 1 }], ...over }]).then((r) => r[0].r);
const stock = async (id) => (await db.query('select stock from products where id=$1', [id])).rows[0].stock;
const status = (id, s) => as(CLIENT, 'select set_order_status($1,$2)', [id, s]);
let n = 10; const phone = () => '06222222' + ++n;

test('visitors cannot touch tables or staff functions, and never see cost prices', async () => {
  for (const t of ['orders', 'products', 'profiles', 'subscriptions', 'ad_spend']) for (const who of [null, NOBODY, CLIENT]) await assert.rejects(as(who, `select * from ${t}`), /permission denied/);
  await assert.rejects(as(null, 'select admin_data()'), /permission denied/);
  await assert.rejects(as(NOBODY, 'select admin_data()'), /not_allowed/);
  await assert.rejects(as(null, `select move_stock(1,5,'delivery','')`), /permission denied/);
  const d = (await as(null, 'select shop_data() r'))[0].r;
  assert.equal(d.products.length, 15); assert.ok(!('cost' in d.products[0]) && !('stock' in d.products[0]));
});
test('client is kept out of owner functions', async () => {
  for (const q of [`owner_report(current_date-5,current_date)`, `save_settings('{}')`, `save_ad_spend('{}')`, `save_template('abc','{}')`, `delete_ad_spend(1)`]) await assert.rejects(as(CLIENT, 'select ' + q), /not_allowed/);
  assert.equal((await as(CLIENT, 'select admin_data() r'))[0].r.role, 'client');
});
test('price comes from the database, double submit makes one order', async () => {
  const key = randomUUID(), p = phone();
  const a = await place({ request_key: key, phone: p, items: [{ product_id: 1, qty: 2, price: 1 }] }), b = await place({ request_key: key, phone: p });
  assert.equal(a.subtotal, 90); assert.equal(a.order_no, b.order_no);
});
test('bad input is refused', async () => {
  await assert.rejects(place({ phone: '0512' }), /bad_phone/); await assert.rejects(place({ items: [] }), /empty_cart/);
  await assert.rejects(place({ items: [{ product_id: 1, qty: -3 }] }), /bad_quantity/); await assert.rejects(place({ address: '' }), /bad_details/);
  await assert.rejects(place({ items: [{ product_id: 12, qty: 40 }] }), /not_enough_stock/);
  assert.ok((await place({ phone: '+212 6 33 33 33 33' })).order_no);
  const p = phone(); for (let i = 0; i < 5; i++) await place({ phone: p }); await assert.rejects(place({ phone: p }), /too_many_orders/);
});
test('a pack moves its component stock on confirm and back on cancel', async () => {
  const [l, v] = [await stock(1), await stock(4)]; const o = await place({ phone: phone(), items: [{ product_id: 14, qty: 2 }] });
  assert.equal(await stock(1), l); await status(o.order_no, 'confirmed');
  assert.equal(await stock(1), l - 2); assert.equal(await stock(4), v - 4);
  await assert.rejects(status(o.order_no, 'delivered'), /bad_transition/);
  await status(o.order_no, 'cancelled'); assert.equal(await stock(1), l); assert.equal(await stock(4), v);
});
test('returns: limits, restock or loss, and revenue', async () => {
  const rep = async () => (await as(OWNER, 'select owner_report(current_date-1,current_date+1) r'))[0].r;
  const r0 = await rep(), s = await stock(1), o = await place({ phone: phone(), items: [{ product_id: 1, qty: 3 }] });
  const it = (await db.query('select id from order_items where order_id=$1', [o.order_no])).rows[0].id;
  const ret = (q, ok) => as(CLIENT, 'select record_return($1,$2,$3,$4)', [it, q, ok, 'x']);
  await assert.rejects(ret(1, true), /return_too_early/);
  for (const x of ['confirmed', 'shipped', 'delivered']) await status(o.order_no, x);
  assert.equal(await stock(1), s - 3); await ret(1, true); assert.equal(await stock(1), s - 2);
  await ret(1, false); assert.equal(await stock(1), s - 2); await assert.rejects(ret(2, true), /return_too_many/);
  const r1 = await rep(); assert.equal(r1.revenue - r0.revenue, 45); assert.equal(r1.cost - r0.cost, 62);
});
test('monthly subscription respects each item rhythm', async () => {
  const p = phone(); await place({ phone: p, monthly: true, items: [{ product_id: 1, qty: 1, every: 1 }, { product_id: 3, qty: 1, every: 2 }] });
  const sub = (await db.query('select * from subscriptions where phone=$1', [p])).rows[0]; assert.equal(sub.cycle, 1);
  const go = async () => (await as(CLIENT, `select sub_action($1,'confirm') r`, [sub.id]))[0].r;
  const count = async (o) => (await db.query('select count(*)::int c from order_items where order_id=$1', [o])).rows[0].c;
  assert.equal(await count(await go()), 1); assert.equal(await count(await go()), 2);
  await as(CLIENT, `select sub_action($1,'pause')`, [sub.id]); await assert.rejects(go(), /sub_paused/);
});
test('products: create with stock history, edit never changes stock, packs validate', async () => {
  const base = { slug: 'nouveau', name_fr: 'Nouveau', name_ar: 'جديد', price: 10, stock: 7 };
  const id = (await as(CLIENT, 'select save_product($1) r', [base]))[0].r; assert.equal(await stock(id), 7);
  await as(CLIENT, 'select save_product($1)', [{ ...base, id, stock: 99, price: 12 }]); assert.equal(await stock(id), 7);
  await assert.rejects(as(CLIENT, 'select adjust_stock($1,-8,$2,$3)', [id, 'loss', '']), /not_enough_stock/);
  await assert.rejects(as(CLIENT, 'select save_product($1)', [{ ...base, slug: 'p2', kind: 'pack', items: [] }]), /empty_pack/);
  await assert.rejects(as(CLIENT, 'select save_product($1)', [{ ...base, slug: 'p3', kind: 'pack', items: [{ product_id: 13, qty: 1 }] }]), /pack_in_pack/);
});
