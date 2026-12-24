import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { suggest, needsOf, coverage, defaultsFor } from '../assets/js/plan.js'; import { parseCsv, parseNum, slugify, html } from '../assets/js/ui.js';
const products = JSON.parse(readFileSync(new URL('../assets/demo/shop.json', import.meta.url))).products;
test('every household size gets a plan that covers its needs without big waste', () => {
  for (let people = 1; people <= 12; people++) for (const extra of [false, true]) {
    const a = { ...defaultsFor(people), softener: extra, sponge: extra, kitchen: extra, bags: extra, hands: extra };
    const plan = suggest(a, products), needs = needsOf(a), got = {};
    assert.ok(plan && !plan.missing.length);
    for (const l of plan.lines) for (const [k, v] of Object.entries(l.product.kind === 'pack' ? coverage(l.product, products) : { [l.key]: l.product.uses_per_unit })) got[k] = (got[k] || 0) + (v * l.qty) / l.every;
    for (const k in needs) assert.ok(got[k] >= needs[k] * 0.8, `${people} people, ${k}: ${got[k]} < ${needs[k]}`);
  }
});
test('nothing needed, nothing suggested; out of stock is never suggested', () => {
  assert.equal(suggest({ people: 2, laundry: 0, dishes: 0, floors: 0, baths: 0 }, products), null);
  const none = products.map((p) => (p.usage_key === 'laundry' || p.kind === 'pack' ? { ...p, available: 0 } : p));
  const plan = suggest(defaultsFor(3), none); assert.deepEqual(plan.missing, ['laundry']);
});
test('csv, numbers and escaping', () => {
  assert.deepEqual(parseCsv('\ufeffNom_FR;Prix\r\n"Gel; WC";12,50\r\n'), [{ nom_fr: 'Gel; WC', prix: '12,50' }]);
  assert.equal(parseNum('1 234,50'), 1234.5); assert.equal(parseNum('1,234.50'), 1234.5); assert.equal(parseNum('12.5'), 12.5);
  assert.equal(slugify('Éponges, lot de 4'), 'eponges-lot-de-4'); assert.equal(String(html`<b>${'<i>"'}</b>`), '<b>&lt;i&gt;&quot;</b>');
});
