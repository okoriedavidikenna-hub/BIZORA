let db = null, tab = 'Home', screen = 'welcome', period = 'Today';
const hash = new URLSearchParams(location.hash.slice(1));
const resetToken = hash.get('type') == 'recovery' ? hash.get('access_token') : null;
if (location.hash) history.replaceState(null, '', location.pathname);
if (resetToken) screen = 'reset';
const $ = s => document.querySelector(s);
const N = n => '₦' + Math.round(n).toLocaleString('en-NG');
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
const field = (n, l, t = 'text', x = 'required') => `<label>${l}<input name="${n}" type="${t}" ${t == 'number' ? 'min="0" step="any"' : ''} ${x}></label>`;
const pick = (n, l, o) => `<label>${l}<select name="${n}">${o.map(v => Array.isArray(v) ? `<option value="${v[0]}">${esc(v[1])}</option>` : `<option>${v}</option>`).join('')}</select></label>`;
const form = (id, h, b) => `<form data-f="${id}">${h}<button>${b}</button></form>`;
const rows = (a, f) => a.length ? a.map(x => { const [l, s, r] = f(x); return `<div class="row"><div>${esc(l)}<small>${esc(s)}</small></div><b>${r}</b></div>`; }).join('') : '<small>Nothing here yet.</small>';
const names = a => a.map((x, i) => [i, x.name]);
const pays = ['Cash', 'Bank transfer', 'POS/Card'];

const paths = {
  home: 'M3 11l9-8 9 8M5 10v10h14V10', cart: 'M3 4h2l2.5 11h10L20 7H6M9 20h.01M17 20h.01', box: 'M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9',
  users: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-4 3-6 7-6s7 2 7 6M16 4a4 4 0 010 7M18 15c2.500 1 4 3 4 6', menu: 'M4 6h16M4 12h16M4 18h16', plus: 'M12 5v14M5 12h14',
  wallet: 'M3 7h18v12H3zM3 7l13-3v3M16 13h2', card: 'M3 6h18v12H3zM3 10h18', chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  gear: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4'
};
const icon = n => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[n]}"/></svg>`;
const go = (to, label, cls = 'alt') => `<button type="button" class="${cls}" data-t="${to}">${label}</button>`;
const since = n => { const d = new Date(db.today); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };
const from = () => ({ Today: db.today, '7 days': since(6), 'This month': db.today.slice(0, 8) + '01', 'All time': '' })[period];
const totals = start => {
  const s = db.sales.filter(x => x.day >= start), e = db.expenses.filter(x => x.day >= start);
  const sold = sum(s, x => x.total), spent = sum(e, x => x.amount);
  return { s, e, sold, spent, profit: sum(s, x => x.total - x.cost) - sum(e.filter(x => x.cat != 'Stock purchase'), x => x.amount) };
};
const money = list => rows(list, x => [x[0], '', N(x[1])]);
const low = () => db.products.filter(p => p.qty <= p.low);
const owing = () => db.customers.filter(c => c.owes > 0);

const views = {
  Home() {
    const t = totals(db.today), debt = sum(db.customers, c => c.owes);
    const best = {}; totals(since(6)).s.forEach(x => best[x.name] = (best[x.name] || 0) + x.qty);
    const top = Object.entries(best).sort((a, b) => b[1] - a[1])[0];
    const notes = [];
    if (low().length) notes.push(['Low stock', low().map(p => p.name).join(', ')]);
    if (debt) notes.push(['Outstanding debts', `${owing().length} customer(s) owe ${N(debt)}`]);
    if (top) notes.push(['Best seller this week', `${top[0]}, ${top[1]} sold`]);
    return `<h1>Hello, ${esc(db.biz.owner || '')}</h1>` +
      `<div class="hero">Sales today<div class="big">${N(t.sold)}</div><div class="split"><span>Profit<b>${N(t.profit)}</b></span><span>Expenses<b>${N(t.spent)}</b></span></div></div>` +
      go('Sales', icon('plus') + 'Add sale', 'main') +
      '<div class="grid three">' + [['Expenses', 'wallet', 'Expense'], ['Inventory', 'box', 'Stock'], ['Customers', 'users', 'Customer'], ['Debts', 'card', 'Payment'], ['Reports', 'chart', 'Reports']].map(x => go(x[0], icon(x[1]) + x[2], 'tile')).join('') + '</div>' +
      money([['Customer debts', debt]]) +
      '<h2>Business alerts</h2>' + (notes.length ? rows(notes, n => [n[0], n[1], '']) : '<p>Record a sale to start seeing alerts and insights.</p>');
  },
  Sales: () => (db.products.length ? form('sale', pick('p', 'Product', names(db.products)) + field('qty', 'Quantity', 'number') + pick('pay', 'Payment', [...pays, 'Credit']) + pick('c', 'Customer (for credit)', [['', 'None'], ...names(db.customers)]), 'Save sale') : '<p>Add a product first.</p>' + go('Inventory', 'Add a product')) +
    '<h2>Recent sales</h2>' + rows(db.sales.slice(-15).reverse(), x => [x.name + ' × ' + x.qty, x.pay + ', ' + x.day, N(x.total)]),
  Inventory: () => money([['Stock value at cost', sum(db.products, p => p.cost * p.qty)]]) +
    '<h2>Add product</h2>' + form('product', field('name', 'Product name') + field('cost', 'Cost price (₦)', 'number') + field('price', 'Selling price (₦)', 'number') + field('qty', 'Quantity', 'number') + field('low', 'Low-stock level', 'number'), 'Add product') +
    (db.products.length ? '<h2>Add stock</h2>' + form('restock', pick('p', 'Product', names(db.products)) + field('qty', 'Quantity added', 'number'), 'Add stock') : '') +
    '<h2>Products</h2>' + rows(db.products, p => [p.name, p.qty + ' in stock', N(p.price)]),
  Customers: () => form('customer', field('name', 'Name') + field('phone', 'Phone', 'tel', ''), 'Add customer') +
    '<h2>Your customers</h2>' + rows(db.customers, c => [c.name, c.phone, c.owes ? 'Owes ' + N(c.owes) : '']),
  More: () => '<h1>More</h1><div class="grid">' + go('Expenses', icon('wallet') + 'Expenses') + go('Debts', icon('card') + 'Debts') + go('Payments', icon('wallet') + 'Payments') + go('Reports', icon('chart') + 'Reports') + go('Settings', icon('gear') + 'Settings') + '</div>',
  Expenses: () => '<h1>Expenses</h1>' + form('expense', field('amount', 'Amount (₦)', 'number') + pick('cat', 'Category', ['Rent', 'Electricity', 'Transport', 'Staff', 'Marketing', 'Internet', 'Stock purchase', 'Maintenance', 'Taxes/Levies', 'Other']) + field('note', 'Description', 'text', ''), 'Save expense') +
    '<h2>Recent expenses</h2>' + rows(db.expenses.slice(-15).reverse(), x => [x.cat, x.note || x.day, N(x.amount)]),
  Debts: () => '<h1>Debts</h1>' + money([['Total outstanding', sum(db.customers, c => c.owes)]]) +
    (owing().length ? form('payment', pick('c', 'Customer', db.customers.map((c, i) => [i, `${c.name}: ${N(c.owes)}`]).filter(o => db.customers[o[0]].owes > 0)) + field('amount', 'Amount paid (₦)', 'number') + pick('pay', 'Method', pays), 'Save payment') : '<p>Nobody owes you right now.</p>') +
    rows(owing(), c => [c.name, c.phone, N(c.owes)]),
  Payments() {
    const got = m => sum(db.sales.filter(x => x.pay == m), x => x.total) + sum(db.payments.filter(x => x.pay == m), x => x.amount);
    return '<h1>Money received</h1>' + money(pays.map(m => [m, got(m)])) + '<h2>Debt repayments</h2>' + rows(db.payments.slice(-15).reverse(), x => [x.name, x.pay + ', ' + x.day, N(x.amount)]);
  },
  Reports() {
    const t = totals(from());
    return '<h1>Reports</h1><div class="grid">' + ['Today', '7 days', 'This month', 'All time'].map(p => `<button type="button" class="${p == period ? '' : 'alt'}" data-period="${p}">${p}</button>`).join('') + '</div>' +
      money([['Sales', t.sold], ['Expenses', t.spent], ['Estimated profit', t.profit]]) + rows([['Number of sales', t.s.length]], x => [x[0], '', x[1]]);
  },
  Settings: () => '<h1>Settings</h1>' + rows([['Business', db.biz.name], ['Category', db.biz.cat], ['Owner', db.biz.owner], ['Phone', db.biz.phone], ['Location', [db.biz.city, db.biz.state].filter(Boolean).join(', ')], ['Plan', 'Free']], x => [x[0], x[1] || 'Not set', '']) +
    '<p></p><button type="button" id="out">Log out</button>'
};
const icons = { Home: 'home', Sales: 'cart', Inventory: 'box', Customers: 'users', More: 'menu' };

function draw() {
  $('#nav').hidden = !(db && db.biz);
  $('.brand').innerHTML = db && db.biz ? `<img src="icon.png" alt=""><span>${esc(db.biz.name)}</span><button type="button" class="gear" data-t="Settings" aria-label="Settings">${icon('gear')}</button>` : '<img src="icon.png" alt="">Bizora';
  document.body.classList.toggle('auth', !db);
  if (!db) {
    const email = field('email', 'Email', 'email'), pw = field('password', 'Password', 'password'), confirm = field('confirm', 'Confirm password', 'password');
    const link = (to, label, cls = 'link') => `<button type="button" class="${cls}" data-go="${to}">${label}</button>`;
    const join = `<p class="center">New to Bizora? ${link('register', 'Create account')}</p>`;
    $('#view').innerHTML = {
      welcome: () => '<h1>Welcome to Bizora</h1><p>Manage your money, sales, products, customers and business performance from one place.</p>' + link('login', 'Log in', '') + join,
      login: () => '<h1>Welcome back</h1>' + form('login', email + pw, 'Log in') + `<p class="center">${link('forgot', 'Forgot password?')}</p>` + join,
      register: () => '<h1>Create your Bizora account</h1>' + form('register', email + pw + confirm, 'Create account') + `<p class="center">Already have an account? ${link('login', 'Log in')}</p>`,
      forgot: () => '<h1>Reset your password</h1><p>Enter your email and we will send you a reset link.</p>' + form('forgot', email, 'Send reset link') + `<p class="center">${link('login', 'Back to log in')}</p>`,
      reset: () => '<h1>Choose a new password</h1>' + form('reset', pw + confirm, 'Save new password')
    }[screen]();
  } else if (!db.biz) {
    $('#view').innerHTML = "<h1>Let's set up your business</h1>" + form('biz',
      field('owner', 'Your full name') + field('phone', 'Phone number', 'tel') + field('name', 'Business name') +
      pick('cat', 'Category', ['Retail', 'Fashion', 'Food / Restaurant', 'Technology', 'Beauty', 'Construction', 'Transportation', 'Health', 'Wholesale', 'E-commerce', 'Services', 'Other']) +
      field('state', 'State') + field('city', 'City') +
      pick('role', 'Your role', ['Owner', 'Manager', 'Employee', 'Accountant', 'Other']) +
      pick('size', 'Business size', ['Just me', '2–5 employees', '6–20 employees', '21–50 employees', '50+ employees']) +
      pick('challenge', 'Biggest challenge', ['Keeping business records', 'Tracking expenses', 'Managing inventory', 'Knowing actual profit', 'Tracking customer debts', 'Managing customers', 'Understanding performance', 'Managing daily operations', 'Other']), 'Open my dashboard');
  } else {
    $('#view').innerHTML = views[tab]();
    $('#nav').innerHTML = Object.keys(icons).map(k => `<button data-t="${k}" ${k == tab || (k == 'More' && !icons[tab]) ? 'aria-current="page"' : ''}>${icon(icons[k])}${k}</button>`).join('');
  }
}

async function api(path, body) {
  let r;
  try { r = await fetch('/api/' + path, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
  catch { throw new Error('No connection. Check your internet and try again.'); }
  const j = await r.json().catch(() => ({ error: 'The server had a problem (' + r.status + '). Check the Render logs.' }));
  if (!r.ok) throw new Error(j.error);
  return j;
}

document.addEventListener('submit', async e => {
  e.preventDefault();
  const kind = e.target.dataset.f, data = Object.fromEntries(new FormData(e.target)), btn = e.target.querySelector('button');
  if ('confirm' in data && data.password != data.confirm) { $('#msg').textContent = 'The passwords do not match.'; return; }
  btn.disabled = true;
  const label = btn.textContent;
  btn.textContent = 'Please wait…';
  $('#msg').textContent = 'Working. The first request can take about a minute.';
  try {
    if (kind == 'login') { await api(kind, data); db = await api('state'); }
    else if (['register', 'forgot', 'reset'].includes(kind)) {
      const j = await api(kind, kind == 'reset' ? { ...data, token: resetToken } : data);
      screen = 'login'; draw(); $('#msg').textContent = j.message; scrollTo(0, 0);
      return;
    }
    else db = await api('action', { ...data, kind });
    draw();
    $('#msg').textContent = 'Saved.';
    setTimeout(() => $('#msg').textContent = '', 2500);
  } catch (err) { $('#msg').textContent = err.message; }
  btn.disabled = false;
  btn.textContent = label;
  scrollTo(0, 0);
});

document.addEventListener('click', async e => {
  if (e.target.dataset.go) { screen = e.target.dataset.go; $('#msg').textContent = ''; draw(); }
  if (e.target.dataset.period) { period = e.target.dataset.period; draw(); }
  const t = e.target.closest('[data-t]');
  if (t) { tab = t.dataset.t; $('#msg').textContent = ''; draw(); scrollTo(0, 0); }
  if (e.target.id == 'out') { await api('logout', {}); db = null; tab = 'Home'; screen = 'welcome'; draw(); }
});

$('#view').innerHTML = '<p>Loading…</p>';
(resetToken ? Promise.reject() : api('state')).then(j => db = j).catch(() => {}).finally(draw);
