(function () {
    try {
      var t = localStorage.getItem('expense-tracker:v1:theme');
      if (t === 'dark' || t === 'light') document.documentElement.setAttribute('data-theme', t);
    } catch (e) {}
  })();



(function () {
  'use strict';

  var KEY_ENTRIES = 'expense-tracker:v1:entries';
  var KEY_THEME = 'expense-tracker:v1:theme';
  var KEY_CUR = 'expense-tracker:v1:currency';
  var CATEGORIES = {
    expense: ['Food', 'Transport', 'Rent', 'Utilities', 'Shopping', 'Health', 'Entertainment', 'Education', 'Other'],
    income: ['Salary', 'Freelance', 'Investment', 'Gift', 'Other income']
  };
  var CURRENCIES = ['USD', 'EUR', 'GBP', 'PKR', 'INR'];
  var ICONS = {
    plus: '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M10 4v12M4 10h12"/></svg>',
    minus: '<svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 10h12"/></svg>'
  };

  /* ---------- storage (falls back to memory if localStorage is blocked) ---------- */
  var mem = {};
  function read(k) {
    try { return localStorage.getItem(k); } catch (e) { return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null; }
  }
  function write(k, v) {
    mem[k] = v;
    try { localStorage.setItem(k, v); } catch (e) {}
  }

  /* ---------- helpers ---------- */
  function pad(n) { return String(n).padStart(2, '0'); }
  function dateStr(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function today() { return dateStr(new Date()); }
  function daysAgo(n) { var d = new Date(); d.setDate(d.getDate() - n); return dateStr(d); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function fmtDate(s) {
    var p = s.split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function h(tag, props) {
    var n = document.createElement(tag);
    props = props || {};
    Object.keys(props).forEach(function (k) {
      var v = props[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') n.className = v;
      else n.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c === null || c === undefined || c === false) continue;
      n.appendChild(c.nodeType ? c : document.createTextNode(c));
    }
    return n;
  }
  function $(id) { return document.getElementById(id); }

  /* ---------- data ---------- */
  function isValid(e) {
    return e && typeof e === 'object' && typeof e.id === 'string' && typeof e.title === 'string' &&
      typeof e.amount === 'number' && isFinite(e.amount) && e.amount > 0 &&
      (e.type === 'income' || e.type === 'expense') && typeof e.category === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(e.date);
  }
  function samples() {
    var base = Date.now();
    var rows = [
      ['income', 'Monthly salary', 3200, 'Salary', 11],
      ['expense', 'Apartment rent', 1100, 'Rent', 10],
      ['expense', 'Groceries', 86.4, 'Food', 8],
      ['income', 'Logo design project', 450, 'Freelance', 6],
      ['expense', 'Electricity bill', 64.2, 'Utilities', 5],
      ['expense', 'Bus pass', 35, 'Transport', 4],
      ['expense', 'Dinner with friends', 42.5, 'Food', 2],
      ['expense', 'Online course', 29, 'Education', 1]
    ];
    return rows.map(function (r, i) {
      return { id: uid() + i, type: r[0], title: r[1], amount: r[2], category: r[3], date: daysAgo(r[4]), created: base + i, sample: true };
    });
  }
  function loadEntries() {
    var raw = read(KEY_ENTRIES);
    if (raw === null) {
      var s = samples();
      write(KEY_ENTRIES, JSON.stringify(s));
      return s;
    }
    try {
      var a = JSON.parse(raw);
      return Array.isArray(a) ? a.filter(isValid) : [];
    } catch (e) { return []; }
  }
  function persist() { write(KEY_ENTRIES, JSON.stringify(entries)); }

  /* ---------- state ---------- */
  var entries = loadEntries();
  var editingId = null;
  var pendingId = null;
  var cur = read(KEY_CUR);
  if (CURRENCIES.indexOf(cur) < 0) cur = 'USD';
  var nf;
  function makeFmt() { nf = new Intl.NumberFormat('en-US', { style: 'currency', currency: cur }); }
  function money(cents) { return nf.format(cents / 100); }
  function signed(e) { return (e.type === 'income' ? '+' : '\u2212') + nf.format(e.amount); }
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var els = {
    currency: $('currency'), theme: $('theme-toggle'), moon: $('icon-moon'), sun: $('icon-sun'),
    note: $('sample-note'), removeSamples: $('remove-samples'),
    tin: $('total-income'), tex: $('total-expense'), tbal: $('total-balance'), balCard: $('balance-card'), balNote: $('balance-note'),
    formPanel: $('form-panel'), formTitle: $('form-title'), form: $('entry-form'),
    typeExpense: $('type-expense'), typeIncome: $('type-income'),
    title: $('title'), amount: $('amount'), amountCur: $('amount-cur'), category: $('category'), date: $('date'),
    error: $('form-error'), submit: $('submit-btn'), cancel: $('cancel-edit'),
    listTitle: $('list-title'), count: $('count'), search: $('search'), fcat: $('filter-category'), ftype: $('filter-type'),
    list: $('entry-list'), empty: $('empty-state'), chart: $('chart'), chartTotal: $('chart-total'), toast: $('toast')
  };

  /* ---------- toast ---------- */
  var toastTimer;
  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.remove('show'); }, 2400);
  }

  /* ---------- rendering ---------- */
  function totals() {
    var inc = 0, exp = 0;
    entries.forEach(function (e) {
      var c = Math.round(e.amount * 100);
      if (e.type === 'income') inc += c; else exp += c;
    });
    return { inc: inc, exp: exp, bal: inc - exp };
  }
  function renderSummary() {
    var t = totals();
    els.tin.textContent = money(t.inc);
    els.tex.textContent = money(t.exp);
    els.tbal.textContent = money(t.bal);
    els.balCard.classList.toggle('is-negative', t.bal < 0);
    els.balNote.textContent = t.bal < 0 ? 'You have spent more than you earned' : 'Income minus expenses';
  }
  function filtered() {
    var q = els.search.value.trim().toLowerCase();
    var cat = els.fcat.value;
    var typ = els.ftype.value;
    return entries.filter(function (e) {
      if (cat !== 'all' && e.category !== cat) return false;
      if (typ !== 'all' && e.type !== typ) return false;
      if (q && (e.title + ' ' + e.category + ' ' + e.amount).toLowerCase().indexOf(q) < 0) return false;
      return true;
    }).sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return (b.created || 0) - (a.created || 0);
    });
  }
  function row(e) {
    var isEdit = e.id === editingId;
    var actions;
    if (e.id === pendingId) {
      actions = h('div', { class: 'actions' },
        h('span', { class: 'confirm-text' }, 'Delete this entry?'),
        h('button', { type: 'button', class: 'btn btn-danger btn-sm', 'data-action': 'confirm-delete' }, 'Delete'),
        h('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'data-action': 'cancel-delete' }, 'Keep'));
    } else {
      actions = h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'data-action': 'edit', 'aria-label': 'Edit ' + e.title }, 'Edit'),
        h('button', { type: 'button', class: 'btn btn-ghost btn-sm btn-del', 'data-action': 'delete', 'aria-label': 'Delete ' + e.title }, 'Delete'));
    }
    var ico = h('span', { class: 'ico', 'aria-hidden': 'true' });
    ico.innerHTML = ICONS[e.type === 'income' ? 'plus' : 'minus'];
    return h('li', { class: 'entry ' + e.type + (isEdit ? ' is-editing' : ''), 'data-id': e.id },
      ico,
      h('div', { class: 'main' },
        h('p', { class: 'title' }, e.title),
        h('p', { class: 'meta' }, e.category + ' \u00b7 ' + fmtDate(e.date))),
      h('span', { class: 'amt' }, h('span', { class: 'sr-only' }, e.type === 'income' ? 'Income ' : 'Expense '), signed(e)),
      actions);
  }
  function clearFilters() {
    els.search.value = '';
    els.fcat.value = 'all';
    els.ftype.value = 'all';
    renderList();
  }
  function renderList() {
    var list = filtered();
    els.count.textContent = list.length === entries.length
      ? entries.length + (entries.length === 1 ? ' entry' : ' entries')
      : list.length + ' of ' + entries.length;
    els.list.textContent = '';
    els.empty.textContent = '';
    els.empty.hidden = list.length > 0;
    if (!list.length) {
      if (!entries.length) {
        els.empty.appendChild(h('p', null, h('strong', null, 'No entries yet.')));
        els.empty.appendChild(h('p', null, 'Add your first income or expense using the form.'));
      } else {
        els.empty.appendChild(h('p', null, h('strong', null, 'No entries match these filters.')));
        var b = h('button', { type: 'button', class: 'btn btn-ghost btn-sm' }, 'Clear filters');
        b.addEventListener('click', clearFilters);
        els.empty.appendChild(b);
      }
      return;
    }
    list.forEach(function (e) { els.list.appendChild(row(e)); });
  }
  function renderChart() {
    var map = {}, total = 0;
    entries.forEach(function (e) {
      if (e.type !== 'expense') return;
      var c = Math.round(e.amount * 100);
      map[e.category] = (map[e.category] || 0) + c;
      total += c;
    });
    var rows = Object.keys(map).map(function (k) { return { name: k, cents: map[k] }; })
      .sort(function (a, b) { return b.cents - a.cents; });
    els.chart.textContent = '';
    els.chartTotal.textContent = rows.length ? money(total) : '';
    if (!rows.length) {
      els.chart.appendChild(h('p', { class: 'muted-note' }, 'Add an expense to see where your money goes.'));
      return;
    }
    var max = rows[0].cents;
    var ul = h('ul', { class: 'bars' });
    rows.forEach(function (r) {
      var pct = Math.round(r.cents / total * 100);
      var fill = h('span', { class: 'fill' });
      fill.style.width = Math.max(2, r.cents / max * 100) + '%';
      ul.appendChild(h('li', null,
        h('div', { class: 'bar-head' },
          h('span', { class: 'bar-name' }, r.name),
          h('span', { class: 'bar-val' }, money(r.cents) + ' \u00b7 ' + (pct === 0 ? '<1' : pct) + '%')),
        h('div', { class: 'track', 'aria-hidden': 'true' }, fill)));
    });
    els.chart.appendChild(ul);
  }
  function renderNote() { els.note.hidden = !entries.some(function (e) { return e.sample; }); }
  function renderAll() { renderSummary(); renderList(); renderChart(); renderNote(); }

  /* ---------- form ---------- */
  function currentType() { return els.typeIncome.checked ? 'income' : 'expense'; }
  function fillCategories(type, selected) {
    els.category.textContent = '';
    CATEGORIES[type].forEach(function (c) { els.category.appendChild(h('option', { value: c }, c)); });
    if (selected) {
      if (CATEGORIES[type].indexOf(selected) < 0) els.category.appendChild(h('option', { value: selected }, selected));
      els.category.value = selected;
    }
  }
  function clearErrors() {
    els.error.hidden = true;
    els.error.textContent = '';
    [els.title, els.amount, els.date].forEach(function (i) { i.removeAttribute('aria-invalid'); });
  }
  function setAddMode() {
    editingId = null;
    els.formTitle.textContent = 'Add entry';
    els.submit.textContent = 'Add entry';
    els.cancel.hidden = true;
    els.formPanel.classList.remove('is-editing');
  }
  function resetForm() {
    setAddMode();
    clearErrors();
    els.form.reset();
    els.typeExpense.checked = true;
    fillCategories('expense');
    els.date.value = today();
  }
  function startEdit(id) {
    var e = entries.filter(function (x) { return x.id === id; })[0];
    if (!e) return;
    pendingId = null;
    editingId = id;
    clearErrors();
    (e.type === 'income' ? els.typeIncome : els.typeExpense).checked = true;
    fillCategories(e.type, e.category);
    els.title.value = e.title;
    els.amount.value = e.amount.toFixed(2);
    els.date.value = e.date;
    els.formTitle.textContent = 'Edit entry';
    els.submit.textContent = 'Save changes';
    els.cancel.hidden = false;
    els.formPanel.classList.add('is-editing');
    renderList();
    els.formPanel.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    els.title.focus({ preventScroll: true });
  }
  function cancelEdit() { resetForm(); renderList(); }

  els.form.addEventListener('change', function (ev) {
    if (ev.target === els.typeExpense || ev.target === els.typeIncome) {
      fillCategories(currentType(), els.category.value);
    }
  });
  els.form.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && editingId) cancelEdit();
  });
  els.cancel.addEventListener('click', cancelEdit);
  els.form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    clearErrors();
    var title = els.title.value.trim();
    var amount = els.amount.valueAsNumber;
    var date = els.date.value;
    var bad = [], msgs = [];
    if (!title) { bad.push(els.title); msgs.push('Enter a title.'); }
    if (!isFinite(amount) || amount <= 0) { bad.push(els.amount); msgs.push('Enter an amount greater than zero.'); }
    else if (amount > 999999999) { bad.push(els.amount); msgs.push('Amount is too large.'); }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { bad.push(els.date); msgs.push('Pick a date.'); }
    if (bad.length) {
      bad.forEach(function (i) { i.setAttribute('aria-invalid', 'true'); });
      els.error.textContent = msgs.join(' ');
      els.error.hidden = false;
      bad[0].focus();
      return;
    }
    amount = Math.round(amount * 100) / 100;
    var type = currentType();
    var category = els.category.value;
    if (editingId) {
      entries.forEach(function (e) {
        if (e.id === editingId) {
          e.title = title; e.amount = amount; e.type = type; e.category = category; e.date = date;
          delete e.sample;
        }
      });
      persist();
      resetForm();
      renderAll();
      toast('Entry updated.');
    } else {
      entries.push({ id: uid(), type: type, title: title, amount: amount, category: category, date: date, created: Date.now() });
      persist();
      els.title.value = '';
      els.amount.value = '';
      renderAll();
      els.title.focus();
      toast('Entry added.');
    }
  });

  /* ---------- list actions ---------- */
  function focusIn(id, act) {
    for (var i = 0; i < els.list.children.length; i++) {
      var li = els.list.children[i];
      if (li.getAttribute('data-id') === id) {
        var b = li.querySelector('[data-action="' + act + '"]');
        if (b) b.focus();
        return;
      }
    }
  }
  function removeEntry(id) {
    entries = entries.filter(function (e) { return e.id !== id; });
    pendingId = null;
    if (editingId === id) resetForm();
    persist();
    renderAll();
    els.listTitle.focus();
    toast('Entry deleted.');
  }
  els.list.addEventListener('click', function (ev) {
    var btn = ev.target.closest('[data-action]');
    if (!btn) return;
    var li = btn.closest('li');
    var id = li && li.getAttribute('data-id');
    if (!id) return;
    var act = btn.getAttribute('data-action');
    if (act === 'edit') startEdit(id);
    else if (act === 'delete') { pendingId = id; renderList(); focusIn(id, 'confirm-delete'); }
    else if (act === 'cancel-delete') { pendingId = null; renderList(); focusIn(id, 'delete'); }
    else if (act === 'confirm-delete') removeEntry(id);
  });

  els.search.addEventListener('input', renderList);
  els.fcat.addEventListener('change', renderList);
  els.ftype.addEventListener('change', renderList);

  els.removeSamples.addEventListener('click', function () {
    entries = entries.filter(function (e) { return !e.sample; });
    if (editingId && !entries.some(function (e) { return e.id === editingId; })) resetForm();
    pendingId = null;
    persist();
    renderAll();
    toast('Sample entries removed.');
  });

  /* ---------- currency ---------- */
  CURRENCIES.forEach(function (c) { els.currency.appendChild(h('option', { value: c }, c)); });
  els.currency.value = cur;
  function syncCurrencyLabel() { els.amountCur.textContent = '(' + cur + ')'; }
  els.currency.addEventListener('change', function () {
    cur = els.currency.value;
    write(KEY_CUR, cur);
    makeFmt();
    syncCurrencyLabel();
    renderAll();
  });

  /* ---------- theme ---------- */
  var mq = window.matchMedia('(prefers-color-scheme: dark)');
  function effectiveTheme() {
    var t = read(KEY_THEME);
    if (t === 'dark' || t === 'light') return t;
    return mq.matches ? 'dark' : 'light';
  }
  function syncTheme() {
    var dark = effectiveTheme() === 'dark';
    els.theme.setAttribute('aria-pressed', dark ? 'true' : 'false');
    els.moon.hidden = dark;
    els.sun.hidden = !dark;
  }
  els.theme.addEventListener('click', function () {
    var next = effectiveTheme() === 'dark' ? 'light' : 'dark';
    write(KEY_THEME, next);
    document.documentElement.setAttribute('data-theme', next);
    syncTheme();
  });
  if (mq.addEventListener) mq.addEventListener('change', syncTheme);

  /* ---------- filter options ---------- */
  function buildFilter() {
    els.fcat.appendChild(h('option', { value: 'all' }, 'All categories'));
    var g1 = h('optgroup', { label: 'Expenses' });
    CATEGORIES.expense.forEach(function (c) { g1.appendChild(h('option', { value: c }, c)); });
    var g2 = h('optgroup', { label: 'Income' });
    CATEGORIES.income.forEach(function (c) { g2.appendChild(h('option', { value: c }, c)); });
    els.fcat.appendChild(g1);
    els.fcat.appendChild(g2);
  }

  /* ---------- init ---------- */
  makeFmt();
  syncCurrencyLabel();
  buildFilter();
  fillCategories('expense');
  els.date.value = today();
  syncTheme();
  renderAll();
})();
