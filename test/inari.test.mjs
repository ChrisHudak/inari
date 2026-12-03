import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './harness.mjs';

const plain = (x) => JSON.parse(JSON.stringify(x));
const epoch = (ymd) => Math.floor(Date.parse(ymd + 'T18:00:00Z') / 1000);

test('cleanMerchant strips bank noise', () => {
  const I = load();
  assert.equal(I.cleanMerchant('PURCHASE AUTHORIZED ON 10/09 SQ *BLUE BOTTLE 8473629 OAKLAND CA'), 'BLUE BOTTLE OAKLAND CA');
  assert.equal(I.cleanMerchant('TST* PIZZERIA LOCALE #123'), 'PIZZERIA LOCALE');
  assert.equal(I.cleanMerchant(''), '');
  assert.equal(I.cleanMerchant('RECURRING PAYMENT THISTLE CO'), 'THISTLE CO');
  assert.equal(I.cleanMerchant('SEQ AMWINS GROUP'), 'AMWINS GROUP');
});

test('categorizeTxn: household rule beats built-ins, longest match wins', () => {
  const I = load();
  const rules = [
    { Match: 'COSTCO', Group: 'Food', Category: 'Groceries', Type: '' },
    { Match: 'COSTCO GAS', Group: 'Transportation', Category: 'Gas', Type: '' },
  ];
  assert.deepEqual(plain(I.categorizeTxn({ merchant: 'COSTCO GAS #12', description: 'COSTCO GAS', amount: -40 }, rules)).category, 'Gas');
  assert.equal(I.categorizeTxn({ merchant: 'COSTCO WHSE', description: '', amount: -200 }, rules).category, 'Groceries');
});

test('categorizeTxn: built-in patterns', () => {
  const I = load();
  assert.equal(I.categorizeTxn({ merchant: 'PAYMENT - THANK YOU', description: '', amount: 500 }, []).type, 'Transfer');
  assert.equal(I.categorizeTxn({ merchant: 'ACME PAYROLL', description: 'ACME PAYROLL', amount: 3000 }, []).category, 'Paychecks');
  // payroll pattern only applies to money coming in
  assert.notEqual(I.categorizeTxn({ merchant: 'PAYROLL SERVICE FEE', description: '', amount: -30 }, []).type, 'Income');
  assert.equal(I.categorizeTxn({ merchant: 'INTEREST CHARGE ON PURCHASES', description: '', amount: -45 }, []).category, 'Interest');
  assert.equal(I.categorizeTxn({ merchant: 'STARBUCKS STORE', description: '', amount: -6 }, []).category, 'Coffee');
  const unknown = I.categorizeTxn({ merchant: 'SOME LOCAL SHOP', description: '', amount: -20 }, []);
  assert.equal(unknown.type, 'Expense');
  assert.equal(unknown.category, '');
});

test('SimpleFIN: claim and access URL parsing', () => {
  const access = 'https://user1:p%40ss@bridge.simplefin.org/simplefin';
  const claimUrl = 'https://bridge.simplefin.org/simplefin/claim/abc';
  const calls = [];
  const I = load({
    INARI_HTTP_OVERRIDE: (url, opts) => {
      calls.push([url, opts.method]);
      return url === claimUrl ? { status: 200, text: access + '\n' } : { status: 404, text: '' };
    },
  });
  assert.equal(I.claimSetupToken(Buffer.from(claimUrl).toString('base64')), access);
  assert.deepEqual(calls, [[claimUrl, 'post']]);
  const s = plain(I.splitAccessUrl(access));
  assert.equal(s.base, 'https://bridge.simplefin.org/simplefin');
  assert.equal(Buffer.from(s.headers.Authorization.slice(6), 'base64').toString(), 'user1:p@ss');
  assert.throws(() => I.claimSetupToken(Buffer.from('http://evil').toString('base64')), /setup token/);
  assert.throws(() => I.splitAccessUrl('https://no-creds.example.com'));
});

test('SimpleFIN: windows stay within 45 days and 89 days back', () => {
  const I = load();
  const w = plain(I.sfinWindows('2026-01-01', '2026-12-03'));
  assert.equal(w[0][0], '2026-09-05'); // clamped to 89 days back
  assert.equal(w.length, 2);
  w.forEach(([s, e]) => assert.ok(I.daysBetween(s, e) <= 45));
  assert.equal(I.sfinWindows('2026-11-19', '2026-12-03').length, 1);
});

test('SimpleFIN: fetch merges accounts across windows', () => {
  let n = 0;
  const I = load({
    INARI_SFIN_URL_OVERRIDE: 'https://u:p@bridge.example/simplefin',
    INARI_HTTP_OVERRIDE: (url) => {
      n++;
      const t = n === 1 ? [{ id: 't1', amount: '-5' }] : [{ id: 't1', amount: '-5' }, { id: 't2', amount: '-7' }];
      return { status: 200, text: JSON.stringify({ errors: n === 2 ? ['Chase: login needed'] : [], accounts: [{ id: 'A', name: 'Chk', balance: '10', 'balance-date': n, transactions: t }] }) };
    },
  });
  const r = plain(I.sfinFetchAccounts({ startYmd: '2026-09-05', todayYmd: '2026-12-03' }));
  assert.equal(n, 2);
  assert.equal(r.accounts.length, 1);
  assert.deepEqual(r.accounts[0].transactions.map((t) => t.id), ['t1', 't2']);
  assert.deepEqual(r.errors, ['Chase: login needed']);
});

function feedFixture() {
  return {
    errors: [],
    accounts: [
      { id: 'CHK', name: 'Everyday Checking', org: { name: 'Bank A' }, balance: '2500.10', 'balance-date': epoch('2026-12-03'),
        transactions: [
          { id: 'x1', posted: epoch('2026-12-01'), amount: '-54.20', description: 'SAFEWAY #1234' },
          { id: 'x2', posted: epoch('2026-12-02'), amount: '-900.00', description: 'BIG FURNITURE CO' },
          { id: 'x3', posted: epoch('2026-12-02'), amount: '-10.00', description: 'PENDING THING', pending: true },
          { id: 'old', posted: epoch('2026-11-20'), amount: '-1.00', description: 'ALREADY HAVE' },
        ] },
      { id: 'CARD', name: 'Sapphire Visa', org: { name: 'Bank B' }, balance: '-1234.56', 'balance-date': epoch('2026-12-03'),
        transactions: [{ id: 'c1', posted: epoch('2026-12-02'), amount: '-20', description: 'NETFLIX.COM' }] },
      { id: 'AUTO', name: 'Auto Loan', org: { name: 'CU' }, balance: '-15000', 'balance-date': epoch('2026-12-03'),
        transactions: [{ id: 'l1', posted: epoch('2026-12-02'), amount: '400', description: 'PAYMENT' }] },
      { id: 'NEW', name: 'Kids Savings', org: { name: 'Bank A' }, balance: '300', 'balance-date': epoch('2026-12-03'), transactions: [] },
    ],
  };
}

test('planSync imports, dedupes, normalizes balances and finds new accounts', () => {
  const I = load();
  const accounts = [
    { _row: 2, Account: 'Joint checking', Owner: 'Both', Kind: 'Checking', Sync: 'Transactions', 'SimpleFIN ID': 'CHK' },
    { _row: 3, Account: 'Sapphire (Sam)', Owner: 'Sam', Kind: 'Credit card', Sync: 'Transactions', 'SimpleFIN ID': 'CARD' },
    { _row: 4, Account: 'Truck loan', Owner: 'Sam', Kind: 'Loan', Sync: 'Balance only', 'SimpleFIN ID': 'AUTO' },
  ];
  const p = plain(I.planSync({ feed: feedFixture(), accounts, existingIds: { 'CHK:old': true }, rules: [], today: '2026-12-03', tz: 'America/Denver', largeChargeThreshold: 500 }));
  assert.deepEqual(p.ledgerRows.map((r) => r['Source ID']), ['CHK:x1', 'CHK:x2', 'CARD:c1']);
  const safeway = p.ledgerRows[0];
  assert.equal(safeway.Category, 'Groceries');
  assert.equal(safeway.Month, '2026-12');
  assert.equal(safeway.Person, 'Both');
  assert.equal(p.needsSorting, 1); // BIG FURNITURE CO
  assert.equal(p.largeCharges.length, 1);
  assert.deepEqual(p.accountUpdates.map((u) => u.Balance), [2500.1, 1234.56, 15000]);
  assert.equal(p.newAccounts.length, 1);
  assert.equal(p.newAccounts[0].Sync, 'Pending review');
  assert.equal(p.newAccounts[0].Kind, 'Savings');
  assert.ok(!p.ledgerRows.some((r) => r.Account === 'Truck loan'), 'balance-only loans import no transactions');
});

test('syncStartDate: backfill for never-synced accounts, refresh otherwise', () => {
  const I = load();
  const acc = [{ Sync: 'Transactions', 'SimpleFIN ID': 'A' }, { Sync: 'Balance only', 'SimpleFIN ID': 'B' }];
  assert.equal(I.syncStartDate(acc, {}, '2026-12-03', 89), '2026-09-05');
  assert.equal(I.syncStartDate(acc, { A: '2026-12-02' }, '2026-12-03', 89), '2026-11-18');
});

test('planSnapshot records last month once', () => {
  const I = load();
  const accounts = [
    { Account: 'Checking', Kind: 'Checking', Sync: 'Transactions', Balance: 1000, 'SimpleFIN ID': 'A' },
    { Account: 'House', Kind: 'Home', Sync: 'Manual', Balance: 400000 },
    { Account: 'Card', Kind: 'Credit card', Sync: 'Transactions', Balance: 300, 'SimpleFIN ID': 'C' },
    { Account: 'Mystery', Kind: 'Checking', Sync: 'Pending review', Balance: 5 },
  ];
  const rows = plain(I.planSnapshot(accounts, [], '2026-12-01'));
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((r) => [r.Month, r['As of'], r.Side, r.Source]), [
    ['2026-11', '2026-11-30', 'Asset', 'Bank feed'], ['2026-11', '2026-11-30', 'Asset', 'Manual'], ['2026-11', '2026-11-30', 'Debt', 'Bank feed'],
  ]);
  // Accounts already logged for the month are left alone; one that arrives
  // later still gets its row.
  assert.equal(I.planSnapshot(accounts, rows, '2026-12-15').length, 0);
  assert.deepEqual(plain(I.planSnapshot(accounts, rows.filter((r) => r.Account !== 'House'), '2026-12-15')).map((r) => r.Account), ['House']);
});

test('planSnapshot estimates month-end for accounts matched after the month closed', () => {
  const I = load();
  const accounts = [
    { Account: 'Checking', Kind: 'Checking', Sync: 'Transactions', Balance: 1000, 'Balance date': '2026-12-03', 'SimpleFIN ID': 'A' },
    { Account: 'Card', Kind: 'Credit card', Sync: 'Transactions', Balance: 300, 'Balance date': '2026-12-03', 'SimpleFIN ID': 'C' },
    { Account: 'Loan', Kind: 'Loan', Sync: 'Balance only', Balance: 9000, 'Balance date': '2026-12-03', 'SimpleFIN ID': 'L' },
  ];
  const ledger = [
    { Account: 'Checking', Date: '2026-12-01', Amount: 2000 },
    { Account: 'Checking', Date: '2026-12-02', Amount: -500 },
    { Account: 'Checking', Date: '2026-11-29', Amount: -77 },
    { Account: 'Card', Date: '2026-12-02', Amount: -100 },
  ];
  const rows = plain(I.planSnapshot(accounts, [{ Month: '2026-11', Account: 'House' }], '2026-12-03', ledger));
  const by = Object.fromEntries(rows.map((r) => [r.Account, r]));
  assert.equal(by.Checking.Balance, -500, '1000 now, minus the +1500 net that posted in December');
  assert.equal(by.Card.Balance, 200, 'owed 300 now, 100 of it charged in December');
  assert.equal(by.Card.Source, 'Estimated from bank feed');
  assert.equal(by.Loan.Balance, 9000);
  assert.match(by.Loan.Source, /as of 2026-12-03/);
});

test('P&L layout has income, group totals and the bottom lines', () => {
  const I = load();
  const cats = I.DEFAULT_CATEGORIES.map((c) => ({ Group: c[0], Category: c[1], 'Monthly plan': '' }));
  const rows = plain(I.pnlLayout(cats));
  assert.equal(rows.filter((r) => r.kind === 'group-total').length, 11);
  const kinds = rows.map((r) => r.kind);
  assert.equal(kinds.indexOf('income-uncategorized'), kinds.indexOf('total-income') - 1, 'unsorted income still counts in total income');
  assert.deepEqual(rows.slice(-4).map((r) => r.kind), ['uncategorized', 'total-spending', 'net', 'rate']);
});

function ledgerFixture() {
  const rows = [];
  const add = (date, amount, group, category, type, merchant = 'X', id) =>
    rows.push({ Date: date, Month: date.slice(0, 7), Amount: amount, Group: group, Category: category, Type: type, Merchant: merchant, Account: 'Joint checking', 'Source ID': id || date + merchant + amount });
  for (const m of ['2026-08', '2026-09', '2026-10']) {
    add(m + '-01', 5000, 'Income', 'Paychecks', 'Income');
    add(m + '-05', -600, 'Food', 'Groceries', 'Expense');
    add(m + '-10', -200, 'Fun and travel', 'Trips', 'Expense');
  }
  add('2026-11-01', 5000, 'Income', 'Paychecks', 'Income');
  add('2026-11-05', -900, 'Food', 'Groceries', 'Expense');
  add('2026-11-10', -1200, 'Fun and travel', 'Trips', 'Expense');
  add('2026-11-12', -45, 'Debt costs', 'Interest', 'Expense');
  add('2026-11-15', -1500, '', '', 'Transfer');
  add('2026-11-20', -80, 'Giving', 'Charitable', 'Expense');
  add('2026-12-01', -100, 'Food', 'Groceries', 'Expense');
  add('2026-12-02', -40, '', '', 'Expense', 'MYSTERY');
  return rows;
}

test('computeMonthly: totals, changes vs 3-month average, net worth', () => {
  const I = load();
  const cats = [{ Group: 'Food', Category: 'Groceries', 'Monthly plan': 700 }];
  const balances = [
    { Month: '2026-10', Side: 'Asset', Balance: 10000 }, { Month: '2026-10', Side: 'Debt', Balance: 4000 },
    { Month: '2026-11', Side: 'Asset', Balance: 11000 }, { Month: '2026-11', Side: 'Debt', Balance: 3500 },
  ];
  const m = plain(I.computeMonthly({ ledger: ledgerFixture(), categories: cats, balances, goals: [], month: '2026-11' }));
  assert.equal(m.income, 5000);
  assert.equal(m.spending, 2225);
  assert.equal(m.net, 2775);
  assert.equal(m.changes[0], 'Fun and travel was $1,000 above your 3-month average ($1,200 vs $200).');
  assert.equal(m.netWorth, 7500);
  assert.equal(m.netWorthPrev, 6000);
  assert.equal(m.debtPrev - m.debtNow, 500);
  assert.equal(m.interestAndFees, 45);
  assert.equal(m.table.find((r) => r.group === 'Food').plan, 700);
  assert.ok(m.quarterlyReminder === false);
  assert.ok(I.renderMonthly(m).includes('Net worth'));
});

test('computeWeekly: headline, unsorted count, coming up and cash after', () => {
  const I = load();
  const accounts = [
    { Account: 'Joint checking', Kind: 'Checking', Sync: 'Transactions', Balance: 3000 },
    { Account: 'Card', Kind: 'Credit card', Sync: 'Transactions', Balance: 800, 'Due day': 10, 'Min payment': 35 },
    { Account: 'New one', Kind: 'Savings', Sync: 'Pending review', Balance: 1 },
  ];
  const bills = [{ Bill: 'Rent', Amount: 1800, Frequency: 'Monthly', 'Due day': 5, Account: 'Joint checking' }];
  const cats = [{ Group: 'Food', Category: 'Groceries', 'Monthly plan': 700 }];
  const w = plain(I.computeWeekly({ ledger: ledgerFixture(), categories: cats, accounts, bills, today: '2026-12-03', largeChargeThreshold: 500 }));
  assert.equal(w.weekSpend, 140);
  assert.match(w.headline, /^Spent \$140 this week/);
  assert.deepEqual(w.coming.map((c) => [c.due, c.what]), [['2026-12-05', 'Rent'], ['2026-12-10', 'Card payment']]);
  assert.equal(w.cashAfter, 3000 + 1 - 1835);
  assert.equal(w.needs.pending, 1);
  assert.ok(w.needs.unsorted >= 1);
  assert.ok(I.renderWeekly(w).includes('Coming up'));
  assert.ok(!I.renderWeekly(w).includes('Sorted for you'), 'no section without auto-sorted rules');
});

test('computeWeekly: lists merchants the scheduled sort decided this week', () => {
  const I = load();
  const ledger = ledgerFixture().concat([
    { Date: '2026-12-02', Month: '2026-12', Amount: -30, Merchant: 'CHEWY.COM', Group: 'Personal and shopping', Category: 'Pets', Type: 'Expense' },
    { Date: '2026-11-02', Month: '2026-11', Amount: -30, Merchant: 'Chewy.com', Group: 'Personal and shopping', Category: 'Pets', Type: 'Expense' },
  ]);
  const rules = [
    { Match: 'chewy', Category: 'Pets', 'Added by': 'Claude (auto)', Added: '2026-12-02' },
    { Match: 'old auto', Category: 'Pets', 'Added by': 'Claude (auto)', Added: '2026-11-01' },
    { Match: 'by hand', Category: 'Pets', 'Added by': 'Sam', Added: '2026-12-02' },
  ];
  const w = plain(I.computeWeekly({ ledger, rules, categories: [], accounts: [], bills: [], today: '2026-12-03', largeChargeThreshold: 0 }));
  assert.deepEqual(w.autoSorted, [{ match: 'chewy', category: 'Pets', rows: 2 }]);
  const html = I.renderWeekly(w);
  assert.ok(html.includes('Sorted for you this week'));
  assert.ok(html.includes('Inari, chewy should be Groceries'));
});

test('computeYear: tax list and totals', () => {
  const I = load();
  const cats = [{ Group: 'Giving', Category: 'Charitable', Tax: 'Yes' }, { Group: 'Health', Category: 'Medical', Tax: 'Yes' }];
  const y = plain(I.computeYear({ ledger: ledgerFixture(), categories: cats, balances: [], goals: [{ Goal: 'Trip', Status: 'Done' }], year: '2026' }));
  assert.deepEqual(y.tax.map((t) => [t.category, t.total, t.count]), [['Charitable', 80, 1], ['Medical', 0, 0]]);
  assert.equal(y.income, 20000);
  const html = I.renderYear(y);
  assert.ok(html.includes('not a licensed financial advisor'));
});

test('computeGoal: savings on track, debt behind, done, missing info', () => {
  const I = load();
  const accts = { HYSA: { Balance: 6000 }, Card: { Balance: 3000 } };
  const s = plain(I.computeGoal({ Goal: 'Emergency', Type: 'Emergency fund', 'Target amount': 12000, 'Target date': '2027-12-01', Account: 'HYSA', 'Start date': '2026-01-01', 'Starting amount': 0 }, accts, '2026-12-03'));
  assert.equal(s.progress, 0.5);
  assert.equal(s.status, 'On track');
  assert.equal(s.monthlyNeeded, 500);
  const d = plain(I.computeGoal({ Goal: 'Card', Type: 'Debt payoff', 'Target date': '2027-01-01', Account: 'Card', 'Start date': '2026-01-01', 'Starting amount': 6000 }, accts, '2026-12-03'));
  assert.equal(d.progress, 0.5);
  assert.match(d.status, /^Behind by/);
  assert.equal(I.computeGoal({ Goal: 'X', Type: 'Savings', 'Target amount': 100, Current: 150 }, {}, '2026-12-03').status, 'Done');
  assert.equal(I.computeGoal({ Goal: 'X', Type: 'Savings', 'Target amount': 100, Current: 10 }, {}, '2026-12-03').status, 'Set a target date');
});

test('computeGoal: one goal can track several accounts', () => {
  const I = load();
  const accts = {
    Visa: { Kind: 'Credit card', Sync: 'Transactions', Balance: 1000 },
    Amex: { Kind: 'Credit card', Sync: 'Transactions', Balance: 500 },
    Old: { Kind: 'Credit card', Sync: 'Ignore', Balance: 9999 },
    Truck: { Kind: 'Loan', Sync: 'Balance only', Balance: 14000 },
    HYSA: { Kind: 'Savings', Sync: 'Transactions', Balance: 3000 },
  };
  const g = (Account) => plain(I.computeGoal({ Goal: 'G', Type: 'Debt payoff', Account, 'Starting amount': 3000, 'Target date': '2027-12-01' }, accts, '2026-12-03'));
  assert.equal(g('All credit cards').current, 1500);
  assert.equal(g('all credit cards').progress, 0.5);
  assert.equal(g('All debts').current, 15500);
  assert.equal(g('All loans').current, 14000);
  assert.equal(g('Visa, Truck').current, 15000);
  assert.equal(g('Nope').status, 'Account not found');
  assert.equal(plain(I.computeGoal({ Goal: 'S', Type: 'Savings', Account: 'All savings', 'Target amount': 6000 }, accts, '2026-12-03')).progress, 0.5);
});

test('computeAlerts: low balance, promo, feed errors, stale, new recurring', () => {
  const I = load();
  const ledger = [
    { Date: '2026-10-05', Merchant: 'NEWSTREAM', Amount: -15.99, Type: 'Expense', 'Source ID': 'a' },
    { Date: '2026-11-04', Merchant: 'NEWSTREAM', Amount: -15.99, Type: 'Expense', 'Source ID': 'b' },
    { Date: '2026-06-01', Merchant: 'OLDGYM', Amount: -40, Type: 'Expense', 'Source ID': 'c' },
  ];
  const newRows = [
    { Date: '2026-12-03', Merchant: 'NEWSTREAM', Amount: -15.99, Type: 'Expense', 'Source ID': 'd', Account: 'Card' },
    { Date: '2026-12-03', Merchant: 'TV STORE', Amount: -1200, Type: 'Expense', 'Source ID': 'e', Account: 'Card' },
  ];
  const accounts = [
    { Account: 'Joint checking', Kind: 'Checking', Sync: 'Transactions', Balance: 900, 'Balance date': '2026-12-03' },
    { Account: 'WF card', Kind: 'Credit card', Sync: 'Transactions', Balance: 5000, 'Promo ends': '2027-01-15', 'Balance date': '2026-11-20' },
  ];
  const bills = [{ Bill: 'Rent', Amount: 1800, Frequency: 'Monthly', 'Due day': 5, Account: 'Joint checking' }];
  const a = plain(I.computeAlerts({ today: '2026-12-03', accounts, bills, ledger, newRows, feedErrors: ['Bank B: reauth'], lowBalanceThreshold: 500, largeChargeThreshold: 500 }));
  const keys = a.map((x) => x.key.split(':')[0]);
  for (const k of ['low', 'large', 'recurring', 'promo', 'due', 'feed', 'stale']) assert.ok(keys.includes(k), 'missing ' + k);
  assert.match(a.find((x) => x.key.startsWith('low')).text, /projected at -\$900/);
  assert.equal(a.filter((x) => x.key.startsWith('recurring')).length, 1);
});

test('upcomingPayments rolls yearly bills forward and clamps short months', () => {
  const I = load();
  const bills = [
    { Bill: 'Car registration', Amount: 300, Frequency: 'Yearly', 'Next due': '2025-12-10' },
    { Bill: 'Gym', Amount: 40, Frequency: 'Monthly', 'Due day': 31 },
  ];
  const p = plain(I.upcomingPayments(bills, [], '2027-02-20', 14));
  assert.deepEqual(p.map((x) => [x.what, x.due]), [['Gym', '2027-02-28']]);
  const q = plain(I.upcomingPayments(bills, [], '2026-12-01', 14));
  assert.deepEqual(q.map((x) => [x.what, x.due]), [['Car registration', '2026-12-10']]);
});

test('helpers', () => {
  const I = load();
  assert.equal(I.money(-1234.5), '-$1,235');
  assert.equal(I.money(1234.5, { cents: true }), '$1,234.50');
  assert.equal(I.addMonths('2026-12', 1), '2027-01');
  assert.equal(I.addMonths('2026-01', -1), '2025-12');
  assert.equal(I.lastDayOfMonth('2028-02'), '2028-02-29');
  assert.equal(I.toYmd('12/3/2026'), '2026-12-03');
  assert.ok(I.semverGreater('0.2.0', '0.1.9'));
  assert.ok(!I.semverGreater('0.1.0', '0.1.0'));
  assert.equal(I.escapeHtml('<b>&'), '&lt;b&gt;&amp;');
});
