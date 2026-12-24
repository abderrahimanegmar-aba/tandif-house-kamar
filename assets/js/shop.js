import { rpc, shopData, demo } from './api.js';
import { config } from './config.js';
import { T } from './i18n.js';
import { suggest, defaultsFor, needsOf } from './plan.js';
import { $, html, swap, num, photo, toast } from './ui.js';

const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: keep going in memory */ } };
let lang = document.documentElement.lang === 'fr' ? 'fr' : 'ar', t = T[lang];
let shop = null, cat = '', cart = read('thk.cart2', { lines: [], monthly: false }), done = null, shown = [];
let answers = { ...defaultsFor(4), bags: true, ...read('thk.home', {}) };
let form = read('thk.contact', {}), requestKey = null;

const name = (p) => p['name_' + lang], find = (id) => shop.products.find((p) => p.id === id);
const dh = (n) => html`<bdi>${num(n)} ${lang === 'ar' ? 'درهم' : 'DH'}</bdi>`;
const pic = (p) => html`<img src="${photo(p.image)}" alt="" loading="lazy" ${/^(https|data)/.test(p.image) ? html`class="real"` : ''}>`;
const stepper = (id, label, value, min, max) => html`<span class="step" role="group" aria-label="${label}"><button type="button" data-step="${id}" data-by="-1" data-f="${id}-" aria-label="${t.less}" ${value <= min ? html`disabled` : ''}>−</button><b>${value}</b><button type="button" data-step="${id}" data-by="1" data-f="${id}+" aria-label="${t.more}" ${value >= max ? html`disabled` : ''}>+</button></span>`;
const track = (event, data) => window.fbq?.('track', event, data);

const LIMITS = { people: [1, 15], laundry: [0, 21], dishes: [0, 5], floors: [0, 14], baths: [0, 6] };
function drawQuiz() {
  swap($('#questions'), html`${Object.entries(LIMITS).map(([k, [min, max]]) => html`<div class="q"><span>${t.q[k][0]}<small>${t.q[k][1]}</small></span>${stepper(k, t.q[k][0], answers[k], min, max)}</div>`)}
    <fieldset class="extras"><legend>${t.extrasTitle}</legend><div>${Object.entries(t.ex).map(([k, label]) => html`<label class="chip"><input type="checkbox" data-extra="${k}" data-f="ex-${k}" ${answers[k] ? html`checked` : ''}><span>${label}</span></label>`)}</div></fieldset>`);
  drawPlan();
}
function drawPlan() {
  const roof = html`<svg class="roof" viewBox="0 0 480 132" aria-hidden="true"><path d="M240 14 467 124V140H13V124Z" fill="#fff" stroke="#fff" stroke-width="26" stroke-linejoin="round"/><g transform="translate(194 40) scale(.9)"><path d="M57 33A25 25 0 1 0 74 67 21 21 0 1 1 57 33Z" fill="#1747D1"/><path d="M66 38Q67.500 49.500 79 51 67.500 52.500 66 64 64.500 52.500 53 51 64.500 49.500 66 38Z" fill="#19B9D6"/></g></svg>`;
  const plan = suggest(answers, shop.products);
  if (!plan) { shown = []; $('#peek').hidden = true; return swap($('#result'), html`<div class="house-box">${roof}<div class="house"><p>${t.noPlan}</p></div></div>`); }
  const items = plan.lines.flatMap((l) => (l.product.kind === 'pack' ? l.product.items.flatMap((i) => Array(i.qty).fill(find(i.product_id))) : Array(l.qty).fill(l.product))).filter(Boolean).slice(0, 15);
  const before = [...shown], fresh = items.map((p) => { const at = before.indexOf(p.id); if (at < 0) return true; before.splice(at, 1); return false; });
  shown = items.map((p) => p.id);
  const per = items.length > 8 ? 5 : 4, rows = [];
  for (let i = 0; i < items.length; i += per) rows.push(html`<div class="shelf">${items.slice(i, i + per).map((p, j) => html`<img src="${photo(p.image)}" alt="" ${fresh[i + j] ? html`class="new" style="animation-delay:${(i + j) * 35}ms"` : ''}>`)}</div>`);
  const needs = needsOf(answers);
  const later = plan.lines.some((l) => l.every > 1);
  swap($('#result'), html`<div class="house-box">${roof}<div class="house">${rows}
    <h2>${t.planTitle}</h2>
    <ul class="plan">${plan.lines.map((l) => html`<li><span>${l.qty > 1 ? html`<b>${l.qty} × </b>` : ''}${name(l.product)} <bdi>${l.product.size}</bdi><small>${l.key ? t.use[l.key](Math.round(needs[l.key])) : l.product.items.map((i) => `${i.qty} × ${name(find(i.product_id) || l.product)}`).join(lang === 'ar' ? '، ' : ', ')}${l.every > 1 ? (lang === 'ar' ? '، ' : ', ') + t.every(l.every) : ''}</small></span><span class="price">${dh(l.product.price * l.qty)}</span></li>`)}</ul>
    <p><span class="big">${dh(Math.round(plan.monthly))}</span> ${t.perMonth}</p>
    ${later ? html`<p class="hint">${t.firstOrder(num(plan.first) + (lang === 'ar' ? ' درهم' : ' DH'))}. ${t.firstWhy}</p>` : ''}
    ${plan.missing.length ? html`<p class="hint">${t.missing}</p>` : ''}
    <button class="btn" type="button" id="take" data-f="take">${t.take}</button><p class="hint">${t.monthlyHint}</p></div></div>`);
  $('#peek').hidden = false; swap($('#peek'), html`<span>${dh(Math.round(plan.monthly))} ${t.perMonth}</span><b>${t.peek}</b>`);
  $('#take').onclick = () => { for (const l of plan.lines) put(l.product.id, l.qty, l.every); cart.monthly = true; changed(); openCart(); };
}

function drawPacks() {
  swap($('#pack-list'), html`${shop.products.filter((p) => p.kind === 'pack').map((p) => html`<article class="pack"><div class="minis">${p.items.map((i) => find(i.product_id)).filter(Boolean).slice(0, 6).map((x) => html`<img src="${photo(x.image)}" alt="" loading="lazy">`)}</div>
    <h3>${name(p)}</h3><p class="hint">${p['desc_' + lang]}</p><ul>${p.items.map((i) => { const x = find(i.product_id); return x ? html`<li><b><bdi>${i.qty} ×</bdi></b><span>${name(x)} <bdi>${x.size}</bdi></span></li>` : ''; })}</ul>
    <p class="big">${dh(p.price)}</p>${p.available ? html`<button class="btn" type="button" data-pack="${p.id}">${t.packMonthly}</button><button class="btn alt" type="button" data-add="${p.id}">${t.packOnce}</button>` : html`<p class="err">${t.out}</p>`}</article>`)}`);
}

const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u064b-\u0652]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه');
function drawProducts() {
  const q = plain($('#search').value.trim());
  const list = shop.products.filter((p) => p.kind === 'product' && (!cat || p.category_id === cat) && (!q || plain([p.name_ar, p.name_fr, p.desc_ar, p.desc_fr].join(' ')).includes(q)));
  swap($('#cats'), html`${[{ id: '', name_ar: t.all, name_fr: t.all }, ...shop.categories.filter((c) => shop.products.some((p) => p.category_id === c.id))].map((c) => html`<button type="button" data-cat="${c.id}" data-f="cat-${c.id}" aria-pressed="${c.id === cat}">${name(c)}</button>`)}`);
  swap($('#product-list'), list.length ? html`${list.map((p) => html`<article class="product"><div class="pic">${pic(p)}</div><h3>${name(p)}</h3><p><bdi>${p.size}</bdi></p><p>${p['desc_' + lang]}</p>${p.available > 0 && p.available <= 5 ? html`<p><b>${t.left(p.available)}</b></p>` : ''}
    <div class="buy"><span class="price">${dh(p.price)}</span>${p.available ? html`<button class="btn alt" type="button" data-add="${p.id}" data-f="add-${p.id}" aria-label="${t.add}: ${name(p)}">${t.add}</button>` : html`<span class="err">${t.out}</span>`}</div></article>`)}` : html`<p>${t.none} <button class="link" type="button" id="reset">${t.showAll}</button></p>`);
}

function put(id, qty, every = 1) {
  const p = find(id), line = cart.lines.find((l) => l.id === id);
  qty = Math.min(qty, p.available, 50);
  if (line) Object.assign(line, { qty, every }); else if (qty > 0) cart.lines.push({ id, qty, every });
}
function changed() { requestKey = null; done = null; save('thk.cart2', cart); drawCount(); if ($('#cart').open) drawCart(); }
const drawCount = () => { $('#cart-count').textContent = cart.lines.reduce((s, l) => s + l.qty, 0); };
function tidy() {
  const before = cart.lines.length;
  cart.lines = (cart.lines || []).filter((l) => find(l.id)?.available > 0).map((l) => ({ id: l.id, every: Math.min(12, Math.max(1, l.every | 0)), qty: Math.min(Math.max(1, l.qty | 0), find(l.id).available, 50) }));
  save('thk.cart2', cart); return before !== cart.lines.length;
}
function totals() {
  const sub = cart.lines.reduce((s, l) => s + find(l.id).price * l.qty, 0), off = cart.monthly ? Math.round(sub * shop.settings.sub_discount) / 100 : 0, fee = shop.settings.delivery_fee;
  return { sub, off, fee, total: sub - off + (fee ?? 0) };
}
function openCart() { drawCart(); if (!$('#cart').open) $('#cart').showModal(); }
function drawCart(errors = {}) {
  const box = $('#cart'), head = (title) => html`<div class="head"><h2 id="cart-title">${title}</h2><button class="x" type="button" data-close aria-label="${t.close}" data-f="x">×</button></div>`;
  if (done) return swap(box, html`<div>${head(t.doneTitle(done.order_no))}<div class="done"><p>${demo ? t.doneDemo : t.doneText}</p>${done.monthly && !demo ? html`<p>${t.doneMonthly}</p>` : ''}
    ${demo ? '' : html`<a class="btn wide" target="_blank" rel="noopener" href="https://wa.me/${config.whatsapp}?text=${encodeURIComponent(t.waText(done.order_no))}">${t.waSend}</a>`}<button class="btn alt wide" type="button" data-close>${t.back}</button></div></div>`);
  if (!cart.lines.length) return swap(box, html`<div>${head(t.cartTitle)}<p class="empty">${t.empty}</p><button class="btn wide" type="button" data-close>${t.back}</button></div>`);
  const s = totals();
  const field = (k, label, hint, attrs) => html`<label class="f">${label}<input name="${k}" data-f="in-${k}" value="${form[k] || ''}" ${attrs} ${errors[k] ? html`aria-invalid="true" aria-describedby="e-${k}"` : ''}>${hint ? html`<small>${hint}</small>` : ''}${errors[k] ? html`<span class="err" id="e-${k}">${errors[k]}</span>` : ''}</label>`;
  swap(box, html`<div>${head(t.cartTitle)}
    <fieldset class="when">${[[false, t.once], [true, t.monthly]].map(([v, label]) => html`<label><input type="radio" name="when" data-monthly="${v}" data-f="when-${v}" ${cart.monthly === v ? html`checked` : ''}><span>${label}</span></label>`)}</fieldset>
    ${cart.monthly ? html`<p class="hint">${t.monthlyHint}</p>` : ''}
    ${cart.lines.map((l) => { const p = find(l.id); return html`<div class="line"><img src="${photo(p.image)}" alt=""><span>${name(p)} <bdi>${p.size}</bdi></span><span class="price">${dh(p.price * l.qty)}</span><div class="ctl">${stepper('line' + l.id, t.qty + ' ' + name(p), l.qty, 1, Math.min(50, p.available))}
      ${cart.monthly ? html`<select data-every="${l.id}" data-f="every-${l.id}" aria-label="${t.rhythm}: ${name(p)}">${[1, 2, 3, 4, 6].map((n) => html`<option value="${n}" ${n === l.every ? html`selected` : ''}>${t.every(n)}</option>`)}</select>` : ''}<button class="link" type="button" data-remove="${l.id}" aria-label="${t.remove}: ${name(p)}">${t.remove}</button></div></div>`; })}
    <dl class="sum"><div><dt>${t.subtotal}</dt><dd>${dh(s.sub)}</dd></div>${s.off ? html`<div><dt>${t.discount}</dt><dd>${dh(-s.off)}</dd></div>` : ''}<div><dt>${t.delivery}</dt><dd>${s.fee == null ? t.deliveryAsk : dh(s.fee)}</dd></div><div class="tot"><dt>${s.fee == null ? t.totalNoFee : t.total}</dt><dd>${dh(s.total)}</dd></div></dl>
    <form class="order" novalidate><h3>${t.formTitle}</h3>
      ${field('name', t.name, '', html`autocomplete="name" maxlength="80" required`)}${field('phone', t.phone, t.phoneHint, html`type="tel" inputmode="tel" autocomplete="tel" dir="ltr" maxlength="20" required`)}
      ${field('city', t.city, '', html`autocomplete="address-level2" maxlength="60" required`)}${field('address', t.addr, t.addrHint, html`autocomplete="street-address" maxlength="300" required`)}${field('note', t.note, '', html`maxlength="500"`)}
      ${errors.all ? html`<p class="err" role="alert">${errors.all}</p>` : ''}<button class="btn wide" data-f="send">${t.order}</button><p class="hint">${t.privacy}</p></form></div>`);
}

const phoneOk = (v) => /^0[5-7]\d{8}$/.test((v || '').replace(/[^\d+]/g, '').replace(/^(\+212|00212|212)0?/, '0'));
let sending = false;
async function send() {
  if (sending) return;
  const v = (k) => (form[k] || '').trim(), errors = {};
  if (v('name').length < 3) errors.name = t.err.name;
  if (!phoneOk(v('phone'))) errors.phone = t.err.phone;
  if (v('city').length < 2) errors.city = t.err.city;
  if (v('address').length < 5) errors.address = t.err.address;
  if (Object.keys(errors).length) { drawCart(errors); return $('[aria-invalid]', $('#cart')).focus(); }
  sending = true; requestKey ??= crypto.randomUUID();
  const btn = $('form.order .btn'); btn.disabled = true; btn.textContent = t.ordering;
  const from = read('thk.from', {}), monthly = cart.monthly, total = totals().total;
  try {
    const r = await rpc('place_order', { p: { request_key: requestKey, name: v('name'), phone: v('phone'), city: v('city'), address: v('address'), note: v('note'), lang, monthly,
      items: cart.lines.map((l) => ({ product_id: l.id, qty: l.qty, every: l.every })), source: from.source || '', campaign: from.campaign || '' } }, { visitor: true });
    const { note, ...contact } = form; form = contact; save('thk.contact', contact);
    track('Purchase', { value: total, currency: 'MAD' });
    cart = { lines: [], monthly: false }; changed(); done = { ...r, monthly }; drawCart(); $('#cart').scrollTop = 0;
  } catch (e) {
    const m = String(e.message);
    let all = t.err.net;
    if (/not_enough_stock|product_not_found/.test(m)) {
      try { shop = await shopData(); drawAll(); } catch { /* keep the old list */ }
      const gone = tidy(); drawCount();
      const p = shop.products.find((x) => m.includes(x.name_fr));
      all = m.includes('not_enough_stock') ? `${t.err.stock} ${p ? name(p) : ''}` : t.err.gone;
      if (gone && !cart.lines.length) toast(t.err.gone, true);
    } else if (m.includes('too_many_orders')) all = t.err.many;
    else if (m.includes('bad_phone')) { drawCart({ phone: t.err.phone }); return; }
    drawCart({ all }); $('form.order [role=alert]')?.scrollIntoView({ block: 'center' });
  } finally { sending = false; }
}

function drawAll() { drawQuiz(); drawPacks(); drawProducts(); drawCount(); }
function drawStatic() {
  document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.title = `Tandif House Kamar | ${t.navPacks}`;
  document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t[el.dataset.t]; });
  $('#lang').textContent = t.other; $('#lang').lang = lang === 'ar' ? 'fr' : 'ar';
  $('#search').placeholder = t.search; $('#search').setAttribute('aria-label', t.search); $('#shop-photo').alt = t.photoAlt;
  $('#wa').href = `https://wa.me/${config.whatsapp}?text=${encodeURIComponent(t.waHello)}`;
  $('#demo-bar').hidden = !(demo || shop?.settings.demo);
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || !shop) return;
  const d = b.dataset;
  if (d.step) {
    const by = Number(d.by);
    if (d.step.startsWith('line')) { const l = cart.lines.find((x) => x.id === Number(d.step.slice(4))); l.qty += by; return changed(); }
    const [min, max] = LIMITS[d.step], n = Math.min(max, Math.max(min, answers[d.step] + by));
    // Household size resets the estimates below it, except the ones the visitor set by hand.
    if (d.step === 'people') { const own = answers.own || {}; answers = { ...answers, ...defaultsFor(n), ...own }; } else { answers[d.step] = n; answers.own = { ...answers.own, [d.step]: n }; }
    save('thk.home', answers); drawQuiz();
  } else if (d.pack) { put(Number(d.pack), Math.max(1, cart.lines.find((l) => l.id === Number(d.pack))?.qty || 0)); cart.monthly = true; changed(); openCart(); }
  else if (d.add) { const id = Number(d.add), l = cart.lines.find((x) => x.id === id); put(id, (l?.qty || 0) + 1, l?.every); changed(); toast(t.added); track('AddToCart', { value: find(id).price, currency: 'MAD' }); }
  else if (d.cat !== undefined) { cat = d.cat; drawProducts(); }
  else if (d.remove) { cart.lines = cart.lines.filter((l) => l.id !== Number(d.remove)); changed(); }
  else if (d.close !== undefined) $('#cart').close();
  else if (b.id === 'reset') { cat = ''; $('#search').value = ''; drawProducts(); $('#search').focus(); }
});
document.addEventListener('change', (e) => {
  const d = e.target.dataset;
  if (d.extra) { answers[d.extra] = e.target.checked; save('thk.home', answers); drawPlan(); }
  if (d.monthly) { cart.monthly = d.monthly === 'true'; changed(); }
  if (d.every) { cart.lines.find((l) => l.id === Number(d.every)).every = Number(e.target.value); changed(); }
});
$('#cart').addEventListener('input', (e) => { if (e.target.name && e.target.name !== 'when') form[e.target.name] = e.target.value; if (e.target.hasAttribute('aria-invalid')) { e.target.removeAttribute('aria-invalid'); $('#e-' + e.target.name)?.remove(); } });
$('#cart').addEventListener('submit', (e) => { e.preventDefault(); send(); });
$('#cart').addEventListener('click', (e) => { if (e.target === $('#cart')) $('#cart').close(); });
$('#cart').addEventListener('close', () => { done = null; });
$('#open-cart').onclick = () => shop && openCart();
$('#search').oninput = () => shop && drawProducts();
$('#lang').onclick = () => { lang = lang === 'ar' ? 'fr' : 'ar'; t = T[lang]; try { localStorage.setItem('thk.lang', lang); } catch { /* ignore */ } drawStatic(); if (shop) { shown = []; drawAll(); } };

// Remember which ad brought the visitor, for 30 days.
const url = new URLSearchParams(location.search), source = url.get('utm_source') || (url.has('fbclid') ? 'facebook' : '');
if (source) save('thk.from', { source: source.toLowerCase().slice(0, 60), campaign: (url.get('utm_campaign') || '').slice(0, 120), at: Date.now() });
else if (Date.now() - (read('thk.from', {}).at || 0) > 30 * 864e5) localStorage.removeItem('thk.from');

function pixel(id) {
  const f = (window.fbq = (...a) => (f.callMethod ? f.callMethod(...a) : f.queue.push(a)));
  Object.assign(f, { push: f, loaded: true, version: '2.0', queue: [] }); window._fbq = f;
  document.head.append(Object.assign(document.createElement('script'), { async: true, src: 'https://connect.facebook.net/en_US/fbevents.js' }));
  f('init', id); f('track', 'PageView');
}
function consent(id) {
  const said = read('thk.consent', null);
  if (said) return pixel(id);
  if (said === false) return;
  const box = $('#consent'); box.hidden = false;
  box.innerHTML = String(html`<p>${t.consent}</p><div><button class="btn" type="button">${t.yes}</button><button class="btn alt" type="button">${t.no}</button></div>`);
  const [yes, no] = box.querySelectorAll('button');
  yes.onclick = () => { save('thk.consent', true); box.hidden = true; pixel(id); }; no.onclick = () => { save('thk.consent', false); box.hidden = true; };
}

async function start() {
  swap($('#product-list'), html`<p>${t.loading}</p>`);
  try { shop = await shopData(); } catch (e) {
    console.error(e); swap($('#product-list'), html`<p>${t.loadFail} <button class="link" type="button" id="again">${t.retry}</button></p>`); $('#again').onclick = start; return;
  }
  tidy(); drawStatic(); drawAll();
  if (/^\d+$/.test(shop.settings.meta_pixel_id)) consent(shop.settings.meta_pixel_id);
}
drawStatic(); start();
