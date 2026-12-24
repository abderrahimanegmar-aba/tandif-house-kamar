import { rpc, demo, signedIn, signIn, signOut, demoSignIn, resetDemo, uploadPhoto } from './api.js';
import { $, html, swap, num, photo, waLink, toast, parseCsv, parseNum, slugify } from './ui.js';

// Each page has its own space: gestion.html is the shop, agence.html is the agency. The database checks the role too.
const AGENCY = document.documentElement.dataset.space === 'owner', HOME = AGENCY ? 'resultats' : 'accueil';
let D = null, R = null, tab = HOME, filter = '', days = 30;
const owner = () => AGENCY && D.role === 'owner';
const dh = (n) => num(n) + ' DH', day = (d) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const today = (shift = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca' }).format(Date.now() + shift * 864e5);
const prod = (id) => D.products.find((p) => p.id === id), basics = () => D.products.filter((p) => p.kind === 'product');
const low = () => basics().filter((p) => p.active && p.stock <= p.low_stock).sort((a, b) => a.stock - b.stock);
const due = () => D.subscriptions.filter((s) => s.status === 'active' && s.next_date <= today(D.settings.reminder_days));
const total = (o) => o.subtotal - o.discount + (o.delivery_fee ?? 0);
const STATUS = { new: ['À confirmer', 'warn'], confirmed: ['À préparer', ''], shipped: ['En livraison', ''], delivered: ['Livrée', 'good'], refused: ['Refusée', 'bad'], cancelled: ['Annulée', ''] };
const NEXT = { new: [['confirmed', 'Confirmer'], ['cancelled', 'Annuler']], confirmed: [['shipped', 'Expédier'], ['cancelled', 'Annuler']], shipped: [['delivered', 'Livrée et payée'], ['refused', 'Refusée']] };
const tag = (s) => html`<span class="tag ${STATUS[s][1]}">${STATUS[s][0]}</span>`;
const REASONS = { delivery: 'Livraison fournisseur', correction: 'Correction', loss: 'Perte ou casse', order: 'Commande', cancel: 'Commande annulée', return: 'Retour client' };
const NEEDS = { '': 'Aucun', laundry: 'Lessive (machines)', softener: 'Adoucissant (machines)', dish: 'Vaisselle (fois)', sponge: 'Éponges (pièces)', floor: 'Sols (lavages)', kitchen: 'Cuisine (usages)', bathroom: 'Salle de bain (nettoyages)', bags: 'Sacs poubelle (sacs)', hands: 'Savon mains (pressions)' };

const ERR = { agency_only: 'Ce compte n’a pas accès à l’espace agence. Utilisez le lien de la boutique.', not_allowed: 'Votre session a expiré ou ce compte n’a pas accès.', not_enough_stock: 'Stock insuffisant', bad_transition: 'Cette commande a déjà changé de statut. La liste est à jour maintenant.', return_too_many: 'Le retour dépasse la quantité commandée.', return_too_early: 'La commande doit être livrée ou refusée avant un retour.', empty_pack: 'Ajoutez au moins un produit dans le pack.', nothing_due: 'Aucun produit n’est prévu ce mois-ci. Utilisez « Passer ce mois ».', sub_paused: 'Cet abonnement est en pause.', product_not_found: 'Un produit est masqué ou supprimé.', products_slug_key: 'Un produit porte déjà ce nom et ce format.', bad_details: 'Vérifiez les champs.', 'Invalid login': 'E-mail ou mot de passe incorrect.', check: 'Une valeur n’est pas acceptée. Vérifiez les nombres.' };
const explain = (e) => { const m = String(e.message || e), k = Object.keys(ERR).find((x) => m.includes(x)); console.error(e); return k ? ERR[k] + (m.includes('not_enough_stock: ') ? ' : ' + m.split('not_enough_stock: ')[1] : '') : 'L’action n’a pas abouti. Vérifiez la connexion et réessayez.'; };

let busy = false;
async function act(name, args, ok) {
  if (busy) return false;
  busy = true;
  try { const r = await rpc(name, args); if (ok) toast(ok); await load(); return r ?? true; }
  catch (e) { toast(explain(e), true); if (/bad_transition/.test(e.message)) await load().catch(() => {}); return false; }
  finally { busy = false; }
}
async function load() {
  D = await rpc('admin_data');
  if (AGENCY && !owner()) throw new Error('agency_only');
  if (owner()) R = await rpc('owner_report', { p_from: today(1 - days), p_to: today() });
  draw();
}

// ---- Sign in
function login(error = '') {
  swap($('#app'), html`<main class="login"><img src="assets/brand/logo.svg" alt="Tandif House Kamar"><h1>${AGENCY ? 'Espace agence' : 'Espace boutique'}</h1>
    ${demo ? html`<p>Version démo : données inventées, gardées dans ce navigateur. Le premier chargement prend quelques secondes.</p><button class="btn" data-demo>Entrer</button>`
    : html`<form id="login"><label class="f">E-mail<input name="email" type="email" autocomplete="username" required></label><label class="f">Mot de passe<input name="password" type="password" autocomplete="current-password" required></label>${error ? html`<p class="err" role="alert">${error}</p>` : ''}<button class="btn">Se connecter</button></form>`}</main>`);
}
async function enter() {
  swap($('#app'), html`<p class="wait" role="status">Chargement…</p>`);
  try { await load(); } catch (e) {
    const m = explain(e);
    if (/agency_only/.test(e.message)) { D = null; return login(m); }
    if (/not_allowed/.test(e.message)) { await signOut(); login(m); if (demo) toast(m, true); return; }
    swap($('#app'), html`<p class="wait">${m}<br><button class="btn" data-again>Réessayer</button></p>`);
  }
}

// ---- Pages
const TABS = () => [['accueil', 'Aujourd’hui'], ['commandes', 'Commandes', D.orders.filter((o) => o.status === 'new').length], ['abonnements', 'Abonnements', due().length], ['stock', 'Stock', low().length], ['produits', 'Produits et packs'], ['retours', 'Retours'], ['clients', 'Clients'], ...(owner() ? [['resultats', 'Résultats'], ['pubs', 'Publicités'], ['reglages', 'Réglages']] : [])];
function draw() {
  const x = $('.side')?.scrollLeft || 0;
  swap($('#app'), html`${demo ? html`<p class="demo-bar">Démo : données inventées. Rien n’est envoyé.</p>` : ''}<div class="shell"><nav class="side" aria-label="Gestion"><img src="assets/brand/logo-white.svg" alt="Tandif House Kamar">
    ${TABS().map(([id, label, n]) => html`<button data-tab="${id}" data-f="tab-${id}" ${id === tab ? html`aria-current="page"` : ''}>${label}${n ? html`<b>${n}</b>` : ''}</button>`)}
    <div class="end">${demo ? html`<button data-reset>Remettre la démo à zéro</button>` : ''}<button data-out>${demo ? 'Quitter' : 'Se déconnecter'}</button></div></nav><main class="page">${PAGES[tab]()}</main></div>`);
  $('.side').scrollLeft = x;
  const on = $('.side [aria-current]'); if (on.offsetLeft < x || on.offsetLeft + on.offsetWidth > x + $('.side').clientWidth) $('.side').scrollLeft = on.offsetLeft - 20;
  if (tab === 'resultats') chart();
}
const head = (title, acts = '') => html`<header><h1>${title}</h1><div class="acts">${acts}</div></header>`;
const table = (cols, rows, none) => (rows.length ? html`<div class="scroll" tabindex="0" role="region" aria-label="Tableau"><table><thead><tr>${cols.map((c) => html`<th ${c.startsWith('#') ? html`class="n"` : ''}>${c.replace('#', '')}</th>`)}</tr></thead><tbody>${rows}</tbody></table></div>` : html`<div class="panel none">${none}</div>`);
const orderRow = (o) => html`<tr><td><b>${o.id}</b><small>${day(o.created_at)}</small></td><td>${o.name}<small>${o.phone}, ${o.city}</small></td><td>${o.items.map((i) => `${i.qty} × ${i.name}`).join(', ')}${o.subscription_id ? html`<small>Abonnement</small>` : ''}</td><td class="n">${dh(total(o))}</td><td>${tag(o.status)}</td><td><div class="acts">${(NEXT[o.status] || []).slice(0, 1).map(([s, l]) => html`<button class="btn sm" data-status="${s}" data-id="${o.id}">${l}</button>`)}<button class="btn alt sm" data-order="${o.id}">Ouvrir</button></div></td></tr>`;

const PAGES = {
  accueil() {
    const c = (s) => D.orders.filter((o) => o.status === s).length, quiet = regulars();
    return html`${head('Aujourd’hui')}<dl class="stats"><div><dt>À confirmer</dt><dd>${c('new')}</dd></div><div><dt>À préparer</dt><dd>${c('confirmed')}</dd></div><div><dt>En livraison</dt><dd>${c('shipped')}</dd></div><div><dt>Abonnés actifs</dt><dd>${D.subscriptions.filter((s) => s.status === 'active').length}</dd></div></dl>
      <div class="two"><section class="panel"><h2>Abonnés à contacter</h2>${due().length ? html`<ul class="todo">${due().slice(0, 6).map((s) => html`<li><span>${s.name}<small> prévu le ${day(s.next_date)}</small></span><button class="btn alt sm" data-remind="${s.id}">Message WhatsApp</button></li>`)}</ul>` : html`<p>Personne à relancer aujourd’hui.</p>`}</section>
      <section class="panel"><h2>Stock bas</h2>${low().length ? html`<ul class="todo">${low().slice(0, 6).map((p) => html`<li><span>${p.name_fr} ${p.size}</span><b>${p.stock} en stock</b></li>`)}</ul>` : html`<p>Tous les produits sont au-dessus de leur seuil.</p>`}</section></div>
      <section class="panel"><h2>Clients fidèles à relancer</h2>${quiet.length ? html`<ul class="todo">${quiet.slice(0, 5).map((x) => html`<li><span>${x.name}<small> dernière commande le ${day(x.last_order)}</small></span><button class="btn alt sm" data-winback="${x.phone}">Message WhatsApp</button></li>`)}</ul>` : html`<p>Aucun client livré depuis plus de 30 jours sans nouvelle commande.</p>`}</section>
      <h2>Commandes à confirmer</h2>${table(['N°', 'Client', 'Produits', '#Total', 'Statut', 'Action'], D.orders.filter((o) => o.status === 'new').slice(0, 8).map(orderRow), 'Aucune commande à confirmer.')}`;
  },
  commandes() {
    const list = D.orders.filter((o) => !filter || o.status === filter);
    return html`${head('Commandes', html`<button class="btn alt" data-export="orders">Exporter en CSV</button>`)}<div class="segs">${[['', 'Toutes'], ...Object.entries(STATUS).map(([k, v]) => [k, v[0]])].map(([k, l]) => html`<button data-filter="${k}" data-f="fl-${k}" aria-pressed="${k === filter}">${l}</button>`)}</div>
      ${table(['N°', 'Client', 'Produits', '#Total', 'Statut', 'Action'], list.map(orderRow), 'Aucune commande dans cette liste.')}`;
  },
  abonnements() {
    return html`${head('Abonnements')}<p class="panel">Écrivez au client avant la date prévue. Quand il dit oui, « Créer la commande » réserve le stock et prépare la livraison.</p>
      ${table(['Client', 'Pack', 'Prochain envoi', 'Statut', 'Action'], D.subscriptions.map((s) => html`<tr><td>${s.name}<small>${s.phone}, ${s.city}</small></td><td>${s.items.map((i) => html`<div>${i.qty} × ${prod(i.product_id)?.name_fr || '?'}${i.every > 1 ? ` (tous les ${i.every} mois)` : ''}</div>`)}</td><td>${day(s.next_date)}</td><td>${s.status === 'active' ? (s.next_date <= today(D.settings.reminder_days) ? html`<span class="tag warn">À contacter</span>` : html`<span class="tag good">Actif</span>`) : html`<span class="tag">En pause</span>`}</td>
        <td><div class="acts">${s.status === 'active' ? html`<button class="btn sm" data-remind="${s.id}">WhatsApp</button><button class="btn alt sm" data-sub="confirm" data-id="${s.id}">Créer la commande</button><button class="link" data-sub="skip" data-id="${s.id}">Passer ce mois</button><button class="link" data-sub="pause" data-id="${s.id}">Pause</button>` : html`<button class="btn sm" data-sub="resume" data-id="${s.id}">Reprendre</button>`}<button class="link" data-sub="cancel" data-id="${s.id}">Arrêter</button></div></td></tr>`), 'Aucun abonnement. Ils arrivent quand un client choisit « Chaque mois » dans la boutique.')}`;
  },
  stock() {
    return html`${head('Stock')}${table(['', 'Produit', '#En stock', '#Seuil', 'État', 'Action'], [...basics()].sort((a, b) => (a.stock - a.low_stock) - (b.stock - b.low_stock)).map((p) => html`<tr><td><img src="${photo(p.image)}" alt=""></td><td>${p.name_fr}<small>${p.size}</small></td><td class="n"><b>${p.stock}</b></td><td class="n">${p.low_stock}</td><td>${p.stock === 0 ? html`<span class="tag bad">Rupture</span>` : p.stock <= p.low_stock ? html`<span class="tag warn">Bas</span>` : html`<span class="tag good">Correct</span>`}</td><td><button class="btn alt sm" data-stock="${p.id}">Modifier le stock</button></td></tr>`), 'Ajoutez un produit pour suivre son stock.')}
      <h2>Derniers mouvements</h2>${table(['Date', 'Produit', '#Quantité', 'Raison'], D.moves.slice(0, 40).map((m) => html`<tr><td>${day(m.created_at)}</td><td>${prod(m.product_id)?.name_fr}</td><td class="n">${m.delta > 0 ? '+' : '−'}${Math.abs(m.delta)}</td><td>${REASONS[m.reason]}${m.note ? html`<small>${m.note}</small>` : ''}</td></tr>`), 'Aucun mouvement.')}`;
  },
  produits() {
    return html`${head('Produits et packs', html`<button class="btn" data-new="product">Ajouter un produit</button><button class="btn alt" data-new="pack">Créer un pack</button><button class="btn alt" data-import="products">Importer un fichier CSV</button>`)}
      ${table(['', 'Nom', 'Catégorie', '#Prix', '#Coût', '#Disponible', 'Visible', 'Action'], D.products.map((p) => html`<tr><td><img src="${photo(p.image)}" alt=""></td><td>${p.name_fr}<small>${p.kind === 'pack' ? p.items.map((i) => `${i.qty} × ${prod(i.product_id)?.name_fr}`).join(', ') : p.size}</small></td><td>${p.kind === 'pack' ? 'Pack' : D.categories.find((c) => c.id === p.category_id)?.name_fr || ''}</td><td class="n">${dh(p.price)}</td><td class="n">${dh(p.kind === 'pack' ? p.items.reduce((s, i) => s + (prod(i.product_id)?.cost || 0) * i.qty, 0) : p.cost)}</td><td class="n">${p.available}</td><td>${p.active ? 'Oui' : html`<span class="tag">Masqué</span>`}</td><td><button class="btn alt sm" data-edit="${p.id}">Modifier</button></td></tr>`), 'Ajoutez votre premier produit ou importez votre liste.')}`;
  },
  retours() {
    return html`${head('Retours')}<p class="panel">Pour enregistrer un retour, ouvrez une commande livrée ou refusée. Vous choisissez si le produit revient en stock.</p>
      ${table(['Date', 'Commande', 'Produit', '#Quantité', 'Remis en stock', 'Raison'], D.returns.map((r) => html`<tr><td>${day(r.created_at)}</td><td>${r.order_id}</td><td>${r.name}</td><td class="n">${r.qty}</td><td>${r.restocked ? 'Oui' : 'Non, perdu'}</td><td>${r.reason}</td></tr>`), 'Aucun retour enregistré.')}
      <h2>Commandes refusées sans retour enregistré</h2>${table(['N°', 'Client', 'Produits', '#Total', 'Statut', 'Action'], D.orders.filter((o) => o.status === 'refused' && o.items.some((i) => i.returned < i.qty)).map(orderRow), 'Tout est traité.')}`;
  },
  clients() {
    return html`${head('Clients', html`<button class="btn alt" data-export="customers">Exporter en CSV</button>`)}${table(['Client', 'Ville', '#Livrées', '#Refusées', 'Dernière commande', 'Action'], D.customers.map((c) => html`<tr><td>${c.name}<small>${c.phone}</small></td><td>${c.city}</td><td class="n"><b>${c.delivered}</b></td><td class="n">${c.refused}</td><td>${day(c.last_order)}</td><td><button class="btn alt sm" data-winback="${c.phone}">Message WhatsApp</button></td></tr>`), 'Les clients apparaissent après leur première commande.')}`;
  },
  resultats() {
    const net = R.revenue - R.cost - R.ads, pct = (a, b) => (b ? Math.round((a / b) * 100) + ' %' : 'pas encore');
    return html`${head('Résultats', periods())}<dl class="stats six"><div><dt>Chiffre d’affaires livré</dt><dd>${dh(R.revenue)}</dd></div><div><dt>Publicité</dt><dd>${dh(R.ads)}</dd></div><div><dt>Marge après publicité</dt><dd>${dh(net)}<small>avant livraison et frais</small></dd></div><div><dt>Publicité par commande</dt><dd>${R.orders ? dh(R.ads / R.orders) : 'pas encore'}</dd></div><div><dt>Taux de livraison</dt><dd>${pct(R.closed - R.refused, R.closed)}<small>${R.delivered} livrées, ${R.refused} refusées</small></dd></div><div><dt>Valeur du stock</dt><dd>${dh(R.stock_value)}<small>au prix d’achat</small></dd></div></dl>
      <section class="panel"><h2>Ventes livrées et publicité par jour</h2><div class="legend"><span><i style="background:#1747D1"></i>Ventes livrées</span><span><i style="background:#D9730D"></i>Publicité</span></div><div class="chart" id="chart"></div>
      <details><summary>Voir les chiffres</summary>${table(['Jour', '#Ventes livrées', '#Publicité'], [...R.days].reverse().map((d) => html`<tr><td>${day(d.day)}</td><td class="n">${dh(d.revenue)}</td><td class="n">${dh(d.ads)}</td></tr>`), '')}</details></section>
      <div class="two"><section><h2>D’où viennent les commandes</h2>${table(['Source', '#Commandes', '#Livrées', '#Refusées'], R.sources.map((s) => html`<tr><td>${s.source}<small>${s.campaign}</small></td><td class="n">${s.orders}</td><td class="n">${s.delivered}</td><td class="n">${s.refused}</td></tr>`), 'Aucune commande sur cette période.')}</section>
      <section><h2>Les plus vendus</h2>${table(['Produit', '#Quantité'], R.top.map((s) => html`<tr><td>${s.name}</td><td class="n">${s.qty}</td></tr>`), 'Aucune vente livrée.')}</section></div>`;
  },
  pubs() {
    const by = {};
    for (const s of R.spend) { const k = s.platform + '|' + s.campaign; (by[k] ??= { platform: s.platform, campaign: s.campaign, amount: 0 }).amount += s.amount; }
    const rows = Object.values(by).map((x) => { const o = R.sources.find((s) => s.source === x.platform && s.campaign === x.campaign); return { ...x, orders: o?.orders || 0, delivered: o?.delivered || 0 }; }).sort((a, b) => b.amount - a.amount);
    return html`${head('Publicités', html`<button class="btn" data-ad>Ajouter une dépense</button><button class="btn alt" data-import="ads">Importer depuis Meta (CSV)</button><button class="btn alt" data-link>Lien de campagne</button>`)}${periods()}
      <h2>Par campagne</h2>${table(['Campagne', 'Plateforme', '#Dépense', '#Commandes', '#Livrées', '#Coût par commande'], rows.map((x) => html`<tr><td>${x.campaign || 'Sans nom'}</td><td>${x.platform}</td><td class="n">${dh(x.amount)}</td><td class="n">${x.orders}</td><td class="n">${x.delivered}</td><td class="n">${x.orders ? dh(x.amount / x.orders) : 'aucune'}</td></tr>`), 'Ajoutez une dépense ou importez un export du Gestionnaire de publicités.')}
      <h2>Dépenses</h2>${table(['Jour', 'Campagne', '#Montant', 'Action'], R.spend.slice(0, 100).map((s) => html`<tr><td>${day(s.day)}</td><td>${s.campaign || 'Sans nom'}<small>${s.platform}</small></td><td class="n">${dh(s.amount)}</td><td><button class="link" data-unspend="${s.id}">Supprimer</button></td></tr>`), 'Aucune dépense sur cette période.')}`;
  },
  reglages() {
    const s = D.settings;
    return html`${head('Réglages')}<form class="panel grid" id="settings"><label class="f">Frais de livraison (DH)<input name="delivery_fee" inputmode="decimal" value="${s.delivery_fee ?? ''}"><small>Vide : « confirmée sur WhatsApp ». 0 : gratuite.</small></label><label class="f">Remise abonnés (%)<input name="sub_discount" inputmode="decimal" value="${s.sub_discount}"><small>De 0 à 50.</small></label>
      <label class="f">Prévenir combien de jours avant ?<input name="reminder_days" inputmode="numeric" value="${s.reminder_days}"></label><label class="f">Identifiant du pixel Meta<input name="meta_pixel_id" inputmode="numeric" value="${s.meta_pixel_id}"><small>Vide : aucun suivi publicitaire sur le site.</small></label><div class="all"><button class="btn">Enregistrer les réglages</button></div></form>
      <h2>Modèles de produit</h2>${table(['Modèle', 'Préremplit'], D.templates.map((t) => html`<tr><td>${t.name}</td><td>${[D.categories.find((c) => c.id === t.data.category_id)?.name_fr, NEEDS[t.data.usage_key || ''] !== 'Aucun' && NEEDS[t.data.usage_key]].filter(Boolean).join(', ')}</td></tr>`), 'Aucun modèle.')}<p class="hint">Pour créer ou modifier un modèle : ouvrez un produit, puis « Enregistrer comme modèle ».</p>`;
  },
};
const periods = () => html`<div class="segs" style="margin:0 0 6px">${[7, 30, 90].map((n) => html`<button data-days="${n}" data-f="d-${n}" aria-pressed="${n === days}">${n} jours</button>`)}</div>`;
const regulars = () => { const subs = new Set(D.subscriptions.map((s) => s.phone)); return D.customers.filter((c) => c.delivered > 0 && !subs.has(c.phone) && Date.now() - new Date(c.last_order) > 30 * 864e5); };

function chart() {
  const el = $('#chart'), W = Math.max(320, el.clientWidth), H = 250, L = 52, B = 26, T = 12, r = R.days, max0 = Math.max(10, ...r.flatMap((d) => [d.revenue, d.ads]));
  const mag = 10 ** Math.floor(Math.log10(max0 / 4)), step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k * 4 >= max0), max = step * 4;
  const x = (i) => L + (i * (W - L - 12)) / Math.max(1, r.length - 1), y = (v) => T + (H - T - B) * (1 - v / max);
  const line = (k, c) => html`<path d="${r.map((d, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(d[k]).toFixed(1)).join('')}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  const every = Math.ceil(r.length / (W < 560 ? 4 : 7));
  swap(el, html`<svg viewBox="0 0 ${W} ${H}" tabindex="0" role="img" aria-label="Ventes livrées et publicité par jour. Les chiffres sont dans le tableau dessous.">${[0, 1, 2, 3, 4].map((i) => html`<path d="M${L} ${y(i * step)}H${W - 12}" stroke="#DCE6F4"/><text x="${L - 8}" y="${y(i * step) + 4}" text-anchor="end">${num(i * step)}</text>`)}${r.map((d, i) => (i % every === 0 && i < r.length - every / 2 ? html`<text x="${x(i)}" y="${H - 6}" text-anchor="${i ? 'middle' : 'start'}">${day(d.day)}</text>` : ''))}${line('revenue', '#1747D1')}${line('ads', '#D9730D')}<g id="cross"></g></svg><div class="tip" hidden></div>`);
  const svg = $('svg', el), tip = $('.tip', el); let at = r.length - 1;
  const show = (i) => { at = Math.max(0, Math.min(r.length - 1, i)); const d = r[at]; $('#cross').innerHTML = String(html`<path d="M${x(at)} ${T}V${H - B}" stroke="#7288B5"/>${[['revenue', '#1747D1'], ['ads', '#D9730D']].map(([k, c]) => html`<circle cx="${x(at)}" cy="${y(d[k])}" r="5" fill="${c}" stroke="#fff" stroke-width="2"/>`)}`);
    tip.hidden = false; tip.innerHTML = String(html`<b>${day(d.day)}</b><br>Ventes : ${dh(d.revenue)}<br>Publicité : ${dh(d.ads)}`); tip.style.left = Math.max(0, Math.min(el.clientWidth - tip.offsetWidth, x(at) * (el.clientWidth / W) + (at > r.length / 2 ? -tip.offsetWidth - 12 : 12))) + 'px'; };
  const hide = () => { tip.hidden = true; $('#cross').innerHTML = ''; };
  svg.onpointermove = svg.onpointerdown = (e) => { const b = svg.getBoundingClientRect(); show(Math.round((((e.clientX - b.left) * W) / b.width - L) / ((W - L - 12) / Math.max(1, r.length - 1)))); };
  svg.onpointerleave = hide; svg.onblur = hide; svg.onfocus = () => show(at);
  svg.onkeydown = (e) => { if (e.key === 'ArrowLeft') show(at - 1); if (e.key === 'ArrowRight') show(at + 1); };
}

// ---- Dialogs
function box(title, body) { swap($('#box'), html`<div class="head"><h2 id="box-title">${title}</h2><button class="x" type="button" data-close aria-label="Fermer">×</button></div>${body}`); if (!$('#box').open) $('#box').showModal(); }
const closeBox = () => $('#box').close();
const values = (f) => Object.fromEntries(new FormData(f));

function orderBox(id) {
  const o = D.orders.find((x) => x.id === id), can = ['delivered', 'refused'].includes(o.status);
  box(`Commande ${o.id}`, html`<p>${tag(o.status)}</p><dl class="kv"><dt>Client</dt><dd>${o.name}</dd><dt>Téléphone</dt><dd>${o.phone}</dd><dt>Adresse</dt><dd>${o.address}, ${o.city}</dd>${o.note ? html`<dt>Remarque</dt><dd>${o.note}</dd>` : ''}<dt>Source</dt><dd>${o.source || 'direct'} ${o.campaign}</dd></dl>
    ${table(['Produit', '#Quantité', '#Prix', ...(can ? ['Retour'] : [])], o.items.map((i) => html`<tr><td>${i.name}</td><td class="n">${i.qty}</td><td class="n">${dh(i.price * i.qty)}</td>${can ? html`<td>${i.returned < i.qty ? html`<button class="btn alt sm" data-return="${i.id}">Retour</button>` : 'Tout retourné'}</td>` : ''}</tr>`), '')}
    <dl class="kv">${o.discount ? html`<dt>Remise</dt><dd>−${dh(o.discount)}</dd>` : ''}<dt>Livraison</dt><dd>${o.delivery_fee == null ? 'à confirmer avec le client' : dh(o.delivery_fee)}</dd><dt>À encaisser</dt><dd><b>${dh(total(o))}</b></dd></dl>
    <div class="acts">${(NEXT[o.status] || []).map(([s, l], n) => html`<button class="btn ${n ? 'alt' : ''}" data-status="${s}" data-id="${o.id}">${l}</button>`)}<button class="btn alt" data-msg="${o.id}">Message WhatsApp</button></div>`);
}
function returnBox(itemId) {
  const o = D.orders.find((x) => x.items.some((i) => i.id === itemId)), i = o.items.find((x) => x.id === itemId), max = i.qty - i.returned;
  box('Enregistrer un retour', html`<p>${i.name}, commande ${o.id}</p><form id="return" data-id="${i.id}" class="grid"><label class="f">Quantité retournée<input name="qty" type="number" min="1" max="${max}" value="${max}" required></label><label class="f">Raison<input name="reason" maxlength="200" value="${o.status === 'refused' ? 'Colis refusé' : ''}"></label><label class="check all"><input type="checkbox" name="restock" checked>Produit intact, le remettre en stock</label><div class="all"><button class="btn">Enregistrer le retour</button></div></form>`);
}
function stockBox(id) {
  const p = prod(id);
  box('Modifier le stock', html`<p>${p.name_fr} ${p.size} : <b>${p.stock} en stock</b></p><form id="stock" data-id="${id}" class="grid"><label class="f">Raison<select name="reason"><option value="delivery">Livraison fournisseur (ajouter)</option><option value="loss">Perte ou casse (retirer)</option><option value="correction">Inventaire (stock réel compté)</option></select></label><label class="f">Quantité<input name="qty" type="number" min="0" step="1" required></label><label class="f all">Remarque<input name="note" maxlength="200"></label><div class="all"><button class="btn">Enregistrer</button></div></form>`);
}

let editing = null;
function productBox(p, isNew = false) {
  editing = { ...p, items: (p.items || []).map((i) => ({ ...i })) };
  const e = editing, pack = e.kind === 'pack', f = (k, label, attrs = '', hint = '') => html`<label class="f">${label}<input name="${k}" value="${e[k] ?? ''}" ${attrs}>${hint ? html`<small>${hint}</small>` : ''}</label>`;
  box(e.id ? 'Modifier' : pack ? 'Créer un pack' : 'Ajouter un produit', html`<form id="product" class="grid">
    ${isNew && !pack && D.templates.length ? html`<label class="f all">Partir d’un modèle<select id="template"><option value="">Sans modèle</option>${D.templates.map((t) => html`<option value="${t.id}" ${t.id === e.template ? html`selected` : ''}>${t.name}</option>`)}</select><small>Le modèle remplit la catégorie, les textes et l’usage. Il reste le prix, le stock et la photo.</small></label>` : ''}
    ${f('name_fr', 'Nom en français', html`required minlength="2" maxlength="120"`)}${f('name_ar', 'Nom en arabe', html`required minlength="2" maxlength="120" dir="rtl" lang="ar"`)}
    <label class="f">Description en français<textarea name="desc_fr" rows="2">${e.desc_fr}</textarea></label><label class="f">Description en arabe<textarea name="desc_ar" rows="2" dir="rtl" lang="ar">${e.desc_ar}</textarea></label>
    ${f('price', 'Prix de vente (DH)', html`inputmode="decimal" required`)}
    ${pack ? html`<div class="all"><h3>Produits du pack</h3><div id="packlines"></div><button class="link" type="button" data-packadd>Ajouter un produit au pack</button><p class="hint" id="packsum"></p></div>` : html`${f('cost', 'Prix d’achat (DH)', html`inputmode="decimal"`, 'Sert à calculer la marge. Jamais visible par les clients.')}
    <label class="f">Catégorie<select name="category_id"><option value="">Aucune</option>${D.categories.map((c) => html`<option value="${c.id}" ${c.id === e.category_id ? html`selected` : ''}>${c.name_fr}</option>`)}</select></label>${f('size', 'Format', html`maxlength="40" placeholder="1 L"`)}
    ${e.id ? '' : f('stock', 'Stock de départ', html`type="number" min="0" step="1"`)}${f('low_stock', 'Prévenir quand il reste', html`type="number" min="0" step="1"`)}
    <label class="f">Usage dans le calculateur<select name="usage_key">${Object.entries(NEEDS).map(([k, l]) => html`<option value="${k}" ${k === (e.usage_key || '') ? html`selected` : ''}>${l}</option>`)}</select></label>${f('uses_per_unit', 'Usages par unité', html`inputmode="decimal"`, 'Exemple : 26 machines pour un bidon de 2 L.')}
    <label class="f all">Photo<input type="file" id="photo" accept="image/jpeg,image/png,image/webp"></label>`}
    <label class="check all"><input type="checkbox" name="active" ${e.active !== false ? html`checked` : ''}>Visible dans la boutique</label>
    <div class="all acts"><button class="btn">Enregistrer</button>${owner() && !pack ? html`<button class="btn alt" type="button" data-savetpl>Enregistrer comme modèle</button>` : ''}</div></form>`);
  if (pack) packLines();
}
function packLines() {
  const list = basics();
  swap($('#packlines'), html`${editing.items.map((i, n) => html`<div class="packline"><select data-pl="${n}" data-f="pl-${n}" aria-label="Produit">${list.map((p) => html`<option value="${p.id}" ${p.id === i.product_id ? html`selected` : ''}>${p.name_fr} ${p.size} (${dh(p.price)})</option>`)}</select><input type="number" min="1" max="50" value="${i.qty}" data-pq="${n}" data-f="pq-${n}" aria-label="Quantité"><button class="x" type="button" data-px="${n}" aria-label="Retirer">×</button></div>`)}`);
  const s = (k) => editing.items.reduce((a, i) => a + (prod(i.product_id)?.[k] || 0) * i.qty, 0);
  $('#packsum').textContent = editing.items.length ? `Séparément : ${dh(s('price'))}. Coût d’achat : ${dh(s('cost'))}.` : 'Ajoutez les produits que le client reçoit pour un mois.';
}
function readProduct() {
  const v = values($('#product')), e = editing;
  const p = { ...e, ...v, active: 'active' in v, price: parseNum(v.price), cost: parseNum(v.cost || 0), low_stock: Number(v.low_stock || 0), stock: Number(v.stock || 0), uses_per_unit: parseNum(v.uses_per_unit || 0) };
  p.slug = e.slug || slugify(`${p.name_fr} ${p.size || ''}`) || 'produit-' + Date.now(); delete p.template; delete p.available; return p;
}
async function saveProduct() {
  const p = readProduct();
  if ([p.price, p.cost, p.uses_per_unit].some((n) => !(n >= 0))) return toast('Écrivez des nombres valides pour les prix.', true);
  const merged = {}; for (const i of p.items) merged[i.product_id] = (merged[i.product_id] || 0) + i.qty;
  p.items = Object.entries(merged).map(([id, qty]) => ({ product_id: Number(id), qty }));
  const file = $('#photo')?.files[0];
  if (file) { try { p.image = await uploadPhoto(file); } catch (e) { console.error(e); return toast('La photo n’a pas pu être envoyée. Essayez un fichier JPG ou PNG.', true); } }
  if (p.kind === 'pack' && !p.image) p.image = 'pack';
  if (await act('save_product', { p }, 'Produit enregistré')) closeBox();
}

const pageUrl = new URL('./', location.href).href;
function message(phone, title, text) {
  box(title, html`<p class="hint">À ${phone}</p><div class="msg" dir="auto">${text}</div>${demo ? html`<p>En démo, le message n’est pas envoyé.</p>` : html`<a class="btn" target="_blank" rel="noopener" href="${waLink(phone, text)}">Ouvrir WhatsApp</a>`}`);
}
const list = (items, l) => items.map((i) => `• ${i.qty} × ${prod(i.product_id)?.['name_' + l] || i.name || ''}`).join('\n');
function remind(id) {
  const s = D.subscriptions.find((x) => x.id === id), ready = s.items.filter((i) => s.cycle % i.every === 0);
  message(s.phone, 'Message à l’abonné', s.lang === 'ar'
    ? `السلام ${s.name}، معاكم Tandif House Kamar.\nالباك الشهري ديالكم مبرمج نهار ${s.next_date.split('-').reverse().join('/')}:\n${list(ready, 'ar')}\n\nنصيفطوه ليكم؟ جاوبوا:\n1. نعم\n2. بغيت نبدل\n3. فوتوا هاد الشهر`
    : `Bonjour ${s.name}, c’est Tandif House Kamar.\nVotre pack du mois est prévu le ${s.next_date.split('-').reverse().join('/')} :\n${list(ready, 'fr')}\n\nOn vous l’envoie ? Répondez :\n1. Oui\n2. Je veux changer\n3. Pas ce mois-ci`);
}
function winback(phone) {
  const c = D.customers.find((x) => x.phone === phone);
  message(phone, 'Message au client', c.lang === 'ar' ? `السلام ${c.name}، معاكم Tandif House Kamar.\nواش بقاو ليكم مواد التنظيف؟ هنا تقدروا تحسبوا الباك ديال الشهر:\n${pageUrl}` : `Bonjour ${c.name}, c’est Tandif House Kamar.\nIl vous reste assez de produits ménagers ? Calculez votre pack du mois ici :\n${pageUrl}`);
}
function orderMsg(id) {
  const o = D.orders.find((x) => x.id === id), fee = o.delivery_fee == null, sum = num(total(o));
  message(o.phone, 'Message au client', o.lang === 'ar' ? `السلام ${o.name}، معاكم Tandif House Kamar.\nالطلب رقم ${o.id}:\n${list(o.items, 'ar')}\nالمجموع: ${sum} درهم${fee ? ' بلا التوصيل' : ''}، الخلاص عند الاستلام.\nالعنوان: ${o.address}، ${o.city}\nواش نأكدوا الطلب؟` : `Bonjour ${o.name}, c’est Tandif House Kamar.\nCommande n° ${o.id} :\n${list(o.items, 'fr')}\nTotal : ${sum} DH${fee ? ' hors livraison' : ''}, à payer à la livraison.\nAdresse : ${o.address}, ${o.city}\nVous confirmez ?`);
}

// ---- Files
function download(name, rows) {
  // A leading = + - @ would run as a formula when the file opens in Excel.
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map(cell).join(';')).join('\r\n')], { type: 'text/csv' })), download: name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const COLS = ['nom_fr', 'nom_ar', 'categorie', 'format', 'prix', 'cout', 'stock', 'seuil', 'description_fr', 'description_ar'];
function importBox(kind) {
  box(kind === 'ads' ? 'Importer les dépenses Meta' : 'Importer des produits', html`${kind === 'ads' ? html`<p>Dans le Gestionnaire de publicités, choisissez la répartition par jour, puis exportez en CSV. Le fichier doit contenir le jour, le nom de la campagne et le montant dépensé en DH.</p>` : html`<p>Remplissez le modèle dans Excel, puis enregistrez-le en « CSV UTF-8 ». Une ligne par produit.</p><p>Catégories : ${D.categories.map((c) => c.id).join(', ')}.</p><button class="link" type="button" data-model>Télécharger le modèle</button>`}<form id="import" data-kind="${kind}" class="grid"><label class="f all">Fichier CSV<input type="file" name="file" accept=".csv,text/csv" required></label><div class="all"><button class="btn">Importer</button></div></form><div id="report" role="status"></div>`);
}
async function runImport(form) {
  const rows = parseCsv(await form.file.files[0].text()), bad = []; let ok = 0;
  if (busy) return; busy = true; $('.btn', form).disabled = true;
  const pick = (r, ...names) => { const k = Object.keys(r).find((h) => names.some((n) => h.startsWith(n))); return k ? r[k] : ''; };
  for (const [n, r] of rows.entries()) {
    try {
      if (form.dataset.kind === 'ads') {
        const raw = pick(r, 'jour', 'day', 'debut des rapports', 'reporting starts'), m = raw.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/), d = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : raw, amount = parseNum(pick(r, 'montant depense', 'amount spent', 'montant'));
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !Number.isFinite(amount)) throw new Error('jour ou montant illisible');
        const cur = Object.keys(r).join(' ').match(/\((usd|eur|gbp)\)/); if (cur) throw new Error('montant en ' + cur[1].toUpperCase() + ', il faut des DH');
        if (amount === 0) continue;
        await rpc('save_ad_spend', { p: { day: d, platform: (pick(r, 'plateforme', 'platform') || 'facebook').toLowerCase(), campaign: pick(r, 'nom de la campagne', 'campaign name', 'campagne'), amount } });
      } else {
        const price = parseNum(r.prix || NaN), stock = Number(r.stock || 0);
        if (!r.nom_fr || !r.nom_ar) throw new Error('nom manquant'); if (!(price >= 0)) throw new Error('prix illisible'); if (!Number.isInteger(stock) || stock < 0) throw new Error('stock illisible');
        if (r.categorie && !D.categories.some((c) => c.id === r.categorie)) throw new Error('catégorie inconnue');
        await rpc('save_product', { p: { slug: slugify(`${r.nom_fr} ${r.format || ''}`) || 'produit-' + Date.now() + n, name_fr: r.nom_fr, name_ar: r.nom_ar, category_id: r.categorie, size: r.format, price, cost: parseNum(r.cout || 0), stock, low_stock: Number(r.seuil || 5), desc_fr: r.description_fr, desc_ar: r.description_ar } });
      }
      ok++;
    } catch (e) { bad.push(`Ligne ${n + 2} : ${/slug_key/.test(e.message) ? 'produit déjà présent' : e.message}`); }
  }
  busy = false; await load().catch((e) => toast(explain(e), true));
  $('.btn', form).disabled = false;
  swap($('#report'), html`<p><b>${ok} ligne${ok > 1 ? 's' : ''} importée${ok > 1 ? 's' : ''}.</b></p>${bad.length ? html`<p class="err">${bad.length} ligne${bad.length > 1 ? 's' : ''} à corriger :</p><ul>${bad.slice(0, 20).map((b) => html`<li>${b}</li>`)}</ul>` : ''}`);
}

// ---- Events
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset, id = Number(d.id);
  if ('demo' in d) { demoSignIn(AGENCY ? 'owner' : 'client'); return enter(); }
  if ('again' in d) return enter();
  if ('close' in d) return closeBox();
  if ('out' in d) { await signOut(); D = null; tab = HOME; return login(); }
  if ('reset' in d) { if (confirm('Effacer vos essais et remettre les données de démo ?')) { resetDemo(); location.reload(); } return; }
  if (d.tab) { tab = d.tab; filter = ''; draw(); return scrollTo(0, 0); }
  if (d.filter !== undefined) { filter = d.filter; return draw(); }
  if (d.days) { days = Number(d.days); try { await load(); } catch (x) { toast(explain(x), true); } return; }
  if (d.status) {
    if (d.status === 'cancelled' && !confirm(`Annuler la commande ${id} ?`)) return;
    if (await act('set_order_status', { p_order: id, p_status: d.status }, `Commande ${id} : ${STATUS[d.status][0].toLowerCase()}`) && $('#box').open) orderBox(id);
    return;
  }
  if (d.order) return orderBox(Number(d.order));
  if (d.return) return returnBox(Number(d.return));
  if (d.stock) return stockBox(Number(d.stock));
  if (d.edit) return productBox(prod(Number(d.edit)));
  if (d.new) return productBox({ kind: d.new, name_fr: '', name_ar: '', desc_fr: '', desc_ar: '', image: '', low_stock: 5, stock: 0, active: true, items: [] }, true);
  if ('packadd' in d) { const free = basics().find((p) => !editing.items.some((i) => i.product_id === p.id)); if (free) editing.items.push({ product_id: free.id, qty: 1 }); return packLines(); }
  if (d.px) { editing.items.splice(Number(d.px), 1); return packLines(); }
  if ('savetpl' in d) {
    const p = readProduct(), name = prompt('Nom du modèle', p.name_fr); if (!name) return;
    const keep = {}; for (const k of ['category_id', 'usage_key', 'uses_per_unit', 'low_stock', 'name_fr', 'name_ar', 'desc_fr', 'desc_ar']) keep[k] = p[k];
    return act('save_template', { p_name: name, p_data: keep }, 'Modèle enregistré');
  }
  if (d.remind) return remind(Number(d.remind));
  if (d.winback) return winback(d.winback);
  if (d.msg) return orderMsg(Number(d.msg));
  if (d.sub) {
    if (d.sub === 'cancel' && !confirm('Arrêter cet abonnement ?')) return;
    const r = await act('sub_action', { p_sub: id, p_action: d.sub }); if (r) toast(d.sub === 'confirm' ? `Commande ${r} créée` : 'Abonnement mis à jour'); return;
  }
  if (d.import) return importBox(d.import);
  if ('model' in d) return download('modele-produits.csv', [COLS]);
  if (d.export === 'orders') return download('commandes.csv', [['numero', 'date', 'statut', 'client', 'telephone', 'ville', 'adresse', 'produits', 'total'], ...D.orders.map((o) => [o.id, o.created_at.slice(0, 10), STATUS[o.status][0], o.name, o.phone, o.city, o.address, o.items.map((i) => `${i.qty} x ${i.name}`).join(', '), String(total(o)).replace('.', ',')])]);
  if (d.export === 'customers') return download('clients.csv', [['client', 'telephone', 'ville', 'livrees', 'refusees', 'derniere_commande'], ...D.customers.map((c) => [c.name, c.phone, c.city, c.delivered, c.refused, c.last_order.slice(0, 10)])]);
  if ('ad' in d) return box('Ajouter une dépense', html`<form id="ad" class="grid"><label class="f">Jour<input type="date" name="day" value="${today()}" max="${today()}" required></label><label class="f">Plateforme<select name="platform"><option>facebook</option><option>instagram</option><option>tiktok</option><option>google</option><option>influence</option></select></label><label class="f">Campagne<input name="campaign" maxlength="120"><small>Le même nom que dans le lien de campagne.</small></label><label class="f">Montant (DH)<input name="amount" inputmode="decimal" required></label><div class="all"><button class="btn">Enregistrer</button></div></form>`);
  if ('link' in d) return box('Lien de campagne', html`<p>Mettez ce lien dans la publicité. Les commandes seront reliées à la campagne.</p><form id="link" class="grid"><label class="f">Plateforme<select name="platform"><option>facebook</option><option>instagram</option><option>tiktok</option><option>google</option><option>influence</option></select></label><label class="f">Campagne<input name="campaign" maxlength="120" required></label><div class="all"><button class="btn">Copier le lien</button></div></form><p class="msg" id="out" hidden style="overflow-wrap:anywhere"></p>`);
  if (d.unspend && confirm('Supprimer cette dépense ?')) return act('delete_ad_spend', { p_id: Number(d.unspend) }, 'Dépense supprimée');
});
document.addEventListener('change', (e) => {
  const d = e.target.dataset;
  if (e.target.id === 'template') { const t = D.templates.find((x) => x.id === Number(e.target.value)); if (t) { const typed = values($('#product')); productBox({ ...editing, ...typed, ...t.data, active: true, template: t.id }, true); } }
  if (d.pl) { editing.items[d.pl].product_id = Number(e.target.value); packLines(); }
  if (d.pq) { editing.items[d.pq].qty = Math.min(50, Math.max(1, e.target.value | 0)); packLines(); }
});
document.addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target, v = values(f), id = Number(f.dataset.id);
  if (f.id === 'login') { const b = $('.btn', f); b.disabled = true; try { await signIn(v.email, v.password); f.reset(); await enter(); } catch (x) { login(explain(x)); } }
  if (f.id === 'product') saveProduct();
  if (f.id === 'import') runImport(f);
  if (f.id === 'return' && await act('record_return', { p_item: id, p_qty: Number(v.qty), p_restock: 'restock' in v, p_reason: v.reason }, 'Retour enregistré')) closeBox();
  if (f.id === 'stock') {
    const n = Number(v.qty), delta = v.reason === 'delivery' ? n : v.reason === 'loss' ? -n : n - prod(id).stock;
    if (!delta) return toast('Le stock ne change pas.');
    if (await act('adjust_stock', { p_product: id, p_delta: delta, p_reason: v.reason, p_note: v.note }, 'Stock mis à jour')) closeBox();
  }
  if (f.id === 'ad') { const amount = parseNum(v.amount); if (!(amount > 0)) return toast('Écrivez un montant en DH.', true); if (await act('save_ad_spend', { p: { ...v, amount } }, 'Dépense enregistrée')) closeBox(); }
  if (f.id === 'link') { const u = `${pageUrl}?utm_source=${v.platform}&utm_campaign=${encodeURIComponent(v.campaign.trim())}`; $('#out').hidden = false; $('#out').textContent = u; navigator.clipboard?.writeText(u).then(() => toast('Lien copié'), () => {}); }
  if (f.id === 'settings') { const fee = v.delivery_fee.trim() === '' ? null : parseNum(v.delivery_fee), p = { delivery_fee: fee, sub_discount: parseNum(v.sub_discount || 0), reminder_days: parseNum(v.reminder_days || 0), meta_pixel_id: v.meta_pixel_id.trim() }; if ([fee ?? 0, p.sub_discount, p.reminder_days].some((n) => !(n >= 0))) return toast(ERR.check, true); act('save_settings', { p }, 'Réglages enregistrés'); }
});
let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (D && tab === 'resultats' && $('#chart')) chart(); }, 150); });

if (signedIn()) { if (demo) demoSignIn(AGENCY ? 'owner' : 'client'); enter(); } else login();
