/* TANDIF HOUSE KAMAR — storefront behaviour (no dependencies) */
(function () {
  'use strict';

  var STORE = window.THK_STORE;
  if (!STORE) return;

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var IMG = 'assets/img/';
  var nf = new Intl.NumberFormat('fr-MA', { maximumFractionDigits: 2 });

  var productsById = {};
  STORE.products.forEach(function (p) { productsById[p.id] = p; });
  var categoriesById = {};
  STORE.categories.forEach(function (c) { categoriesById[c.id] = c; });

  function hasPrice(p) { return typeof p.price === 'number' && isFinite(p.price) && p.price >= 0; }
  function formatPrice(n) { return nf.format(n) + ' ' + STORE.currency; }
  function priceLabel(p) { return hasPrice(p) ? formatPrice(p.price) : 'السعر عند الطلب'; }
  function waUrl(text) {
    return 'https://wa.me/' + STORE.contact.whatsapp + (text ? '?text=' + encodeURIComponent(text) : '');
  }
  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'text') node.textContent = attrs[k];
      else if (k === 'class') node.className = attrs[k];
      else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c) node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return node;
  }
  /* Writes mixed Arabic/Latin text with each Latin run isolated in <bdi>,
     so brand names and punctuation keep their order inside RTL sentences. */
  function setBidiText(node, text) {
    node.textContent = '';
    String(text).split(/([A-Za-zÀ-ÿ0-9][A-Za-zÀ-ÿ0-9&'’\- ]*[A-Za-zÀ-ÿ0-9])/).forEach(function (part, i) {
      if (!part) return;
      if (i % 2 === 1) node.appendChild(el('bdi', { dir: 'ltr', text: part }));
      else node.appendChild(document.createTextNode(part));
    });
    return node;
  }
  function icon(name, cls) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'icon' + (cls ? ' ' + cls : ''));
    svg.setAttribute('aria-hidden', 'true');
    var use = document.createElementNS(ns, 'use');
    use.setAttribute('href', '#i-' + name);
    svg.appendChild(use);
    return svg;
  }

  /* Product image with graceful fallback (no broken-image icon) */
  function productImage(p, opts) {
    opts = opts || {};
    var box = el('div', { class: 'media-box' + (opts.cls ? ' ' + opts.cls : '') });
    if (!p.image) { box.classList.add('media-box--fallback'); box.appendChild(icon('image')); return box; }
    var img = el('img', {
      src: IMG + p.image + '-480.webp',
      srcset: IMG + p.image + '-480.webp 480w, ' + IMG + p.image + '-960.webp 960w',
      sizes: opts.sizes || '(min-width: 1200px) 360px, (min-width: 768px) 30vw, 46vw',
      width: '480', height: '480',
      alt: opts.alt === '' ? '' : p.name + ' — ' + p.brand + ' ' + p.line,
      loading: opts.eager ? 'eager' : 'lazy',
      decoding: 'async'
    });
    img.addEventListener('error', function () {
      img.remove();
      box.classList.add('media-box--fallback');
      box.appendChild(icon('image'));
    }, { once: true });
    box.appendChild(img);
    return box;
  }

  /* ------------------------------------------------------------------
   * Cart state — versioned localStorage with validation & error handling
   * ------------------------------------------------------------------ */
  var CART_KEY = 'thk.cart';
  var CART_VERSION = 1;
  var MAX_QTY = 99;
  var cart = loadCart();

  function storageAvailable() {
    try { var k = '__thk'; localStorage.setItem(k, k); localStorage.removeItem(k); return true; }
    catch (e) { return false; }
  }
  var canStore = storageAvailable();

  function loadCart() {
    try {
      var raw = localStorage.getItem(CART_KEY);
      if (!raw) return [];
      var data = JSON.parse(raw);
      if (!data || data.v !== CART_VERSION || !Array.isArray(data.items)) return [];
      return data.items
        .filter(function (i) { return i && productsById[i.id] && Number.isInteger(i.qty) && i.qty > 0; })
        .map(function (i) { return { id: i.id, qty: Math.min(i.qty, MAX_QTY) }; });
    } catch (e) { return []; }
  }
  function saveCart() {
    if (!canStore) return;
    try { localStorage.setItem(CART_KEY, JSON.stringify({ v: CART_VERSION, items: cart, savedAt: Date.now() })); }
    catch (e) { /* storage full or blocked: cart still works for this visit */ }
  }
  function cartUnits() { return cart.reduce(function (s, i) { return s + i.qty; }, 0); }
  function cartFullyPriced() { return cart.length > 0 && cart.every(function (i) { return hasPrice(productsById[i.id]); }); }
  function cartTotal() { return cart.reduce(function (s, i) { var p = productsById[i.id]; return s + (hasPrice(p) ? p.price * i.qty : 0); }, 0); }

  function addToCart(id, qty) {
    qty = Math.max(1, qty | 0);
    var line = cart.find(function (i) { return i.id === id; });
    if (line) line.qty = Math.min(MAX_QTY, line.qty + qty);
    else cart.push({ id: id, qty: Math.min(MAX_QTY, qty) });
    commit();
  }
  function setQty(id, qty) {
    var line = cart.find(function (i) { return i.id === id; });
    if (!line) return;
    if (qty <= 0) { removeFromCart(id); return; }
    line.qty = Math.min(MAX_QTY, qty);
    commit();
  }
  var lastRemoved = null;
  function removeFromCart(id) {
    var idx = cart.findIndex(function (i) { return i.id === id; });
    if (idx < 0) return;
    lastRemoved = { line: cart[idx], index: idx };
    cart.splice(idx, 1);
    commit();
    toast('تمت إزالة «' + productsById[id].name + '» من السلة', { undo: true });
  }
  function clearCart() { cart = []; commit(); }

  function commit() { saveCart(); renderCartBadge(); renderCart(); }

  // Keep tabs in sync
  window.addEventListener('storage', function (e) {
    if (e.key === CART_KEY) { cart = loadCart(); renderCartBadge(); renderCart(); }
  });

  /* ------------------------------------------------------------------
   * Header: mobile menu, active section, search shortcut
   * ------------------------------------------------------------------ */
  var menuBtn = $('[data-menu-toggle]');
  var mobileNav = $('#mobile-nav');
  function setMenu(open) {
    menuBtn.setAttribute('aria-expanded', String(open));
    mobileNav.hidden = !open;
    menuBtn.querySelector('use').setAttribute('href', open ? '#i-x' : '#i-menu');
  }
  menuBtn.addEventListener('click', function () { setMenu(menuBtn.getAttribute('aria-expanded') !== 'true'); });
  mobileNav.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !mobileNav.hidden) { setMenu(false); menuBtn.focus(); }
  });
  window.matchMedia('(min-width: 1024px)').addEventListener('change', function (m) { if (m.matches) setMenu(false); });

  $$('[data-focus-search]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      e.preventDefault();
      $('#catalogue').scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      setTimeout(function () { $('#search').focus({ preventScroll: true }); }, prefersReducedMotion() ? 0 : 350);
    });
  });
  function prefersReducedMotion() { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; }

  if ('IntersectionObserver' in window) {
    var navLinks = $$('.main-nav a');
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        navLinks.forEach(function (a) {
          if (a.getAttribute('href') === '#' + en.target.id) a.setAttribute('aria-current', 'true');
          else a.removeAttribute('aria-current');
        });
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    ['categories', 'catalogue', 'how-to-order', 'about', 'contact'].forEach(function (id) { var s = document.getElementById(id); if (s) io.observe(s); });
  }

  /* ------------------------------------------------------------------
   * Catalogue: categories, filter, search, sort
   * ------------------------------------------------------------------ */
  var state = { category: 'all', query: '', sort: 'default' };
  var grid = $('[data-product-grid]');
  var countEl = $('[data-results-count]');
  var emptyEl = $('[data-empty-state]');
  var searchInput = $('#search');
  var sortSelect = $('[data-sort]');
  var chipsWrap = $('[data-filter-chips]');

  function countIn(catId) { return STORE.products.filter(function (p) { return catId === 'all' || p.category === catId; }).length; }

  function renderCategoryCards() {
    var wrap = $('[data-category-cards]');
    STORE.categories.forEach(function (c) {
      var first = STORE.products.find(function (p) { return p.category === c.id; });
      var n = countIn(c.id);
      if (!n) return;
      var btn = el('button', { class: 'category-card', type: 'button', 'data-category': c.id }, [
        first ? el('img', { class: 'category-card__img', src: IMG + first.image + '-480.webp', width: '480', height: '480', alt: '', loading: 'lazy', decoding: 'async' }) : null,
        el('span', { class: 'category-card__text' }, [
          el('span', { class: 'category-card__group', lang: 'fr', text: c.group }),
          el('span', { class: 'category-card__name', text: c.name }),
          el('span', { class: 'category-card__count' }, [n + (n === 1 ? ' منتج' : n === 2 ? ' منتجان' : ' منتجات') + ' — عرض القسم ', icon('arrow')])
        ])
      ]);
      btn.addEventListener('click', function () {
        setCategory(c.id);
        $('#catalogue').scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
        setTimeout(function () { var chip = chipsWrap.querySelector('[aria-pressed="true"]'); if (chip) chip.focus({ preventScroll: true }); }, prefersReducedMotion() ? 0 : 400);
      });
      wrap.appendChild(el('li', null, [btn]));
    });
  }

  function renderChips() {
    var all = [{ id: 'all', name: 'الكل' }].concat(STORE.categories);
    chipsWrap.innerHTML = '';
    all.forEach(function (c) {
      var n = countIn(c.id);
      if (!n) return;
      var chip = el('button', { class: 'chip', type: 'button', 'aria-pressed': String(state.category === c.id), 'data-cat': c.id }, [
        c.name, el('span', { class: 'chip__count', text: '(' + n + ')' })
      ]);
      chip.addEventListener('click', function () { setCategory(c.id); });
      chipsWrap.appendChild(chip);
    });
  }

  function renderSortOptions() {
    var anyPrice = STORE.products.some(hasPrice);
    var opts = [['default', 'الترتيب المقترح'], ['name', 'الاسم (أ — ي)']];
    if (anyPrice) opts.push(['price-asc', 'السعر: من الأقل'], ['price-desc', 'السعر: من الأعلى']);
    sortSelect.innerHTML = '';
    opts.forEach(function (o) { sortSelect.appendChild(el('option', { value: o[0], text: o[1] })); });
    sortSelect.value = state.sort;
  }

  function setCategory(id) {
    state.category = id;
    $$('.chip', chipsWrap).forEach(function (c) { c.setAttribute('aria-pressed', String(c.getAttribute('data-cat') === id)); });
    renderProducts();
  }

  function normalize(s) {
    return String(s || '').toLowerCase()
      .normalize('NFD').replace(/[̀-ًͯ-ْٰ]/g, '') // Latin accents + Arabic diacritics
      .replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
  }

  function filteredProducts() {
    var q = normalize(state.query);
    var list = STORE.products.filter(function (p) {
      if (state.category !== 'all' && p.category !== state.category) return false;
      if (!q) return true;
      var hay = normalize([p.name, p.brand, p.line, p.summary, p.description, (categoriesById[p.category] || {}).name].join(' '));
      return q.split(/\s+/).every(function (t) { return hay.indexOf(t) !== -1; });
    });
    var arr = list.slice();
    if (state.sort === 'name') arr.sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); });
    if (state.sort === 'price-asc' || state.sort === 'price-desc') {
      var dir = state.sort === 'price-asc' ? 1 : -1;
      arr.sort(function (a, b) {
        if (!hasPrice(a) && !hasPrice(b)) return 0;
        if (!hasPrice(a)) return 1; if (!hasPrice(b)) return -1; // unpriced last
        return (a.price - b.price) * dir;
      });
    }
    return arr;
  }

  function productCard(p) {
    var cat = categoriesById[p.category];
    var mediaBtn = el('button', { class: 'product-card__media', type: 'button', 'aria-label': 'تفاصيل ' + p.name, tabindex: '-1' }, [productImage(p, { alt: '' })]);
    mediaBtn.addEventListener('click', function () { openProduct(p.id, titleBtn); });
    var titleBtn = el('button', { type: 'button', 'aria-haspopup': 'dialog', text: p.name });
    titleBtn.addEventListener('click', function () { openProduct(p.id, titleBtn); });

    var detailsBtn = el('button', { class: 'btn btn--secondary', type: 'button', 'aria-haspopup': 'dialog', 'aria-label': 'تفاصيل ' + p.name, text: 'التفاصيل' });
    detailsBtn.addEventListener('click', function () { openProduct(p.id, detailsBtn); });
    var addBtn = el('button', { class: 'btn btn--primary', type: 'button', 'aria-label': 'أضيفي ' + p.name + ' إلى السلة' }, [icon('plus'), 'أضيفي للسلة']);
    addBtn.addEventListener('click', function () {
      addToCart(p.id, 1);
      toast('أُضيف «' + p.name + '» إلى السلة', { openCart: true });
    });

    return el('li', null, [
      el('article', { class: 'product-card' }, [
        mediaBtn,
        el('div', { class: 'product-card__body' }, [
          el('p', { class: 'product-brand', text: p.brand + ' · ' + p.line }),
          el('h3', { class: 'product-card__title' }, [titleBtn]),
          setBidiText(el('p', { class: 'product-card__summary' }), p.summary),
          cat ? el('p', { class: 'badge', text: cat.name }) : null,
          el('div', { class: 'product-card__foot' }, [
            el('p', { class: 'price' + (hasPrice(p) ? '' : ' price--request'), text: priceLabel(p) }),
            el('div', { class: 'product-card__actions' }, [detailsBtn, addBtn])
          ])
        ])
      ])
    ]);
  }

  function renderProducts() {
    var list = filteredProducts();
    grid.innerHTML = '';
    list.forEach(function (p) { grid.appendChild(productCard(p)); });
    emptyEl.hidden = list.length > 0;
    var n = list.length;
    countEl.textContent = n === 0 ? 'لا توجد نتائج' : 'عرض ' + n + ' من ' + STORE.products.length + ' منتجات';
  }

  var searchTimer;
  searchInput.addEventListener('input', function () {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () { state.query = searchInput.value; renderProducts(); }, 150);
  });
  sortSelect.addEventListener('change', function () { state.sort = sortSelect.value; renderProducts(); });
  $('[data-reset-filters]').addEventListener('click', function () {
    state.query = ''; searchInput.value = ''; setCategory('all'); searchInput.focus();
  });

  /* ------------------------------------------------------------------
   * Dialog helpers (native <dialog>: focus trap + Esc built in)
   * ------------------------------------------------------------------ */
  var returnFocus = new WeakMap();
  function openDialog(dlg, opener) {
    if (opener) returnFocus.set(dlg, opener);
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    document.body.classList.add('is-locked');
  }
  function closeDialog(dlg) {
    if (dlg.open) { if (typeof dlg.close === 'function') dlg.close(); else dlg.removeAttribute('open'); }
  }
  $$('dialog').forEach(function (dlg) {
    dlg.addEventListener('close', function () {
      if (!$$('dialog').some(function (d) { return d.open; })) document.body.classList.remove('is-locked');
      var f = returnFocus.get(dlg);
      if (f && document.contains(f)) f.focus();
    });
    // click on backdrop closes
    dlg.addEventListener('click', function (e) { if (e.target === dlg) closeDialog(dlg); });
    $$('[data-close-dialog]', dlg).forEach(function (b) {
      b.addEventListener('click', function () {
        var goto = b.getAttribute('data-goto');
        closeDialog(dlg);
        if (goto) { var t = $(goto); if (t) t.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' }); }
      });
    });
  });

  /* Product detail */
  var pd = $('#product-dialog');
  var pdState = { id: null, qty: 1 };
  function openProduct(id, opener) {
    var p = productsById[id]; if (!p) return;
    pdState.id = id; pdState.qty = 1;
    var media = $('[data-pd-media]', pd);
    media.innerHTML = '';
    media.className = 'product-dialog__media';
    media.appendChild(productImage(p, { eager: true, sizes: '(min-width: 768px) 440px, 92vw' }));
    $('[data-pd-brand]', pd).textContent = p.brand + ' · ' + p.line;
    $('[data-pd-title]', pd).textContent = p.name;
    $('[data-pd-category]', pd).textContent = (categoriesById[p.category] || {}).name || '';
    setBidiText($('[data-pd-desc]', pd), p.description);
    var price = $('[data-pd-price]', pd);
    price.textContent = priceLabel(p);
    price.className = 'price price--lg' + (hasPrice(p) ? '' : ' price--request');
    $$('[data-wa-link]', pd).forEach(function (a) { a.href = waUrl('السلام عليكم، أود الاستفسار عن: ' + p.name + ' (' + p.brand + ' ' + p.line + ')'); });
    renderPdQty();
    openDialog(pd, opener);
  }
  function renderPdQty() {
    $('[data-pd-qty-value]', pd).textContent = pdState.qty;
    $('[data-pd-qty="-1"]', pd).disabled = pdState.qty <= 1;
    $('[data-pd-qty="1"]', pd).disabled = pdState.qty >= MAX_QTY;
  }
  $$('[data-pd-qty]', pd).forEach(function (b) {
    b.addEventListener('click', function () {
      pdState.qty = Math.min(MAX_QTY, Math.max(1, pdState.qty + Number(b.getAttribute('data-pd-qty'))));
      renderPdQty();
    });
  });
  $('[data-pd-add]', pd).addEventListener('click', function () {
    var p = productsById[pdState.id];
    addToCart(p.id, pdState.qty);
    closeDialog(pd);
    toast('أُضيف «' + p.name + '» × ' + pdState.qty + ' إلى السلة', { openCart: true });
  });

  /* ------------------------------------------------------------------
   * Cart drawer
   * ------------------------------------------------------------------ */
  var drawer = $('#cart-dialog');
  var views = $$('[data-view]', drawer);
  function showView(name) {
    views.forEach(function (v) { v.hidden = v.getAttribute('data-view') !== name; });
    $('[data-drawer-title]', drawer).textContent = name === 'checkout' ? 'معلومات التوصيل' : name === 'sent' ? 'إرسال الطلب' : 'سلة المشتريات';
  }
  function openCart(opener) {
    showView('cart'); renderCart();
    openDialog(drawer, opener || $('[data-open-cart]'));
  }
  $$('[data-open-cart]').forEach(function (b) { b.addEventListener('click', function () { openCart(b); }); });

  function renderCartBadge() {
    var n = cartUnits();
    $$('[data-cart-count]').forEach(function (b) {
      var prev = b.textContent;
      b.textContent = n > 99 ? '99+' : String(n);
      b.hidden = n === 0;
      if (prev !== b.textContent && n > 0 && !prefersReducedMotion()) {
        b.classList.remove('is-bumped'); void b.offsetWidth; b.classList.add('is-bumped');
      }
    });
    $$('[data-cart-count-label]').forEach(function (l) { l.textContent = n === 0 ? 'فارغة' : unitsLabel(n); });
  }
  function unitsLabel(n) {
    if (n === 1) return 'قطعة واحدة';
    if (n === 2) return 'قطعتان';
    if (n <= 10) return n + ' قطع';
    return n + ' قطعة';
  }

  function renderCart() {
    var list = $('[data-cart-list]', drawer);
    var empty = $('[data-cart-empty]', drawer);
    var foot = $('[data-cart-foot]', drawer);
    list.innerHTML = '';
    cart.forEach(function (line) {
      var p = productsById[line.id];
      var minus = el('button', { class: 'qty__btn', type: 'button', 'aria-label': 'إنقاص كمية ' + p.name }, [icon('minus')]);
      var plus = el('button', { class: 'qty__btn', type: 'button', 'aria-label': 'زيادة كمية ' + p.name }, [icon('plus')]);
      plus.disabled = line.qty >= MAX_QTY;
      var remove = el('button', { class: 'icon-btn cart-item__remove', type: 'button', 'aria-label': 'إزالة ' + p.name + ' من السلة' }, [icon('trash')]);
      minus.addEventListener('click', function () { if (line.qty <= 1) removeFromCart(p.id); else { setQty(p.id, line.qty - 1); focusLine(p.id, 0); } });
      plus.addEventListener('click', function () { setQty(p.id, line.qty + 1); focusLine(p.id, 1); });
      remove.addEventListener('click', function () { removeFromCart(p.id); var first = $('[data-cart-list] button', drawer); (first || $('[data-close-dialog]', drawer)).focus(); });
      var lineTotal = hasPrice(p) ? formatPrice(p.price * line.qty) : 'السعر عند الطلب';
      list.appendChild(el('li', { class: 'cart-item', 'data-line': p.id }, [
        productImage(p, { cls: 'cart-item__img', alt: '', sizes: '76px' }),
        el('div', null, [
          el('p', { class: 'cart-item__name', text: p.name }),
          el('p', { class: 'cart-item__meta', text: p.brand + ' · ' + p.line }),
          el('div', { class: 'cart-item__row' }, [
            el('div', { class: 'qty qty--sm', role: 'group', 'aria-label': 'كمية ' + p.name }, [
              minus, el('output', { class: 'qty__value', 'aria-live': 'polite', text: String(line.qty) }), plus
            ]),
            el('p', { class: 'cart-item__price', text: lineTotal }),
            remove
          ])
        ])
      ]));
    });
    var isEmpty = cart.length === 0;
    empty.hidden = !isEmpty;
    foot.hidden = isEmpty;
    $('[data-cart-units]', drawer).textContent = cartUnits();
    var total = $('[data-cart-total]', drawer);
    var note = $('[data-cart-note]', drawer);
    if (cartFullyPriced()) {
      total.textContent = formatPrice(cartTotal());
      note.textContent = 'رسوم التوصيل تُؤكَّد معكِ عبر واتساب. الدفع عند الاستلام.';
    } else {
      total.textContent = 'يُؤكَّد عبر واتساب';
      note.textContent = 'سنؤكد معكِ الأسعار ورسوم التوصيل عبر واتساب قبل الإرسال. الدفع عند الاستلام.';
    }
    // If the cart becomes empty while on checkout, go back
    if (isEmpty && !$('[data-view="checkout"]', drawer).hidden) showView('cart');
  }
  function focusLine(id, which) {
    var li = $('[data-line="' + id + '"]', drawer);
    if (li) { var btns = $$('.qty__btn', li); if (btns[which]) btns[which].focus(); }
  }

  $('[data-goto-checkout]', drawer).addEventListener('click', function () {
    if (!cart.length) return;
    showView('checkout');
    restoreDraft();
    $('#c-name').focus();
  });
  $$('[data-back-to-cart]', drawer).forEach(function (b) {
    b.addEventListener('click', function () { showView('cart'); renderCart(); $('[data-goto-checkout]', drawer).focus(); });
  });

  /* ------------------------------------------------------------------
   * Checkout form → WhatsApp hand-off (no fake success, no backend)
   * ------------------------------------------------------------------ */
  var form = $('#checkout-form');
  var submitBtn = $('[data-submit]', drawer);
  var submitLabel = $('[data-submit-label]', drawer);
  var DRAFT_KEY = 'thk.checkoutDraft.v1';

  var rules = {
    name: function (v) { return v.trim().length < 3 ? 'يرجى إدخال الاسم الكامل (3 أحرف على الأقل).' : ''; },
    phone: function (v) {
      var d = v.replace(/[\s.\-()]/g, '');
      if (!d) return 'يرجى إدخال رقم الهاتف.';
      return /^(?:\+212|00212|0)[5-7]\d{8}$/.test(d) ? '' : 'رقم الهاتف غير صحيح. استعملي رقماً مغربياً مثل ⁦06 12 34 56 78⁩.';
    },
    city: function (v) { return v.trim().length < 2 ? 'يرجى إدخال المدينة.' : ''; },
    address: function (v) { return v.trim().length < 8 ? 'يرجى كتابة عنوان التوصيل بالتفصيل (الحي، الشارع، الرقم).' : ''; }
  };
  var labels = { name: 'الاسم الكامل', phone: 'رقم الهاتف', city: 'المدينة', address: 'عنوان التوصيل' };

  function fieldEl(name) { return form.elements[name]; }
  function showFieldError(name, msg) {
    var input = fieldEl(name);
    var err = document.getElementById(input.id + '-err');
    if (msg) { input.setAttribute('aria-invalid', 'true'); err.textContent = msg; err.hidden = false; }
    else { input.removeAttribute('aria-invalid'); err.textContent = ''; err.hidden = true; }
  }
  Object.keys(rules).forEach(function (name) {
    var input = fieldEl(name);
    input.addEventListener('blur', function () { if (input.value) showFieldError(name, rules[name](input.value)); });
    input.addEventListener('input', function () { if (input.getAttribute('aria-invalid') === 'true') showFieldError(name, rules[name](input.value)); saveDraft(); });
  });
  fieldEl('note').addEventListener('input', saveDraft);

  function saveDraft() {
    if (!canStore) return;
    try {
      var d = {};
      ['name', 'phone', 'city', 'address', 'note'].forEach(function (k) { d[k] = fieldEl(k).value; });
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify(d));
    } catch (e) { /* ignore */ }
  }
  function restoreDraft() {
    try {
      var d = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null');
      if (!d) return;
      ['name', 'phone', 'city', 'address', 'note'].forEach(function (k) { if (typeof d[k] === 'string' && !fieldEl(k).value) fieldEl(k).value = d[k]; });
    } catch (e) { /* ignore */ }
  }

  function buildMessage(data) {
    var lines = ['السلام عليكم، أود تأكيد الطلب التالي من تنظيف هاوس قمر:', ''];
    cart.forEach(function (l, i) {
      var p = productsById[l.id];
      lines.push((i + 1) + '. ' + p.name + ' — ' + p.brand + ' ' + p.line + ' × ' + l.qty + (hasPrice(p) ? ' (' + formatPrice(p.price * l.qty) + ')' : ''));
    });
    lines.push('');
    if (cartFullyPriced()) lines.push('المجموع (بدون التوصيل): ' + formatPrice(cartTotal()));
    else lines.push('المرجو تأكيد السعر ورسوم التوصيل.');
    lines.push('');
    lines.push('الاسم: ' + data.name.trim());
    lines.push('الهاتف: ' + data.phone.trim());
    lines.push('المدينة: ' + data.city.trim());
    lines.push('العنوان: ' + data.address.trim());
    if (data.note.trim()) lines.push('ملاحظة: ' + data.note.trim());
    lines.push('');
    lines.push('الدفع عند الاستلام.');
    return lines.join('\n');
  }

  var submitting = false;
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (submitting) return; // prevent duplicate submissions
    var data = {};
    ['name', 'phone', 'city', 'address', 'note'].forEach(function (k) { data[k] = fieldEl(k).value; });
    var errors = [];
    Object.keys(rules).forEach(function (k) {
      var msg = rules[k](data[k]);
      showFieldError(k, msg);
      if (msg) errors.push({ name: k, msg: msg });
    });
    var box = $('[data-form-errors]', form);
    var ul = $('[data-form-errors-list]', form);
    ul.innerHTML = '';
    if (errors.length) {
      errors.forEach(function (er) {
        var a = el('a', { href: '#' + fieldEl(er.name).id, text: labels[er.name] + ': ' + er.msg });
        a.addEventListener('click', function (ev) { ev.preventDefault(); fieldEl(er.name).focus(); });
        ul.appendChild(el('li', null, [a]));
      });
      box.hidden = false;
      if (errors.length > 1) box.focus(); else fieldEl(errors[0].name).focus();
      return;
    }
    box.hidden = true;
    if (!cart.length) { showView('cart'); return; }

    submitting = true;
    submitBtn.disabled = true;
    submitLabel.textContent = 'جارٍ فتح واتساب…';

    var url = waUrl(buildMessage(data));
    var win = null;
    try { win = window.open(url, '_blank', 'noopener'); } catch (err) { win = null; }

    var link = $('[data-sent-link]', drawer);
    link.href = url;
    // window.open with noopener returns null in most browsers, so always offer the manual link
    $('[data-popup-hint]', drawer).hidden = false;
    showView('sent');
    $('[data-sent-title]', drawer).focus();

    setTimeout(function () {
      submitting = false;
      submitBtn.disabled = false;
      submitLabel.textContent = 'إرسال الطلب عبر واتساب';
    }, 3000);
  });

  $('[data-finish-order]', drawer).addEventListener('click', function () {
    clearCart();
    form.reset();
    try { sessionStorage.removeItem(DRAFT_KEY); } catch (e) { /* ignore */ }
    closeDialog(drawer);
    toast('شكراً لكِ! سنتواصل معكِ عبر واتساب لتأكيد الطلب.');
  });

  /* ------------------------------------------------------------------
   * Toast
   * ------------------------------------------------------------------ */
  var toastEl = $('[data-toast]');
  var toastTimer;
  function toast(msg, opts) {
    opts = opts || {};
    clearTimeout(toastTimer);
    toastEl.innerHTML = '';
    toastEl.appendChild(icon('check'));
    toastEl.appendChild(el('span', { text: msg }));
    if (opts.openCart) {
      var b = el('button', { type: 'button', text: 'عرض السلة' });
      b.addEventListener('click', function () { hideToast(); openCart(); });
      toastEl.appendChild(b);
    }
    if (opts.undo && lastRemoved) {
      var u = el('button', { type: 'button', text: 'تراجع' });
      u.addEventListener('click', function () {
        if (lastRemoved && !cart.find(function (i) { return i.id === lastRemoved.line.id; })) {
          cart.splice(lastRemoved.index, 0, lastRemoved.line); lastRemoved = null; commit();
        }
        hideToast();
      });
      toastEl.appendChild(u);
    }
    // Inside a modal dialog the toast must live in the top layer to stay visible/clickable
    var host = $$('dialog').find(function (d) { return d.open; });
    (host || document.body).appendChild(toastEl);
    toastEl.hidden = false;
    toastTimer = setTimeout(hideToast, opts.undo || opts.openCart ? 6000 : 4000);
  }
  function hideToast() { toastEl.hidden = true; document.body.appendChild(toastEl); }

  /* ------------------------------------------------------------------
   * Init
   * ------------------------------------------------------------------ */
  $$('[data-wa-link]').forEach(function (a) { if (!a.closest('dialog')) a.href = waUrl(); });
  var y = $('[data-year]'); if (y) y.textContent = new Date().getFullYear();
  renderCategoryCards();
  renderChips();
  renderSortOptions();
  renderProducts();
  renderCartBadge();
  renderCart();
})();
