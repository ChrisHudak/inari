// Sorting transactions into Group / Category / Type.
// Order: the household's own Rules tab (longest match wins), then the
// built-in rules below, then a plain guess with no category, which shows up
// as "needs sorting" for Claude.

// Patterns that hold for nearly every household. Kept generic on purpose:
// nothing here names a person or a specific household's lender.
var BUILTIN_PATTERNS = [
  // Card payments and moves between the household's own accounts.
  { re: /payment\s*-?\s*thank|autopay payment|automatic payment|online payment|credit card payment|crd autopay|card ?services|epayment|ach pmt|e-payment/i, type: 'Transfer' },
  { re: /online transfer|recurring transfer|internet transfer|mobile transfer|transfer (to|from)|overdraft protection|balance transfer(?! fee)|savings transfer/i, type: 'Transfer' },
  { re: /vanguard|fidelity|schwab|betterment|wealthfront|robinhood|etrade|e\*trade|acorns/i, type: 'Transfer' },
  // Interest and fees on debt.
  { re: /interest charge|finance charge|purchase interest|cash advance interest/i, type: 'Expense', group: 'Debt costs', category: 'Interest' },
  { re: /annual fee|membership fee|late fee|overdraft fee|nsf fee|foreign transaction fee|international transaction fee|balance transfer fee|returned payment fee/i, type: 'Expense', group: 'Debt costs', category: 'Fees' },
  // Income.
  { re: /payroll|direct dep|dir dep|salary|adp |gusto|paychex/i, type: 'Income', group: 'Income', category: 'Paychecks', incomeOnly: true },
  { re: /interest (paid|earned|payment)|int paid|dividend/i, type: 'Income', group: 'Income', category: 'Interest and dividends', incomeOnly: true },
];

// Common merchants. A shared starting point that improves for everyone with
// each update; households override any of these in their Rules tab.
var BUILTIN_MERCHANTS = [
  ['COSTCO', 'Food', 'Groceries'], ['SAFEWAY', 'Food', 'Groceries'], ['KROGER', 'Food', 'Groceries'],
  ['TRADER JOE', 'Food', 'Groceries'], ['WHOLE FOODS', 'Food', 'Groceries'], ['WHOLEFDS', 'Food', 'Groceries'],
  ['SMITHS FOOD', 'Food', 'Groceries'], ['KING SOOPERS', 'Food', 'Groceries'], ['ALBERTSONS', 'Food', 'Groceries'],
  ['PUBLIX', 'Food', 'Groceries'], ['HEB ', 'Food', 'Groceries'], ['ALDI', 'Food', 'Groceries'], ['SPROUTS', 'Food', 'Groceries'],
  ['STARBUCKS', 'Food', 'Coffee'], ['DUTCH BROS', 'Food', 'Coffee'], ['PEETS', 'Food', 'Coffee'],
  ['DOORDASH', 'Food', 'Dining out'], ['UBER EATS', 'Food', 'Dining out'], ['GRUBHUB', 'Food', 'Dining out'],
  ['CHIPOTLE', 'Food', 'Dining out'], ['MCDONALD', 'Food', 'Dining out'], ['CHICK-FIL-A', 'Food', 'Dining out'],
  ['SHELL', 'Transportation', 'Gas'], ['CHEVRON', 'Transportation', 'Gas'], ['EXXON', 'Transportation', 'Gas'],
  ['MAVERIK', 'Transportation', 'Gas'], ['CONOCO', 'Transportation', 'Gas'], ['SINCLAIR', 'Transportation', 'Gas'],
  ['NETFLIX', 'Personal and shopping', 'Subscriptions'], ['SPOTIFY', 'Personal and shopping', 'Subscriptions'],
  ['HULU', 'Personal and shopping', 'Subscriptions'], ['DISNEY PLUS', 'Personal and shopping', 'Subscriptions'],
  ['APPLE.COM/BILL', 'Personal and shopping', 'Subscriptions'], ['YOUTUBE', 'Personal and shopping', 'Subscriptions'],
  ['AMAZON', 'Personal and shopping', 'Household goods'], ['AMZN', 'Personal and shopping', 'Household goods'],
  ['TARGET', 'Personal and shopping', 'Household goods'], ['WALMART', 'Personal and shopping', 'Household goods'],
  ['HOME DEPOT', 'Housing', 'Repairs and maintenance'], ['LOWES', 'Housing', 'Repairs and maintenance'],
  ['COMCAST', 'Utilities and phone', 'Internet'], ['XFINITY', 'Utilities and phone', 'Internet'],
  ['VERIZON', 'Utilities and phone', 'Cell phones'], ['T-MOBILE', 'Utilities and phone', 'Cell phones'],
  ['AT&T', 'Utilities and phone', 'Cell phones'],
  ['CVS', 'Health', 'Pharmacy'], ['WALGREENS', 'Health', 'Pharmacy'],
];

// rules: rows from the Rules tab as objects {Match, Group, Category, Type}.
// txn: {merchant, description, amount}. Returns {group, category, type, matched}.
function categorizeTxn(txn, rules) {
  var hay = (String(txn.merchant || '') + ' | ' + String(txn.description || '')).toUpperCase();

  var best = null;
  (rules || []).forEach(function (r) {
    var m = String(r.Match || '').trim().toUpperCase();
    if (!m || hay.indexOf(m) === -1) return;
    if (!best || m.length > best.len) best = { len: m.length, rule: r };
  });
  if (best) {
    var r = best.rule;
    return {
      group: r.Group || '',
      category: r.Category || '',
      type: r.Type || (r.Group === 'Income' ? 'Income' : 'Expense'),
      matched: 'rule:' + r.Match,
    };
  }

  for (var i = 0; i < BUILTIN_PATTERNS.length; i++) {
    var p = BUILTIN_PATTERNS[i];
    if (p.incomeOnly && txn.amount <= 0) continue;
    if (p.re.test(hay)) return { group: p.group || '', category: p.category || '', type: p.type, matched: 'builtin:' + p.re.source.slice(0, 20) };
  }

  for (var j = 0; j < BUILTIN_MERCHANTS.length; j++) {
    var bm = BUILTIN_MERCHANTS[j];
    if (hay.indexOf(bm[0]) !== -1) return { group: bm[1], category: bm[2], type: 'Expense', matched: 'merchant:' + bm[0] };
  }

  // No match: money out is spending; money in is most likely a refund
  // unless it looks like a deposit. Category stays blank for Claude.
  var type = txn.amount < 0 ? 'Expense' : (/deposit|credit|zelle from|venmo cashout/i.test(hay) ? 'Income' : 'Expense');
  return { group: '', category: '', type: type, matched: '' };
}
