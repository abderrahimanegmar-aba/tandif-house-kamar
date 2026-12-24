// Escapes every value placed in html`...`; nested html`` results and arrays of them pass through.
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (v) => (v instanceof Safe ? v.s : Array.isArray(v) ? v.map(esc).join('') : v == null || v === false ? ''
  : String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]));
export const html = (parts, ...vals) => new Safe(parts.reduce((out, p, i) => out + esc(vals[i - 1]) + p));

const toastEl = globalThis.document?.querySelector('#toast');
export const $ = (sel, root = document) => root.querySelector(sel);
// Replaces content and keeps keyboard focus on the same control (matched by data-f).
export function swap(el, content) {
  const f = el.contains(document.activeElement) ? document.activeElement.dataset.f : null;
  const note = el.contains(toastEl) && toastEl;
  el.innerHTML = String(content);
  if (note) el.append(note); // an open message survives a redraw
  if (f) (el.querySelector(`[data-f="${CSS.escape(f)}"]:not(:disabled)`) || el.querySelector('[data-f]:not(:disabled)'))?.focus();
}
export const num = (n) => Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(+n) ? 0 : 2 }).replace(/\u202f/g, '\u00a0');
export const photo = (image) => (/^(https:\/\/|data:image\/)/.test(image) ? image : `assets/demo/${/^[a-z0-9-]+$/.test(image) ? image : 'bottle-blue'}.svg`);
export const waLink = (phone, text) => `https://wa.me/${phone.replace(/^0/, '212')}?text=${encodeURIComponent(text)}`;

let timer;
export function toast(text, bad = false) {
  const t = toastEl;
  t.textContent = text; t.className = 'toast show' + (bad ? ' bad' : '');
  (document.querySelector('dialog[open]') || document.body).append(t);
  clearTimeout(timer); timer = setTimeout(() => { t.className = 'toast'; }, bad ? 6000 : 3000);
}

export function parseCsv(text) {
  text = text.replace(/^\ufeff/, '');
  const first = text.split(/\r?\n/, 1)[0];
  const sep = [';', ',', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = [[]]; let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === sep) { rows.at(-1).push(cell); cell = ''; }
    else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  rows.at(-1).push(cell);
  const clean = rows.map((r) => r.map((x) => x.trim())).filter((r) => r.some(Boolean));
  const key = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const head = (clean.shift() || []).map(key);
  return clean.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}
export const parseNum = (s) => { const t = String(s).replace(/[\s\u00a0\u202f]/g, ''); return Number(/,\d{1,2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '')); };
export const slugify = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
