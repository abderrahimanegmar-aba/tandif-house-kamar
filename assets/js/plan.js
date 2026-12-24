// The household simulator. Pure functions: answers + catalogue in, suggested monthly pack out.
const WEEKS = 4.33;

export const defaultsFor = (people) => ({
  people, laundry: people <= 2 ? 2 : people <= 4 ? 4 : people <= 6 ? 6 : 8,
  dishes: people <= 1 ? 1 : people <= 2 ? 2 : people <= 6 ? 3 : 4, floors: people <= 2 ? 2 : people <= 5 ? 4 : 7, baths: people <= 5 ? 1 : 2,
});

// Uses per month for each kind of product. Matches products.usage_key and uses_per_unit.
export function needsOf(a) {
  const laundry = a.laundry * WEEKS, needs = {
    laundry, softener: a.softener ? laundry : 0, dish: a.dishes * 30, sponge: a.sponge ? WEEKS : 0, floor: a.floors * WEEKS,
    kitchen: a.kitchen ? 30 : 0, bathroom: a.baths * 2 * WEEKS, bags: a.bags ? 30 : 0, hands: a.hands ? a.people * 5 * 30 : 0,
  };
  return Object.fromEntries(Object.entries(needs).filter(([, v]) => v > 0));
}

// Less than half a unit a month: send one unit every few months instead of piling up stock at home.
function rhythm(units) {
  return units > 0.5 ? { qty: Math.max(1, Math.ceil(units - 0.15)), every: 1 } : { qty: 1, every: Math.min(3, Math.floor(1 / units)) };
}

function single(key, uses, products) {
  let best = null;
  for (const p of products) {
    if (p.kind !== 'product' || p.usage_key !== key || !(p.uses_per_unit > 0)) continue;
    const r = rhythm(uses / p.uses_per_unit);
    if (p.available < r.qty) continue;
    const monthly = (p.price * r.qty) / r.every;
    if (!best || monthly < best.monthly) best = { product: p, key, uses, monthly, ...r };
  }
  return best;
}

export function coverage(pack, products) {
  const out = {};
  for (const i of pack.items) {
    const p = products.find((x) => x.id === i.product_id);
    if (p?.usage_key) out[p.usage_key] = (out[p.usage_key] || 0) + p.uses_per_unit * i.qty;
  }
  return out;
}

export function suggest(answers, products) {
  const needs = needsOf(answers);
  if (!Object.keys(needs).length) return null;
  let best = null;
  for (const pack of [null, ...products.filter((p) => p.kind === 'pack' && p.available > 0)]) {
    const covered = pack ? coverage(pack, products) : {};
    const lines = pack ? [{ product: pack, qty: 1, every: 1, monthly: pack.price }] : [], missing = [];
    for (const [key, uses] of Object.entries(needs)) {
      const left = uses - (covered[key] || 0);
      if (left <= uses * 0.15) continue;
      const line = single(key, left, products);
      if (line) lines.push(line); else missing.push(key);
    }
    const plan = { lines, missing, monthly: lines.reduce((s, l) => s + l.monthly, 0), first: lines.reduce((s, l) => s + l.product.price * l.qty, 0) };
    if (!best || plan.missing.length < best.missing.length || (plan.missing.length === best.missing.length && plan.monthly <= best.monthly)) best = plan;
  }
  return best.lines.length ? best : null;
}
