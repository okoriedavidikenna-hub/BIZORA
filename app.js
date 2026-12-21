let db = null, tab = 'Home', screen = 'welcome';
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

const views = {
  Home() {
    const s = db.sales.filter(x => x.day == db.today), e = db.expenses.filter(x => x.day == db.today);
    const profit = sum(s, x => x.total - x.cost) - sum(e.filter(x => x.cat != 'Stock purchase'), x => x.amount);
    return `<h2>Hello ${esc(db.biz.owner || '')} 👋</h2><small>${esc(db.biz.name)}: sales today</small><p class="big">${N(sum(s, x => x.total))}</p>` +
      rows([['Expenses today', sum(e, x => x.amount)], ['Estimated profit today', profit], ['Customer debts', sum(db.customers, c => c.owes)]], x => [x[0], '', N(x[1])]) +
      '<h2>Low stock</h2>' + rows(db.products.filter(p => p.qty <= p.low), p => [p.name, 'Restock soon', p.qty + ' left']) +
      '<h2>Account</h2><button id="out">Log out</button>';
  },
  Sales: () => (db.products.length ? form('sale', pick('p', 'Product', names(db.products)) + field('qty', 'Quantity', 'number') + pick('pay', 'Payment', [...pays, 'Credit']) + pick('c', 'Customer (for credit)', [['', 'None'], ...names(db.customers)]), 'Save sale') : '<p>Add a product under Stock first.</p>') +
    '<h2>Recent sales</h2>' + rows(db.sales.slice(-15).reverse(), x => [x.name + ' × ' + x.qty, x.pay + ', ' + x.day, N(x.total)]),
  Stock: () => form('product', field('name', 'Product name') + field('cost', 'Cost price (₦)', 'number') + field('price', 'Selling price (₦)', 'number') + field('qty', 'Quantity', 'number') + field('low', 'Low-stock level', 'number'), 'Add product') +
    (db.products.length ? form('restock', pick('p', 'Product', names(db.products)) + field('qty', 'Quantity added', 'number'), 'Add stock') : '') +
    '<h2>Products</h2>' + rows(db.products, p => [p.name, p.qty + ' in stock', N(p.price)]),
  Customers: () => form('customer', field('name', 'Name') + field('phone', 'Phone', 'tel', ''), 'Add customer') +
    (db.customers.length ? form('payment', pick('c', 'Customer', names(db.customers)) + field('amount', 'Amount paid (₦)', 'number') + pick('pay', 'Method', pays), 'Save payment') : '') +
    '<h2>Balances</h2>' + rows(db.customers, c => [c.name, c.phone, N(c.owes)]),
  Expenses: () => form('expense', field('amount', 'Amount (₦)', 'number') + pick('cat', 'Category', ['Rent', 'Electricity', 'Transport', 'Staff', 'Marketing', 'Internet', 'Stock purchase', 'Maintenance', 'Taxes/Levies', 'Other']) + field('note', 'Description', 'text', ''), 'Save expense') +
    '<h2>Recent expenses</h2>' + rows(db.expenses.slice(-15).reverse(), x => [x.cat, x.note || x.day, N(x.amount)])
};

function draw() {
  $('#nav').hidden = !(db && db.biz);
  if (!db) {
    const email = field('email', 'Email', 'email'), pw = field('password', 'Password', 'password');
    const link = (to, label) => `<button type="button" data-go="${to}">${label}</button>`;
    $('#view').innerHTML = screen == 'welcome'
      ? '<h1>Welcome to Bizora 👋</h1><p>Manage your money, sales, products, customers and business performance from one place.</p>' + link('login', 'Log in') + '<p></p>' + link('register', 'Create account')
      : screen == 'login'
      ? '<h1>Welcome back</h1>' + form('login', email + pw, 'Log in') + link('register', 'Create account instead')
      : '<h1>Create your Bizora account</h1>' + form('register', email + pw + field('confirm', 'Confirm password', 'password'), 'Create account') + link('login', 'I already have an account');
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
    $('#nav').innerHTML = Object.keys(views).map(k => `<button data-t="${k}" ${k == tab ? 'aria-current="page"' : ''}>${k}</button>`).join('');
  }
}

async function api(path, body) {
  const r = await fetch('/api/' + path, body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error);
  return j;
}

document.addEventListener('submit', async e => {
  e.preventDefault();
  const kind = e.target.dataset.f, data = Object.fromEntries(new FormData(e.target)), btn = e.target.querySelector('button');
  if (kind == 'register' && data.password != data.confirm) { $('#msg').textContent = 'The passwords do not match.'; return; }
  btn.disabled = true;
  try {
    if (kind == 'login' || kind == 'register') { await api(kind, data); db = await api('state'); }
    else db = await api('action', { ...data, kind });
    draw();
    $('#msg').textContent = 'Done.';
  } catch (err) { $('#msg').textContent = err.message; }
  btn.disabled = false;
  scrollTo(0, 0);
});

document.addEventListener('click', async e => {
  if (e.target.dataset.go) { screen = e.target.dataset.go; $('#msg').textContent = ''; draw(); }
  if (e.target.dataset.t) { tab = e.target.dataset.t; $('#msg').textContent = ''; draw(); }
  if (e.target.id == 'out') { await api('logout', {}); db = null; tab = 'Home'; screen = 'welcome'; draw(); }
});

api('state').then(j => db = j).catch(() => {}).finally(draw);
