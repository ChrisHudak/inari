// Inari code bundle, built from core/ by scripts/release.mjs. Do not edit.
// ---- Alerts.js ----
// Alerts: only when something needs attention, at most one email a day, and
// the same alert is not repeated within 7 days.

function computeAlerts(d) {
  var out = [];
  var today = d.today;
  var low = Number(d.lowBalanceThreshold) || 0;
  var big = Number(d.largeChargeThreshold) || 0;
  var soon = upcomingPayments(d.bills, [], today, 7);

  d.accounts.forEach(function (a) {
    if (CASH_KINDS.indexOf(a.Kind) === -1 || a.Sync === 'Ignore' || a.Balance === '' || !low) return;
    var due = d.bills.filter(function (b) { return b.Account === a.Account; }).map(function (b) { return b.Bill; });
    var dueAmt = soon.filter(function (p) { return due.indexOf(p.what) !== -1; }).reduce(function (s, p) { return s + p.amount; }, 0);
    var projected = Number(a.Balance) - dueAmt;
    if (projected < low) {
      out.push({ key: 'low:' + a.Account, text: a.Account + ' is ' + (dueAmt ? 'projected at ' + money(projected) + ' after bills due this week' : 'at ' + money(Number(a.Balance))) + ', below your ' + money(low) + ' threshold.' });
    }
  });

  (d.newRows || []).forEach(function (r) {
    if (big && r.Type === 'Expense' && -Number(r.Amount) >= big) {
      out.push({ key: 'large:' + r['Source ID'], text: 'Large charge: ' + money(-Number(r.Amount), { cents: true }) + ' at ' + r.Merchant + ' (' + r.Account + ', ' + r.Date + ').' });
    }
  });

  findNewRecurring(d.ledger, d.newRows || [], today).forEach(function (s) {
    out.push({ key: 'recurring:' + s.merchant, text: 'New recurring charge: ' + s.merchant + ', about ' + money(s.amount, { cents: true }) + ' a month since ' + s.since + '.' });
  });

  d.accounts.forEach(function (a) {
    var p = a['Promo ends'];
    if (p && p >= today && p <= addDays(today, 60) && Number(a.Balance) > 0) {
      out.push({ key: 'promo:' + a.Account + ':' + p, text: 'The promo rate on ' + a.Account + ' ends ' + p + ' with ' + money(Number(a.Balance)) + ' still on it.' });
    }
  });
  soon.forEach(function (p) {
    if (big && p.amount >= big) out.push({ key: 'due:' + p.what + ':' + p.due, text: p.what + ' (' + money(p.amount) + ') is due ' + p.due + '.' });
  });

  (d.feedErrors || []).forEach(function (e) {
    out.push({ key: 'feed:' + e, text: 'Bank connection needs attention: ' + e + ' Fix it at bridge.simplefin.org (usually a re-login).' });
  });
  d.accounts.forEach(function (a) {
    if (a.Sync === 'Transactions' && a['Balance date'] && a['Balance date'] < addDays(today, -5)) {
      out.push({ key: 'stale:' + a.Account, text: a.Account + ' has not updated since ' + a['Balance date'] + '. Its bank link may need a re-login at bridge.simplefin.org.' });
    }
  });
  (d.newAccounts || []).forEach(function (a) {
    out.push({ key: 'newacct:' + a['SimpleFIN ID'], text: 'A new bank account showed up: ' + a.Account + '. Tell Inari in Claude whose it is, or set Sync on the Accounts tab.' });
  });
  return out;
}

// A merchant whose charges first appeared within ~70 days, at least twice,
// about a month apart, for about the same amount, with a charge in this sync.
function findNewRecurring(ledger, newRows, today) {
  var fresh = {};
  newRows.forEach(function (r) { if (r.Type === 'Expense' && r.Merchant) fresh[r.Merchant] = true; });
  var out = [];
  Object.keys(fresh).forEach(function (m) {
    var hits = ledger.concat(newRows).filter(function (r) { return r.Merchant === m && r.Type === 'Expense'; });
    var seen = {};
    hits = hits.filter(function (r) { var k = r['Source ID'] || r.Date + r.Amount; if (seen[k]) return false; seen[k] = true; return true; });
    hits.sort(function (a, b) { return a.Date < b.Date ? -1 : 1; });
    if (hits.length < 2 || hits[0].Date < addDays(today, -70)) return;
    for (var i = 1; i < hits.length; i++) {
      var gap = daysBetween(hits[i - 1].Date, hits[i].Date);
      var a1 = -Number(hits[i - 1].Amount), a2 = -Number(hits[i].Amount);
      if (gap < 25 || gap > 35 || Math.abs(a1 - a2) > 0.1 * Math.max(a1, a2)) return;
    }
    out.push({ merchant: m, amount: -Number(hits[hits.length - 1].Amount), since: hits[0].Date });
  });
  return out;
}

function sendAlerts(alerts) {
  if (String(getSetting('alerts')).toLowerCase() === 'off' || !alerts.length) return 0;
  var props = PropertiesService.getScriptProperties();
  var sent = JSON.parse(props.getProperty('alerts_sent') || '{}');
  var today = formatYmd(new Date(), sheetTz());
  var fresh = alerts.filter(function (a) { return !sent[a.key] || sent[a.key] < addDays(today, -7); });
  if (!fresh.length) return 0;
  var body = '<ul>' + fresh.map(function (a) { return '<li style="margin-bottom:8px">' + escapeHtml(a.text) + '</li>'; }).join('') + '</ul>';
  sendMail(fresh.length === 1 ? 'Heads up: ' + fresh[0].text.slice(0, 70) : fresh.length + ' things need a look', wrapEmail('Heads up', today, body));
  fresh.forEach(function (a) { sent[a.key] = today; });
  Object.keys(sent).forEach(function (k) { if (sent[k] < addDays(today, -60)) delete sent[k]; });
  props.setProperty('alerts_sent', JSON.stringify(sent));
  return fresh.length;
}

// ---- Config.js ----
// Inari: household finance kit. Shared constants and the sheet layout.
// Every file in this folder shares one global scope in Apps Script.

var INARI_VERSION = '0.2.4';

var TABS = {
  ledger: 'Ledger',
  pnl: 'P&L',
  balanceSheet: 'Balance Sheet',
  monthView: 'Month view',
  balances: 'Balances log',
  accounts: 'Accounts',
  categories: 'Categories',
  rules: 'Rules',
  bills: 'Bills',
  goals: 'Goals',
  profile: 'Profile',
  notes: 'Notes',
  settings: 'Settings',
};

// Column headers for every data tab. Order matters: code reads by header
// name, but new tabs are created in this order.
var HEADERS = {
  Ledger: ['Date', 'Month', 'Account', 'Merchant', 'Description', 'Amount', 'Group', 'Category', 'Type', 'Person', 'Notes', 'Source ID'],
  'Balances log': ['Month', 'As of', 'Account', 'Kind', 'Side', 'Balance', 'Source'],
  Accounts: ['Account', 'Owner', 'Kind', 'Institution', 'Sync', 'SimpleFIN ID', 'Balance', 'Balance date', 'APR %', 'Min payment', 'Due day', 'Promo ends', 'Notes'],
  Categories: ['Group', 'Category', 'Monthly plan', 'Tax', 'Notes'],
  Rules: ['Match', 'Group', 'Category', 'Type', 'Added by', 'Added'],
  Bills: ['Bill', 'Amount', 'Frequency', 'Due day', 'Next due', 'Account', 'Notes'],
  Goals: ['Goal', 'Type', 'Target amount', 'Target date', 'Account', 'Start date', 'Starting amount', 'Priority', 'Monthly needed', 'Current', 'Progress', 'Status', 'Notes'],
  Profile: ['Section', 'Question', 'Answer', 'Updated'],
  Notes: ['Date', 'Who', 'Note', 'Source'],
  Settings: ['Setting', 'Value', 'Notes'],
};

// Ledger types. Transfers (card payments, moves between own accounts,
// savings and investment contributions) never count as income or spending.
var TYPES = ['Income', 'Expense', 'Transfer'];

var ACCOUNT_KINDS = {
  asset: ['Checking', 'Savings', 'Investment', 'Retirement', 'Home', 'Vehicle', 'Other asset'],
  debt: ['Credit card', 'Loan', 'Mortgage', 'Other debt'],
};
var CASH_KINDS = ['Checking', 'Savings'];
var SYNC_MODES = ['Transactions', 'Balance only', 'Manual', 'Pending review', 'Ignore'];
var GOAL_TYPES = ['Debt payoff', 'Emergency fund', 'Retirement', 'Savings', 'Other'];

// The 12 standard groups every household shares. Subcategories are a
// starting point; Claude tailors them per household. Tax: true marks the
// fixed tax-related categories the year-end list depends on.
var DEFAULT_CATEGORIES = [
  ['Income', 'Paychecks'], ['Income', 'Side income'], ['Income', 'Interest and dividends'], ['Income', 'Other income'],
  ['Housing', 'Mortgage or rent'], ['Housing', 'HOA'], ['Housing', 'Repairs and maintenance'], ['Housing', 'Furniture'],
  ['Utilities and phone', 'Power and gas'], ['Utilities and phone', 'Water and trash'], ['Utilities and phone', 'Internet'], ['Utilities and phone', 'Cell phones'],
  ['Transportation', 'Car payment'], ['Transportation', 'Gas'], ['Transportation', 'Auto insurance'], ['Transportation', 'Maintenance'],
  ['Food', 'Groceries'], ['Food', 'Dining out'], ['Food', 'Coffee'],
  ['Health', 'Medical', true], ['Health', 'Dental'], ['Health', 'Pharmacy'], ['Health', 'Fitness'],
  ['Insurance', 'Life'], ['Insurance', 'Umbrella'], ['Insurance', 'Home'],
  ['Kids and family', 'Childcare', true], ['Kids and family', 'School'], ['Kids and family', 'Activities'],
  ['Personal and shopping', 'Clothing'], ['Personal and shopping', 'Household goods'], ['Personal and shopping', 'Subscriptions'],
  ['Fun and travel', 'Trips'], ['Fun and travel', 'Hobbies'], ['Fun and travel', 'Events'],
  ['Giving', 'Charitable', true], ['Giving', 'Gifts'],
  ['Debt costs', 'Interest'], ['Debt costs', 'Mortgage interest', true], ['Debt costs', 'Fees'],
];

var GROUPS = ['Income', 'Housing', 'Utilities and phone', 'Transportation', 'Food', 'Health', 'Insurance',
  'Kids and family', 'Personal and shopping', 'Fun and travel', 'Giving', 'Debt costs'];

var DEFAULT_SETTINGS = [
  ['household_name', '', 'Shown in report subjects, e.g. "The Smiths"'],
  ['report_recipients', '', 'Comma-separated emails that get every report'],
  ['weekly_report_hour', 15, 'Hour (0-23) on Sunday for the weekly email'],
  ['alerts', 'On', 'On or Off'],
  ['low_balance_threshold', 500, 'Alert when a checking or savings account is projected below this'],
  ['large_charge_threshold', 500, 'Alert on any single charge at least this big'],
  ['backfill_days', 89, 'History pulled the first time an account syncs (max 89)'],
  ['update_source', 'ChrisHudak/inari', 'GitHub repo updates come from'],
  ['script_version', '', 'Set by Inari'],
  ['setup_stage', 'Not started', 'Set by Claude: Not started, Part 1, Part 2, Done'],
  ['last_sync', '', 'Set by Inari'],
  ['last_sync_result', '', 'Set by Inari'],
  ['archive', '', 'Set to Yes in archived copies so they never sync or email'],
];

function isAssetKind(kind) {
  return ACCOUNT_KINDS.asset.indexOf(kind) !== -1;
}
function isDebtKind(kind) {
  return ACCOUNT_KINDS.debt.indexOf(kind) !== -1;
}

// ---- Goals.js ----
// Goal progress. Pure computeGoal; refreshGoals writes the results back to
// the Goals tab (Monthly needed, Current, Progress, Status).

function monthsBetween(fromYmd, toYmd) {
  var a = fromYmd.slice(0, 7), b = toYmd.slice(0, 7);
  var n = (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + (Number(b.slice(5, 7)) - Number(a.slice(5, 7)));
  return n;
}

// The Account cell can name one account, several separated by commas, or a
// group: "All credit cards", "All loans", "All debts", "All savings".
// Returns the summed balance, or null when nothing it names has a balance.
var GOAL_GROUPS = {
  'all credit cards': function (k) { return k === 'Credit card'; },
  'all loans': function (k) { return isDebtKind(k) && k !== 'Credit card'; },
  'all debts': function (k) { return isDebtKind(k); },
  'all savings': function (k) { return k === 'Savings'; },
};

function goalAccountBalance(spec, accountsByName) {
  var key = String(spec || '').trim().toLowerCase();
  if (!key) return null;
  var picked = [];
  if (GOAL_GROUPS[key]) {
    Object.keys(accountsByName).forEach(function (n) {
      var a = accountsByName[n];
      if (a.Sync !== 'Ignore' && a.Sync !== 'Pending review' && GOAL_GROUPS[key](a.Kind)) picked.push(a);
    });
  } else {
    String(spec).split(',').forEach(function (n) { var a = accountsByName[n.trim()]; if (a) picked.push(a); });
  }
  var total = 0, any = false;
  picked.forEach(function (a) { if (a.Balance !== '' && !isNaN(Number(a.Balance))) { total += Number(a.Balance); any = true; } });
  return any ? total : null;
}

function computeGoal(goal, accountsByName, today) {
  var type = goal.Type || 'Savings';
  var isDebt = type === 'Debt payoff';
  var linked = goal.Account ? goalAccountBalance(goal.Account, accountsByName) : null;
  var current = linked !== null ? linked : (goal.Current === '' || goal.Current === undefined ? NaN : Number(goal.Current));
  var target = isDebt ? 0 : Number(goal['Target amount']);
  var start = goal['Starting amount'] === '' ? NaN : Number(goal['Starting amount']);
  var out = { current: isNaN(current) ? '' : round2(current), progress: '', monthlyNeeded: '', status: '' };
  if (isNaN(current)) { out.status = goal.Account ? 'Account not found' : 'Enter a current amount or link an account'; return out; }
  if (!isDebt && !(target > 0)) { out.status = 'Set a target amount'; return out; }

  var remaining = isDebt ? current : target - current;
  if (isDebt) out.progress = start > 0 ? Math.max(0, Math.min(1, (start - current) / start)) : '';
  else out.progress = Math.max(0, Math.min(1, current / target));
  if (remaining <= 0) { out.status = 'Done'; out.monthlyNeeded = 0; return out; }

  var td = goal['Target date'];
  if (!td) { out.status = 'Set a target date'; return out; }
  var monthsLeft = Math.max(1, monthsBetween(today, td));
  out.monthlyNeeded = round2(remaining / monthsLeft);
  if (td < today) { out.status = 'Past target date'; return out; }

  var sd = goal['Start date'];
  if (!sd || isNaN(start) || sd >= td) { out.status = 'Needs ' + money(out.monthlyNeeded) + '/mo'; return out; }
  var f = Math.max(0, Math.min(1, daysBetween(sd, today) / daysBetween(sd, td)));
  var expected = start + (target - start) * f;
  var behind = isDebt ? current - expected : expected - current;
  out.status = behind > 1 ? 'Behind by ' + money(behind) : 'On track';
  return out;
}

function refreshGoals() {
  var today = formatYmd(new Date(), sheetTz());
  var byName = {};
  readTable(TABS.accounts).forEach(function (a) { byName[a.Account] = a; });
  readTable(TABS.goals).forEach(function (g) {
    if (!g.Goal) return;
    var r = computeGoal(g, byName, today);
    updateRow(TABS.goals, g._row, { 'Monthly needed': r.monthlyNeeded, Current: r.current, Progress: r.progress, Status: r.status });
  });
}

// ---- Jobs.js ----
// Scheduled jobs (installed by Inari > Turn on automation) and the year close.

function isArchive() {
  return getSetting('archive') === 'Yes';
}

// Sync, then alerts, then (during setup) the "Part 2 is ready" email.
function syncAndFollowUp() {
  var r = runSync();
  if (!r.ok) return { summary: r.skipped || 'skipped' };
  var plan = r.plan;
  var d = loadReportData();
  var alerts = computeAlerts({
    today: formatYmd(new Date(), sheetTz()), accounts: d.accounts, bills: d.bills, ledger: d.ledger,
    newRows: plan.ledgerRows, newAccounts: plan.newAccounts, feedErrors: plan.errors,
    lowBalanceThreshold: getSetting('low_balance_threshold'), largeChargeThreshold: getSetting('large_charge_threshold'),
  });
  // During the first backfill nearly everything is "new"; skip charge alerts then.
  if (getSetting('setup_stage') !== 'Done') alerts = alerts.filter(function (a) { return !/^(large|recurring):/.test(a.key); });
  sendAlerts(alerts);

  if (getSetting('setup_stage') === 'Part 1' && plan.ledgerRows.length) {
    var n = d.ledger.length;
    sendMail('Part 2 of setup is ready',
      wrapEmail('Your accounts are connected', 'Inari setup',
        '<p>I pulled <b>' + n + ' transactions</b> of history from your bank feed.</p>' +
        '<p>When you have 15 minutes, open Claude and say <b>"Inari, part 2"</b>. I\'ll ask a few questions based on what I see in your spending, tailor your categories and set your goals.</p>'));
    setSetting('setup_stage', 'Part 2 ready');
  }
  return r;
}

function dailyJob() {
  if (isArchive()) return;
  try {
    syncAndFollowUp();
  } catch (e) {
    sendAlerts([{ key: 'syncfail', text: 'The daily bank sync failed: ' + e.message }]);
  }
}

function weeklyJob() {
  if (isArchive()) return;
  sendWeeklyReport();
}

function monthlyJob() {
  if (isArchive()) return;
  try { runSync(); } catch (e) { /* the daily job reports sync failures */ }
  refreshGoals();
  rebuildViews();
  sendMonthlyReport();
  var month = formatYmd(new Date(), sheetTz()).slice(5, 7);
  if (month === '01') sendYearEndReport();
}

// ---- Year close ----------------------------------------------------------------

function menuCloseYear() {
  var ui = SpreadsheetApp.getUi();
  var thisYear = Number(formatYmd(new Date(), sheetTz()).slice(0, 4));
  var keepFrom = String(thisYear - 1) + '-01-01';
  var ans = ui.alert('Close a year',
    'This makes a full copy of this sheet as an archive, then removes Ledger rows dated before ' + keepFrom +
    ' from this sheet so it stays fast. ' + (thisYear - 1) + ' and ' + thisYear + ' stay here. Continue?', ui.ButtonSet.YES_NO);
  if (ans !== ui.Button.YES) return;
  var url = closeYear(keepFrom);
  ui.alert('Done', 'Archive created: ' + url, ui.ButtonSet.OK);
}

function closeYear(keepFrom) {
  var book = ss();
  var name = (getSetting('household_name') || 'Household') + ' – Inari archive through ' + formatYmd(new Date(), sheetTz());
  var archive = SpreadsheetApp.create(name);
  var placeholder = archive.getSheets()[0]; // its name depends on the locale
  var views = [TABS.monthView, TABS.pnl, TABS.balanceSheet];
  book.getSheets().forEach(function (sh) {
    if (/^_inari/.test(sh.getName())) return; // the shell's hidden code tabs
    var copy = sh.copyTo(archive).setName(sh.getName());
    // Formulas copied into another file before their source tabs exist break,
    // so the archive keeps the views as plain values.
    if (views.indexOf(sh.getName()) !== -1) {
      var rng = sh.getDataRange();
      copy.clear();
      var vals = rng.getValues().map(function (row) {
        return row.map(function (v) { return typeof v === 'string' && v !== '' ? "'" + v : v; });
      });
      copy.getRange(1, 1, rng.getNumRows(), rng.getNumColumns()).setValues(vals);
    }
  });
  archive.deleteSheet(placeholder);
  var st = archive.getSheetByName(TABS.settings);
  if (st) st.appendRow(['archive', 'Yes', 'Archived copy: never syncs or emails']);

  var rows = readTable(TABS.ledger);
  var keep = rows.filter(function (r) { return !r.Date || r.Date >= keepFrom; });
  if (keep.length < rows.length) {
    var sh = tab(TABS.ledger);
    sh.getRange(2, 1, sh.getMaxRows() - 1, sh.getMaxColumns()).clearContent();
    keep.forEach(function (r) { delete r._row; });
    appendObjects(TABS.ledger, keep);
  }
  addNote('Archived the sheet to "' + name + '" and removed ' + (rows.length - keep.length) + ' Ledger rows dated before ' + keepFrom + '.', archive.getUrl());
  rebuildViews();
  return archive.getUrl();
}

// ---- Reports.js ----
// Weekly, monthly and year-end emails. compute* functions are pure (tested
// in Node); render* turn their results into HTML; send* do the I/O.

function expenseRows(ledger) {
  return ledger.filter(function (r) { return r.Type === 'Expense' && !isNaN(Number(r.Amount)); });
}
function spendOf(rows) {
  return round2(rows.reduce(function (s, r) { return s - Number(r.Amount); }, 0));
}
function incomeOf(rows) {
  return round2(rows.filter(function (r) { return r.Type === 'Income'; }).reduce(function (s, r) { return s + Number(r.Amount); }, 0));
}
function inMonth(rows, month) {
  return rows.filter(function (r) { return String(r.Month || monthOf(r.Date)) === month; });
}
function byGroup(rows) {
  var out = {};
  rows.forEach(function (r) { var g = r.Group || 'Not sorted yet'; out[g] = round2((out[g] || 0) - Number(r.Amount)); });
  return out;
}
function plansByGroup(categories) {
  var out = {};
  categories.forEach(function (c) { if (c.Group && c.Group !== 'Income') out[c.Group] = (out[c.Group] || 0) + (Number(c['Monthly plan']) || 0); });
  return out;
}
function daysInMonth(month) {
  return Number(lastDayOfMonth(month).slice(8, 10));
}

// Upcoming bills and debt payments in [today, today+days].
function upcomingPayments(bills, accounts, today, days) {
  var end = addDays(today, days);
  var out = [];
  var nextForDay = function (day) {
    day = Number(day);
    if (!(day >= 1 && day <= 31)) return '';
    var m = monthOf(today);
    for (var i = 0; i < 2; i++) {
      var mm = addMonths(m, i);
      var d = mm + '-' + pad2(Math.min(day, daysInMonth(mm)));
      if (d >= today) return d;
    }
    return '';
  };
  bills.forEach(function (b) {
    if (!b.Bill) return;
    var due = '';
    if ((b.Frequency || 'Monthly') === 'Monthly') due = nextForDay(b['Due day']);
    else if (b['Next due']) {
      due = b['Next due'];
      var step = b.Frequency === 'Quarterly' ? 3 : 12;
      var guard = 0;
      var day = Number(b['Next due'].slice(8, 10));
      while (due < today && guard++ < 40) {
        var mm = addMonths(monthOf(due), step);
        due = mm + '-' + pad2(Math.min(day, daysInMonth(mm)));
      }
    }
    if (due && due >= today && due <= end) out.push({ what: b.Bill, due: due, amount: Number(b.Amount) || 0 });
  });
  accounts.forEach(function (a) {
    if (!isDebtKind(a.Kind) || !a['Due day'] || a.Sync === 'Ignore') return;
    if (!(Number(a.Balance) > 0)) return;
    var due = nextForDay(a['Due day']);
    if (due && due <= end) out.push({ what: a.Account + ' payment', due: due, amount: Number(a['Min payment']) || 0 });
  });
  out.sort(function (x, y) { return x.due < y.due ? -1 : 1; });
  return out;
}

function computeWeekly(d) {
  var today = d.today;
  var month = monthOf(today);
  var exp = expenseRows(d.ledger);
  var week = exp.filter(function (r) { return r.Date >= addDays(today, -6) && r.Date <= today; });
  var mtd = inMonth(exp, month).filter(function (r) { return r.Date <= today; });
  var plans = plansByGroup(d.categories);
  var totalPlan = Object.keys(plans).reduce(function (s, g) { return s + plans[g]; }, 0);
  var fraction = Number(today.slice(8, 10)) / daysInMonth(month);
  var mtdSpend = spendOf(mtd);
  var groups = byGroup(mtd);
  var top = Object.keys(groups).map(function (g) {
    var plan = plans[g] || 0;
    return { group: g, actual: groups[g], plan: plan, overPace: plan > 0 && groups[g] > plan * fraction * 1.1 };
  }).sort(function (a, b) { return b.actual - a.actual; }).slice(0, 5);
  var coming = upcomingPayments(d.bills, d.accounts, today, 14);
  var cash = d.accounts.filter(function (a) { return CASH_KINDS.indexOf(a.Kind) !== -1 && a.Sync !== 'Ignore' && a.Balance !== ''; })
    .reduce(function (s, a) { return s + Number(a.Balance); }, 0);
  var dueTotal = coming.reduce(function (s, c) { return s + c.amount; }, 0);
  var recent = d.ledger.filter(function (r) { return r.Date >= addDays(today, -60); });
  var unsorted = recent.filter(function (r) { return r.Type !== 'Transfer' && !r.Category; }).length;
  var pending = d.accounts.filter(function (a) { return a.Sync === 'Pending review'; }).length;
  var large = week.filter(function (r) { return d.largeChargeThreshold && -Number(r.Amount) >= d.largeChargeThreshold; });
  var weekSpend = spendOf(week);
  var headline = 'Spent ' + money(weekSpend) + ' this week';
  if (totalPlan > 0) {
    var pace = totalPlan * fraction;
    headline += mtdSpend <= pace
      ? ', and the month is on track (' + money(mtdSpend) + ' of ' + money(totalPlan) + ' plan).'
      : '. The month is running ' + money(mtdSpend - pace) + ' ahead of plan (' + money(mtdSpend) + ' of ' + money(totalPlan) + ').';
  } else headline += '. ' + money(mtdSpend) + ' so far this month.';
  return {
    today: today, month: month, headline: headline, weekSpend: weekSpend, mtdSpend: mtdSpend, totalPlan: totalPlan,
    top: top, coming: coming, cash: round2(cash), cashAfter: round2(cash - dueTotal),
    needs: { unsorted: unsorted, pending: pending, large: large },
    autoSorted: autoSortedThisWeek(d.rules || [], d.ledger, today),
  };
}

// Merchants Claude's scheduled sort decided this week (Rules added by
// "Claude (auto)"), with how many Ledger rows each covers, so the household
// can spot a wrong call and correct it.
var AUTO_SORTER = 'Claude (auto)';
function autoSortedThisWeek(rules, ledger, today) {
  var from = addDays(today, -6);
  return rules.filter(function (r) {
    return r['Added by'] === AUTO_SORTER && r.Added >= from && r.Added <= today && r.Match;
  }).map(function (r) {
    var m = String(r.Match).toLowerCase();
    var rows = ledger.filter(function (x) { return String(x.Merchant).toLowerCase().indexOf(m) !== -1; }).length;
    return { match: String(r.Match), category: r.Category || r.Type || '', rows: rows };
  }).sort(function (a, b) { return b.rows - a.rows; });
}

function computeMonthly(d) {
  var month = d.month;
  var rows = inMonth(d.ledger, month);
  var income = incomeOf(rows);
  var spending = spendOf(expenseRows(rows));
  var plans = plansByGroup(d.categories);
  var cur = byGroup(expenseRows(rows));
  var prev = [1, 2, 3].map(function (i) { return byGroup(expenseRows(inMonth(d.ledger, addMonths(month, -i)))); });
  var groups = GROUPS.filter(function (g) { return g !== 'Income'; }).concat(['Not sorted yet']);
  var table = groups.map(function (g) {
    var avg = round2((prev[0][g] || 0) / 3 + (prev[1][g] || 0) / 3 + (prev[2][g] || 0) / 3);
    return { group: g, actual: cur[g] || 0, plan: plans[g] || 0, avg3: avg };
  }).filter(function (r) { return r.actual || r.plan || r.avg3; });
  var changes = table.filter(function (r) { return r.group !== 'Not sorted yet' && Math.abs(r.actual - r.avg3) >= 50; })
    .sort(function (a, b) { return Math.abs(b.actual - b.avg3) - Math.abs(a.actual - a.avg3); }).slice(0, 3)
    .map(function (r) {
      var diff = r.actual - r.avg3;
      return r.group + ' was ' + money(Math.abs(diff)) + (diff > 0 ? ' above' : ' below') + ' your 3-month average (' + money(r.actual) + ' vs ' + money(r.avg3) + ').';
    });
  var side = function (m, s) {
    return round2(d.balances.filter(function (b) { return String(b.Month) === m && b.Side === s; }).reduce(function (t, b) { return t + Number(b.Balance); }, 0));
  };
  var hasBal = function (m) { return d.balances.some(function (b) { return String(b.Month) === m; }); };
  var pm = addMonths(month, -1);
  var nw = hasBal(month) ? side(month, 'Asset') - side(month, 'Debt') : null;
  var nwPrev = hasBal(pm) ? side(pm, 'Asset') - side(pm, 'Debt') : null;
  var interest = spendOf(expenseRows(rows).filter(function (r) { return r.Group === 'Debt costs'; }));
  var mi = Number(month.slice(5, 7));
  return {
    month: month, income: income, spending: spending, net: round2(income - spending),
    rate: income > 0 ? (income - spending) / income : null, table: table, changes: changes,
    debtNow: hasBal(month) ? side(month, 'Debt') : null, debtPrev: hasBal(pm) ? side(pm, 'Debt') : null,
    interestAndFees: interest, netWorth: nw === null ? null : round2(nw), netWorthPrev: nwPrev === null ? null : round2(nwPrev),
    goals: d.goals.filter(function (g) { return g.Goal; }).map(function (g) {
      return { goal: g.Goal, progress: g.Progress, status: g.Status, current: g.Current };
    }),
    quarterlyReminder: mi === 12 || mi === 3 || mi === 6 || mi === 9,
  };
}

function computeYear(d) {
  var year = d.year;
  var months = monthsRange(year + '-01', year + '-12');
  var rows = d.ledger.filter(function (r) { return String(r.Date).slice(0, 4) === year; });
  var income = incomeOf(rows);
  var spending = spendOf(expenseRows(rows));
  var groups = byGroup(expenseRows(rows));
  var taxCats = d.categories.filter(function (c) { return String(c.Tax).toLowerCase() === 'yes'; });
  var tax = taxCats.map(function (c) {
    var hits = expenseRows(rows).filter(function (r) { return r.Group === c.Group && r.Category === c.Category; });
    return { category: c.Category, group: c.Group, total: spendOf(hits), count: hits.length };
  });
  var monthly = months.map(function (m) {
    var mr = inMonth(rows, m);
    return { month: m, income: incomeOf(mr), spending: spendOf(expenseRows(mr)) };
  });
  var nwAt = function (m) {
    var b = d.balances.filter(function (x) { return String(x.Month) === m; });
    if (!b.length) return null;
    return round2(b.reduce(function (t, x) { return t + (x.Side === 'Debt' ? -1 : 1) * Number(x.Balance); }, 0));
  };
  var firstMonth = months.concat([]).filter(function (m) { return nwAt(m) !== null; })[0];
  return {
    year: year, income: income, spending: spending, net: round2(income - spending),
    rate: income > 0 ? (income - spending) / income : null,
    groups: Object.keys(groups).map(function (g) { return { group: g, total: groups[g] }; }).sort(function (a, b) { return b.total - a.total; }),
    monthly: monthly, tax: tax,
    netWorthStart: nwAt(String(Number(year) - 1) + '-12') !== null ? nwAt(String(Number(year) - 1) + '-12') : (firstMonth ? nwAt(firstMonth) : null),
    netWorthEnd: nwAt(year + '-12'),
    goals: d.goals.filter(function (g) { return g.Goal; }).map(function (g) { return { goal: g.Goal, status: g.Status, progress: g.Progress }; }),
  };
}

// ---- HTML --------------------------------------------------------------------

var CSS = {
  wrap: 'font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1f2a24;max-width:640px;margin:0 auto;font-size:15px;line-height:1.45',
  h1: 'font-size:20px;margin:0 0 4px',
  h2: 'font-size:15px;margin:22px 0 6px;color:#2f5d4a;text-transform:uppercase;letter-spacing:.04em',
  table: 'border-collapse:collapse;width:100%',
  th: 'text-align:left;border-bottom:1px solid #d9e2dc;padding:6px 8px;font-size:13px;color:#555',
  td: 'border-bottom:1px solid #eef2f0;padding:6px 8px',
  num: 'border-bottom:1px solid #eef2f0;padding:6px 8px;text-align:right;white-space:nowrap',
  muted: 'color:#666;font-size:13px',
  bad: 'color:#b3261e;font-weight:600',
};

function htmlTable(headers, rows, numericFrom) {
  var h = '<table style="' + CSS.table + '"><tr>' + headers.map(function (x, i) {
    return '<th style="' + CSS.th + (i >= numericFrom ? ';text-align:right' : '') + '">' + escapeHtml(x) + '</th>';
  }).join('') + '</tr>';
  rows.forEach(function (r) {
    h += '<tr>' + r.map(function (c, i) {
      var raw = c && c.html ? c.html : escapeHtml(c);
      return '<td style="' + (i >= numericFrom ? CSS.num : CSS.td) + '">' + raw + '</td>';
    }).join('') + '</tr>';
  });
  return h + '</table>';
}

function wrapEmail(title, sub, body, opts) {
  var foot = '<p style="' + CSS.muted + ';margin-top:28px">Questions about this? Open Claude and ask Inari, for example "why was ' +
    'this month high?" Your numbers live in your own Google Sheet.</p>';
  if (opts && opts.disclaimer) foot += '<p style="' + CSS.muted + '">Inari helps with budgeting and planning. It is not a licensed financial advisor.</p>';
  return '<div style="' + CSS.wrap + '"><h1 style="' + CSS.h1 + '">' + escapeHtml(title) + '</h1><div style="' + CSS.muted + '">' +
    escapeHtml(sub) + '</div>' + body + foot + '</div>';
}

function renderWeekly(w) {
  var body = '<p style="font-size:17px;margin:16px 0">' + escapeHtml(w.headline) + '</p>';
  if (w.top.length) {
    body += '<h2 style="' + CSS.h2 + '">This month so far</h2>' + htmlTable(['Group', 'Spent', 'Plan'], w.top.map(function (t) {
      return [t.group, t.overPace ? { html: '<span style="' + CSS.bad + '">' + money(t.actual) + '</span>' } : money(t.actual), t.plan ? money(t.plan) : '-'];
    }), 1);
    if (w.top.some(function (t) { return t.overPace; })) body += '<p style="' + CSS.muted + '">Red means ahead of plan for this point in the month.</p>';
  }
  body += '<h2 style="' + CSS.h2 + '">Coming up (next 14 days)</h2>';
  body += w.coming.length ? htmlTable(['Due', 'What', 'Amount'], w.coming.map(function (c) { return [c.due.slice(5), c.what, c.amount ? money(c.amount) : '?']; }), 2)
    : '<p>Nothing scheduled. Add bills on the Bills tab to see them here.</p>';
  body += '<p>Checking and savings: <b>' + money(w.cash) + '</b> now, about <b>' + money(w.cashAfter) + '</b> after these.</p>';
  if (w.autoSorted && w.autoSorted.length) {
    var shown = w.autoSorted.slice(0, 15);
    body += '<h2 style="' + CSS.h2 + '">Sorted for you this week</h2>' +
      htmlTable(['Merchant', 'Category', 'Charges'], shown.map(function (a) { return [a.match, a.category, String(a.rows)]; }), 2);
    if (w.autoSorted.length > shown.length) body += '<p style="' + CSS.muted + '">And ' + (w.autoSorted.length - shown.length) + ' more on the Rules tab.</p>';
    body += '<p style="' + CSS.muted + '">Anything wrong? Tell Claude, for example "Inari, ' + escapeHtml(shown[0].match) + ' should be Groceries", and it fixes the rule and every charge it sorted.</p>';
  }
  var needs = [];
  if (w.needs.unsorted) needs.push(w.needs.unsorted + (w.needs.unsorted === 1 ? ' transaction needs' : ' transactions need') + ' a category that Claude couldn\'t work out. Ask Inari in Claude to "sort my new charges".');
  if (w.needs.pending) needs.push(w.needs.pending + (w.needs.pending === 1 ? ' new bank account is' : ' new bank accounts are') + ' waiting on the Accounts tab.');
  w.needs.large.forEach(function (r) { needs.push('Large charge: ' + money(-r.Amount) + ' at ' + r.Merchant + ' on ' + r.Date.slice(5) + '.'); });
  if (needs.length) body += '<h2 style="' + CSS.h2 + '">Needs you</h2><ul>' + needs.map(function (n) { return '<li>' + escapeHtml(n) + '</li>'; }).join('') + '</ul>';
  return wrapEmail('Your week', 'Week ending ' + w.today, body);
}

function renderMonthly(m) {
  var body = '<p style="font-size:17px;margin:16px 0">Income ' + money(m.income) + ', spending ' + money(m.spending) + ', saved <b>' + money(m.net) + '</b>' +
    (m.rate !== null ? ' (' + pct(m.rate) + ' savings rate)' : '') + '.</p>';
  if (m.changes.length) body += '<h2 style="' + CSS.h2 + '">What changed</h2><ul>' + m.changes.map(function (c) { return '<li>' + escapeHtml(c) + '</li>'; }).join('') + '</ul>';
  body += '<h2 style="' + CSS.h2 + '">Spending by group</h2>' + htmlTable(['Group', 'Actual', 'Plan', '3-mo avg'], m.table.map(function (r) {
    var over = r.plan > 0 && r.actual > r.plan;
    return [r.group, over ? { html: '<span style="' + CSS.bad + '">' + money(r.actual) + '</span>' } : money(r.actual), r.plan ? money(r.plan) : '-', money(r.avg3)];
  }), 1);
  body += '<h2 style="' + CSS.h2 + '">Debt and net worth</h2><ul>';
  if (m.debtNow !== null && m.debtPrev !== null) body += '<li>Debt went from ' + money(m.debtPrev) + ' to ' + money(m.debtNow) + ' (' + (m.debtPrev >= m.debtNow ? 'paid down ' + money(m.debtPrev - m.debtNow) : 'up ' + money(m.debtNow - m.debtPrev)) + ').</li>';
  if (m.interestAndFees) body += '<li>Interest and fees paid: ' + money(m.interestAndFees) + '.</li>';
  if (m.netWorth !== null) body += '<li>Net worth: <b>' + money(m.netWorth) + '</b>' + (m.netWorthPrev !== null ? ' (' + (m.netWorth >= m.netWorthPrev ? 'up ' : 'down ') + money(Math.abs(m.netWorth - m.netWorthPrev)) + ' from last month)' : '') + '.</li>';
  else body += '<li>Net worth appears after the first month-end balances are recorded.</li>';
  body += '</ul>';
  if (m.goals.length) body += '<h2 style="' + CSS.h2 + '">Goals</h2>' + htmlTable(['Goal', 'Progress', 'Status'], m.goals.map(function (g) {
    return [g.goal, g.progress === '' || g.progress === undefined ? '-' : progressBar(Number(g.progress)), g.status || ''];
  }), 99);
  if (m.quarterlyReminder) body += '<p style="' + CSS.muted + '">Quarterly check: are your home, vehicle and other manual values still right? Tell Inari in Claude and it will update the Accounts tab.</p>';
  return wrapEmail('Your ' + monthLabel(m.month) + ' P&L', 'Monthly report', body);
}

function progressBar(p) {
  var w = Math.round(Math.max(0, Math.min(1, p)) * 100);
  return { html: '<div style="background:#eef2f0;border-radius:4px;width:140px;height:10px;display:inline-block;vertical-align:middle">' +
    '<div style="background:#2f5d4a;border-radius:4px;height:10px;width:' + w + '%"></div></div> ' + w + '%' };
}

function renderYear(y) {
  var body = '<p style="font-size:17px;margin:16px 0">In ' + y.year + ' you earned ' + money(y.income) + ', spent ' + money(y.spending) + ' and saved <b>' + money(y.net) + '</b>' +
    (y.rate !== null ? ' (' + pct(y.rate) + ')' : '') + '.</p>';
  if (y.netWorthStart !== null && y.netWorthEnd !== null) body += '<p>Net worth went from ' + money(y.netWorthStart) + ' to <b>' + money(y.netWorthEnd) + '</b>.</p>';
  body += '<h2 style="' + CSS.h2 + '">Where it went</h2>' + htmlTable(['Group', 'Total', 'Per month'], y.groups.map(function (g) { return [g.group, money(g.total), money(g.total / 12)]; }), 1);
  if (y.goals.length) body += '<h2 style="' + CSS.h2 + '">Goals</h2>' + htmlTable(['Goal', 'Status'], y.goals.map(function (g) { return [g.goal, g.status || '']; }), 99);
  body += '<h2 style="' + CSS.h2 + '">For your taxes</h2>' + htmlTable(['Category', 'Total', 'Transactions'], y.tax.map(function (t) { return [t.category, money(t.total, { cents: true }), String(t.count)]; }), 1);
  body += '<p style="' + CSS.muted + '">These come from your bank feed. Use your lender\'s Form 1098 for mortgage interest, and keep receipts for charitable and medical items. Ask Inari in Claude for the transaction list.</p>';
  body += '<h2 style="' + CSS.h2 + '">Next year</h2><p>Open Claude and say "set next year\'s goals" to review this year and plan the next one.</p>';
  return wrapEmail('Your ' + y.year + ' in review', 'Year-end summary', body, { disclaimer: true });
}

// ---- Sending -------------------------------------------------------------------

function sendMail(subject, html, opts) {
  var to = opts && opts.toMeOnly ? [Session.getEffectiveUser().getEmail()] : recipients();
  var name = getSetting('household_name');
  MailApp.sendEmail({ to: to.join(','), subject: (name ? name + ': ' : '') + subject, htmlBody: html, name: 'Inari' });
}

function loadReportData() {
  return {
    ledger: readTable(TABS.ledger), categories: readTable(TABS.categories), accounts: readTable(TABS.accounts),
    bills: readTable(TABS.bills), balances: readTable(TABS.balances), goals: readTable(TABS.goals),
    rules: readTable(TABS.rules),
  };
}

function sendWeeklyReport(opts) {
  var d = loadReportData();
  d.today = formatYmd(new Date(), sheetTz());
  d.largeChargeThreshold = Number(getSetting('large_charge_threshold')) || 0;
  var w = computeWeekly(d);
  sendMail('Your week: ' + money(w.weekSpend) + ' spent', renderWeekly(w), opts);
}

function sendMonthlyReport(opts) {
  var d = loadReportData();
  var today = formatYmd(new Date(), sheetTz());
  d.month = opts && opts.month ? opts.month : addMonths(monthOf(today), -1);
  var m = computeMonthly(d);
  sendMail(monthLabel(m.month) + ' P&L: saved ' + money(m.net), renderMonthly(m), opts);
}

function sendYearEndReport(opts) {
  var d = loadReportData();
  var today = formatYmd(new Date(), sheetTz());
  d.year = opts && opts.year ? String(opts.year) : String(Number(today.slice(0, 4)) - 1);
  var y = computeYear(d);
  sendMail(y.year + ' in review', renderYear(y), opts);
}

// ---- Rules.js ----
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

// ---- Setup.js ----
// Menu, first-time setup and repair, bank connection, automation triggers.

// The Inari menu. The sheet's shell owns the handler names Google calls:
// item i runs shell function inariMenu<i>, which comes back to runMenu(i).
// Names starting with "shell" are the shell's own (updates), called directly.
var MENU = [
  ['Connect bank (SimpleFIN)…', 'menuConnectBank'],
  ['Sync now', 'menuSyncNow'],
  ['Turn on automation', 'menuInstallTriggers'],
  ['Turn off automation', 'menuRemoveTriggers'],
  null,
  ['Refresh P&L, Balance Sheet, Month view', 'menuRefreshViews'],
  ['Email me the weekly report now', 'menuSendWeekly'],
  ['Email me the monthly report now', 'menuSendMonthly'],
  null,
  ['Check for updates', 'shellMenuCheck'],
  ['Update Inari…', 'shellMenuUpdate'],
  ['Repair sheet', 'menuRepair'],
  ['Close a year (archive)…', 'menuCloseYear'],
];
var MENU_SLOTS = 20; // the shell defines inariMenu0 .. inariMenu19

function onOpen() {
  var m = SpreadsheetApp.getUi().createMenu('Inari');
  MENU.forEach(function (item, i) {
    if (!item) return m.addSeparator();
    if (/^shell/.test(item[1])) return m.addItem(item[0], item[1]);
    if (i >= MENU_SLOTS) throw new Error('Menu has more items than the shell has slots.');
    m.addItem(item[0], 'inariMenu' + i);
  });
  m.addToUi();
}

// Called by the shell. MENU_HANDLERS is filled in by the bundle footer, or
// falls back to globals when the files are loaded side by side (tests).
function runMenu(i) {
  var item = MENU[i];
  if (!item || /^shell/.test(item[1])) throw new Error('This menu item changed. Reload the sheet and try again.');
  var fn = (typeof MENU_HANDLERS !== 'undefined' && MENU_HANDLERS[item[1]]) || this[item[1]];
  return fn();
}

function alertUi(msg) {
  try { SpreadsheetApp.getUi().alert(msg); } catch (e) { Logger.log(msg); }
}

// Creates any missing tab or column, seeds defaults, rebuilds the views.
// Safe to run any number of times; this is also how updates migrate the sheet.
function setupSheet() {
  var book = ss();
  var order = [TABS.monthView, TABS.pnl, TABS.balanceSheet, TABS.ledger, TABS.balances, TABS.accounts, TABS.categories,
    TABS.rules, TABS.bills, TABS.goals, TABS.profile, TABS.notes, TABS.settings];
  order.forEach(function (name) {
    var sh = book.getSheetByName(name) || book.insertSheet(name);
    var want = HEADERS[name];
    if (!want) return; // view tabs are built below
    var have = sh.getLastColumn() ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String) : [];
    var missing = want.filter(function (h) { return have.indexOf(h) === -1; });
    if (missing.length) {
      var at = have.some(String) ? sh.getLastColumn() + 1 : 1;
      ensureSize(sh, 1, at + missing.length - 1);
      sh.getRange(1, at, 1, missing.length).setValues([missing]);
    }
    sh.getRange(1, 1, 1, sh.getLastColumn()).setFontWeight('bold').setBackground('#eef2f0');
    sh.setFrozenRows(1);
  });
  var blank = book.getSheetByName('Sheet1');
  if (blank && blank.getLastRow() === 0 && book.getSheets().length > 1) book.deleteSheet(blank);

  formatDataTabs();
  if (readTable(TABS.categories).length === 0) {
    appendObjects(TABS.categories, DEFAULT_CATEGORIES.map(function (c) {
      return { Group: c[0], Category: c[1], 'Monthly plan': '', Tax: c[2] ? 'Yes' : '', Notes: c[2] ? 'Tax-related: keep this name' : '' };
    }));
  }
  var have = settingsMap();
  var add = DEFAULT_SETTINGS.filter(function (s) { return !have[s[0]]; })
    .map(function (s) { return { Setting: s[0], Value: s[1], Notes: s[2] }; });
  if (add.length) appendObjects(TABS.settings, add);
  setSetting('script_version', INARI_VERSION);
  rebuildViews();
  for (var i = 0; i < order.length; i++) book.setActiveSheet(book.getSheetByName(order[i])), book.moveActiveSheet(i + 1);
  book.setActiveSheet(book.getSheetByName(TABS.monthView));
}

function formatDataTabs() {
  var money = '$#,##0.00;-$#,##0.00';
  var col = function (name, header) { return headersOf(name).indexOf(header) + 1; };
  var setCol = function (name, header, fn) {
    var c = col(name, header);
    if (c > 0) fn(tab(name).getRange(2, c, tab(name).getMaxRows() - 1, 1));
  };
  setCol(TABS.ledger, 'Date', function (r) { r.setNumberFormat('yyyy-mm-dd'); });
  setCol(TABS.ledger, 'Amount', function (r) { r.setNumberFormat(money); });
  setCol(TABS.ledger, 'Type', function (r) { r.setDataValidation(listRule(TYPES)); });
  setCol(TABS.balances, 'Balance', function (r) { r.setNumberFormat(money); });
  setCol(TABS.accounts, 'Kind', function (r) { r.setDataValidation(listRule(ACCOUNT_KINDS.asset.concat(ACCOUNT_KINDS.debt))); });
  setCol(TABS.accounts, 'Sync', function (r) { r.setDataValidation(listRule(SYNC_MODES)); });
  setCol(TABS.accounts, 'Balance', function (r) { r.setNumberFormat(money); });
  setCol(TABS.categories, 'Group', function (r) { r.setDataValidation(listRule(GROUPS)); });
  setCol(TABS.categories, 'Monthly plan', function (r) { r.setNumberFormat('$#,##0'); });
  setCol(TABS.rules, 'Group', function (r) { r.setDataValidation(listRule(GROUPS)); });
  setCol(TABS.rules, 'Type', function (r) { r.setDataValidation(listRule(TYPES)); });
  setCol(TABS.goals, 'Type', function (r) { r.setDataValidation(listRule(GOAL_TYPES)); });
  setCol(TABS.bills, 'Frequency', function (r) { r.setDataValidation(listRule(['Monthly', 'Quarterly', 'Yearly'])); });
}

function listRule(values) {
  return SpreadsheetApp.newDataValidation().requireValueInList(values, true).setAllowInvalid(true).build();
}

// ---- Bank connection -------------------------------------------------------

function menuConnectBank() {
  var ui = SpreadsheetApp.getUi();
  var resp = ui.prompt('Connect your bank',
    'At bridge.simplefin.org, link your banks, then create a Setup Token and paste it here. ' +
    'It is used once and the resulting read-only connection is saved inside this sheet.', ui.ButtonSet.OK_CANCEL);
  if (resp.getSelectedButton() !== ui.Button.OK) return;
  var token = resp.getResponseText().trim();
  if (!token) return;
  try {
    var access = claimSetupToken(token);
    PropertiesService.getScriptProperties().setProperty(SFIN_PROP, access);
    var r = runSync();
    if (getSetting('setup_stage') === 'Not started' || !getSetting('setup_stage')) setSetting('setup_stage', 'Part 1');
    ui.alert('Bank connected', 'Inari can see your accounts now (' + (r.summary || r.skipped || 'sync pending') + ').\n\n' +
      'New accounts are listed on the Accounts tab as "Pending review". Go back to Claude to match them with your list.', ui.ButtonSet.OK);
  } catch (e) {
    ui.alert('Could not connect', e.message, ui.ButtonSet.OK);
  }
}

function menuSyncNow() {
  try {
    var r = syncAndFollowUp();
    alertUi('Sync finished: ' + (r.summary || r.skipped || 'nothing to do'));
  } catch (e) {
    alertUi('Sync failed: ' + e.message);
  }
}

// ---- Automation --------------------------------------------------------------

var JOB_HANDLERS = ['dailyJob', 'weeklyJob', 'monthlyJob'];

// Triggers belong to the person who created them, and each person only sees
// their own. One person per household runs the automation, or every email
// goes out twice; the owner's email is kept in Script Properties.
function me() {
  return Session.getEffectiveUser().getEmail() || '';
}
function automationOwner() {
  return PropertiesService.getScriptProperties().getProperty('automation_owner') || '';
}
function isAutomationOwner() {
  var o = automationOwner();
  return !!o && o === me();
}
function removeMyTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (JOB_HANDLERS.indexOf(t.getHandlerFunction()) !== -1) ScriptApp.deleteTrigger(t);
  });
}

function installTriggers() {
  removeMyTriggers();
  PropertiesService.getScriptProperties().setProperty('automation_owner', me());
  var hour = Math.max(0, Math.min(23, Number(getSetting('weekly_report_hour')) || 15));
  // The sheet's time zone (File > Settings) is the household's clock for
  // both transaction dates and these schedules.
  var tz = sheetTz();
  ScriptApp.newTrigger('dailyJob').timeBased().everyDays(1).atHour(6).inTimezone(tz).create();
  ScriptApp.newTrigger('weeklyJob').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(hour).inTimezone(tz).create();
  ScriptApp.newTrigger('monthlyJob').timeBased().onMonthDay(1).atHour(9).inTimezone(tz).create();
}

function menuInstallTriggers() {
  var owner = automationOwner();
  if (owner && owner !== me()) {
    var ui = SpreadsheetApp.getUi();
    var ans = ui.alert('Automation is already on', owner + ' already runs Inari\'s automation, and only one person should, or every email arrives twice.\n\n' +
      'Take it over only if ' + owner + ' has clicked Inari > Turn off automation (or no longer has access). Take over?', ui.ButtonSet.YES_NO);
    if (ans !== ui.Button.YES) return;
  }
  installTriggers();
  alertUi('Automation is on. Inari syncs every morning, emails the weekly report on Sunday afternoon and the monthly report on the 1st.\n\n' +
    'Only one person in the household needs to do this.');
}

function menuRemoveTriggers() {
  removeMyTriggers();
  if (isAutomationOwner()) PropertiesService.getScriptProperties().deleteProperty('automation_owner');
  alertUi('Your automation is off. Someone in the household can turn it back on with Inari > Turn on automation.');
}

function menuRefreshViews() {
  refreshGoals();
  rebuildViews();
  alertUi('P&L, Balance Sheet, Month view and goal progress are refreshed.');
}
function menuRepair() {
  setupSheet();
  alertUi('Sheet checked. Any missing tabs or columns were added; your data was not changed.');
}
function menuSendWeekly() {
  sendWeeklyReport({ toMeOnly: true });
  alertUi('Sent the weekly report to you.');
}
function menuSendMonthly() {
  sendMonthlyReport({ toMeOnly: true });
  alertUi('Sent the monthly report to you.');
}

// ---- SimpleFin.js ----
// SimpleFIN Bridge client (https://www.simplefin.org/protocol.html).
// Read-only: the access URL can see balances and transactions, never move money.
// The access URL is kept in Script Properties, which only people with edit
// access to this sheet can reach.

var SFIN_PROP = 'simplefin_access_url';
var SFIN_WINDOW_DAYS = 45; // the Bridge warns above 45 days per request
var SFIN_MAX_BACK_DAYS = 89;

function httpFetch(url, opts) {
  if (typeof INARI_HTTP_OVERRIDE === 'function') return INARI_HTTP_OVERRIDE(url, opts || {});
  var params = { muteHttpExceptions: true, followRedirects: true };
  for (var k in (opts || {})) params[k] = opts[k];
  var res = UrlFetchApp.fetch(url, params);
  return { status: res.getResponseCode(), text: res.getContentText() };
}

function b64decode(s) {
  var t = String(s).replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  while (t.length % 4) t += '=';
  return Utilities.newBlob(Utilities.base64Decode(t)).getDataAsString();
}
function b64encode(s) {
  return Utilities.base64Encode(s);
}

// Apps Script has no URL class and UrlFetchApp ignores credentials in a URL,
// so split "https://user:pass@host/path" into a base URL and an auth header.
function splitAccessUrl(raw) {
  var m = String(raw || '').trim().match(/^https:\/\/([^:@\/]+):([^@\/]+)@(.+?)\/?$/);
  if (!m) throw new Error('The SimpleFIN access link is not in the expected https://user:pass@host form.');
  return {
    base: 'https://' + m[3],
    headers: { Authorization: 'Basic ' + b64encode(decodeURIComponent(m[1]) + ':' + decodeURIComponent(m[2])) },
  };
}

// A setup token is base64 of a one-time claim URL. POSTing to it returns
// the long-lived access URL. Each token works once.
function claimSetupToken(token) {
  var claimUrl;
  try {
    claimUrl = b64decode(token).trim();
  } catch (e) {
    throw new Error("That doesn't look like a SimpleFIN setup token. Copy the whole token from bridge.simplefin.org.");
  }
  if (!/^https:\/\//.test(claimUrl)) throw new Error("That doesn't look like a SimpleFIN setup token. Copy the whole token from bridge.simplefin.org.");
  var res = httpFetch(claimUrl, { method: 'post', payload: '' });
  if (res.status === 403) throw new Error('SimpleFIN says this token was already used. Create a new setup token at bridge.simplefin.org.');
  if (res.status < 200 || res.status >= 300) throw new Error('SimpleFIN claim failed (HTTP ' + res.status + ').');
  var access = String(res.text).trim();
  splitAccessUrl(access); // validates
  return access;
}

function sfinAccessUrl() {
  if (typeof INARI_SFIN_URL_OVERRIDE === 'string') return INARI_SFIN_URL_OVERRIDE;
  return PropertiesService.getScriptProperties().getProperty(SFIN_PROP) || '';
}

// Request windows covering startYmd..todayYmd, each at most 45 days.
function sfinWindows(startYmd, todayYmd) {
  var earliest = addDays(todayYmd, -SFIN_MAX_BACK_DAYS);
  if (startYmd < earliest) startYmd = earliest;
  var out = [];
  for (var s = startYmd; s <= todayYmd; s = addDays(s, SFIN_WINDOW_DAYS)) {
    var e = addDays(s, SFIN_WINDOW_DAYS);
    if (e > addDays(todayYmd, 1)) e = addDays(todayYmd, 1);
    out.push([s, e]);
  }
  return out;
}

function ymdToEpoch(ymd) {
  return Math.floor(Date.parse(ymd + 'T00:00:00Z') / 1000);
}

// Returns {accounts: [...], errors: [...]}, transactions merged per account
// across windows. balancesOnly skips transactions entirely.
function sfinFetchAccounts(opts) {
  opts = opts || {};
  var raw = sfinAccessUrl();
  if (!raw) throw new Error('No bank connection yet. Use Inari > Connect bank (SimpleFIN) first.');
  var conn = splitAccessUrl(raw);
  var windows = opts.balancesOnly ? [null] : sfinWindows(opts.startYmd, opts.todayYmd);

  var byId = {};
  var order = [];
  var errors = {};
  windows.forEach(function (w) {
    var qs = w ? '?start-date=' + ymdToEpoch(w[0]) + '&end-date=' + ymdToEpoch(w[1]) : '?balances-only=1';
    var res = httpFetch(conn.base + '/accounts' + qs, { method: 'get', headers: conn.headers });
    if (res.status === 403) throw new Error('SimpleFIN refused the saved bank connection (it may have been revoked). Create a new setup token at bridge.simplefin.org and use Inari > Connect bank again.');
    if (res.status === 402) throw new Error('SimpleFIN says the subscription needs attention (payment required). Check your account at bridge.simplefin.org.');
    if (res.status < 200 || res.status >= 300) throw new Error('SimpleFIN request failed (HTTP ' + res.status + ').');
    var body = JSON.parse(res.text);
    (body.errors || []).forEach(function (e) { errors[typeof e === 'string' ? e : (e && e.msg) || JSON.stringify(e)] = true; });
    (body.accounts || []).forEach(function (a) {
      var prev = byId[a.id];
      if (!prev) {
        prev = byId[a.id] = shallowCopy(a);
        prev.transactions = [];
        order.push(a.id);
      } else if ((a['balance-date'] || 0) > (prev['balance-date'] || 0)) {
        prev.balance = a.balance;
        prev['available-balance'] = a['available-balance'];
        prev['balance-date'] = a['balance-date'];
      }
      var seen = {};
      prev.transactions.forEach(function (t) { seen[t.id] = true; });
      (a.transactions || []).forEach(function (t) { if (!seen[t.id]) prev.transactions.push(t); });
    });
  });
  return { accounts: order.map(function (id) { return byId[id]; }), errors: Object.keys(errors) };
}

function shallowCopy(o) {
  var c = {};
  for (var k in o) c[k] = o[k];
  return c;
}

// ---- Store.js ----
// Sheet I/O. Tabs are read as arrays of objects keyed by header, each with
// _row (its 1-based sheet row) so updates can find it again.

var DATE_COLS = {
  Ledger: ['Date'], 'Balances log': ['As of'], Accounts: ['Balance date', 'Promo ends'],
  Bills: ['Next due'], Goals: ['Target date', 'Start date'], Notes: ['Date'], Profile: ['Updated'],
};
// Every string Inari writes is stored as literal text (a leading apostrophe),
// except in date columns. Otherwise Sheets parses bank text the way it parses
// typing: "7-11" becomes a date, "=..." a formula, "2026-12" a month date.

function ss() {
  return SpreadsheetApp.getActiveSpreadsheet();
}
function sheetTz() {
  return ss().getSpreadsheetTimeZone() || Session.getScriptTimeZone();
}
function tab(name) {
  var sh = ss().getSheetByName(name);
  if (!sh) throw new Error('The "' + name + '" tab is missing. Run Inari > Repair sheet.');
  return sh;
}

function readTable(name) {
  var sh = tab(name);
  var values = sh.getDataRange().getValues();
  if (!values.length) return [];
  var headers = values[0].map(String);
  var dates = DATE_COLS[name] || [];
  var tz = sheetTz();
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var empty = true;
    var o = { _row: i + 1 };
    for (var c = 0; c < headers.length; c++) {
      var h = headers[c];
      if (!h) continue;
      var v = row[c];
      if (v !== '' && v !== null) empty = false;
      if (typeof v === 'string' && v.charAt(0) === "'") v = v.slice(1);
      if (dates.indexOf(h) !== -1) v = toYmd(v, tz);
      else if (Object.prototype.toString.call(v) === '[object Date]' && (h === 'Month')) v = formatYmd(v, tz).slice(0, 7);
      o[h] = v;
    }
    if (!empty) out.push(o);
  }
  return out;
}

function headersOf(name) {
  var sh = tab(name);
  return sh.getRange(1, 1, 1, Math.max(1, sh.getLastColumn())).getValues()[0].map(String);
}

function toCell(name, header, v) {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'string' && (DATE_COLS[name] || []).indexOf(header) === -1) return "'" + v;
  return v;
}

// New tabs are 1000 x 26. Grow the grid before writing past it.
function ensureSize(sh, rows, cols) {
  if (rows > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), rows - sh.getMaxRows());
  if (cols > sh.getMaxColumns()) sh.insertColumnsAfter(sh.getMaxColumns(), cols - sh.getMaxColumns());
}

function appendObjects(name, objs) {
  if (!objs.length) return;
  var sh = tab(name);
  var headers = headersOf(name);
  var rows = objs.map(function (o) {
    return headers.map(function (h) { return toCell(name, h, o[h]); });
  });
  var start = sh.getLastRow() + 1;
  ensureSize(sh, start + rows.length - 1, headers.length);
  sh.getRange(start, 1, rows.length, headers.length).setValues(rows);
}

function updateRow(name, rowNum, fields) {
  var sh = tab(name);
  var headers = headersOf(name);
  for (var h in fields) {
    var c = headers.indexOf(h);
    if (c === -1) continue;
    sh.getRange(rowNum, c + 1).setValue(toCell(name, h, fields[h]));
  }
}

// ---- Settings ----------------------------------------------------------------

function settingsMap() {
  var map = {};
  readTable(TABS.settings).forEach(function (r) { map[String(r.Setting)] = { value: r.Value, row: r._row }; });
  return map;
}
function getSetting(key) {
  var s = settingsMap()[key];
  return s ? s.value : '';
}
function setSetting(key, value) {
  var s = settingsMap()[key];
  if (s) updateRow(TABS.settings, s.row, { Value: value });
  else appendObjects(TABS.settings, [{ Setting: key, Value: value, Notes: '' }]);
}

function recipients() {
  var list = String(getSetting('report_recipients') || '').split(/[,;\s]+/).filter(function (e) { return /@/.test(e); });
  if (!list.length) {
    var me = Session.getEffectiveUser().getEmail();
    if (me) list.push(me);
  }
  return list;
}

function addNote(note, source) {
  appendObjects(TABS.notes, [{ Date: formatYmd(new Date(), sheetTz()), Who: 'Inari', Note: note, Source: source || '' }]);
}

// ---- Sync.js ----
// Daily bank sync: SimpleFIN -> Ledger, Accounts balances, month-end
// Balances log snapshot. planSync/planSnapshot are pure (tested in Node);
// runSync does the I/O.

var ROUTINE_REFRESH_DAYS = 14; // routine syncs re-read 2 weeks; Source IDs make it idempotent

function guessKind(feedAcct) {
  var name = String((feedAcct.name || '') + ' ' + ((feedAcct.org && feedAcct.org.name) || '')).toLowerCase();
  var bal = Number(feedAcct.balance);
  if (/mortgage|home loan|heloc/.test(name)) return 'Mortgage';
  if (/loan|auto|vehicle|student/.test(name)) return 'Loan';
  if (/401k|401\(k\)|403b|\bira\b|roth|pension|retire/.test(name)) return 'Retirement';
  if (/brokerage|invest|individual|trading/.test(name)) return 'Investment';
  if (/saving|money market|hysa/.test(name)) return 'Savings';
  if (/card|visa|mastercard|amex|express|discover|credit/.test(name) || bal < 0) return 'Credit card';
  return 'Checking';
}

function feedAccountLabel(a) {
  var inst = (a.org && (a.org.name || a.org.domain)) || 'Bank';
  return (inst + ' ' + (a.name || '')).replace(/\s+/g, ' ').trim();
}

// For the Balance column: debts are stored as the positive amount owed.
function normalizedBalance(kind, feedBalance) {
  var b = round2(Number(feedBalance));
  if (isNaN(b)) return '';
  return isDebtKind(kind) ? Math.abs(b) : b;
}

// input: {feed: {accounts, errors}, accounts: Accounts rows, existingIds: {sourceId:true},
//         rules: Rules rows, lastSynced: {feedId: ymd}, today, tz}
function planSync(input) {
  var tz = input.tz || 'UTC';
  var byFeedId = {};
  input.accounts.forEach(function (r) {
    var id = String(r['SimpleFIN ID'] || '').trim();
    if (id) byFeedId[id] = r;
  });
  var existing = input.existingIds || {};
  var out = { newAccounts: [], accountUpdates: [], ledgerRows: [], perAccount: [], needsSorting: 0, largeCharges: [], errors: input.feed.errors || [], syncedIds: [] };

  input.feed.accounts.forEach(function (a) {
    var row = byFeedId[a.id];
    var balDate = a['balance-date'] ? ymdFromEpoch(a['balance-date'], tz) : input.today;
    if (!row) {
      var kind = guessKind(a);
      out.newAccounts.push({
        Account: feedAccountLabel(a), Owner: '', Kind: kind, Institution: (a.org && a.org.name) || '',
        Sync: 'Pending review', 'SimpleFIN ID': a.id, Balance: normalizedBalance(kind, a.balance), 'Balance date': balDate,
        Notes: 'New from the bank feed. Confirm the name, owner and kind, then set Sync.',
      });
      out.perAccount.push({ account: feedAccountLabel(a), status: 'new, pending review' });
      return;
    }
    var mode = row.Sync || 'Pending review';
    if (mode === 'Ignore') return;
    out.accountUpdates.push({ _row: row._row, Balance: normalizedBalance(row.Kind, a.balance), 'Balance date': balDate });
    if (mode !== 'Transactions') {
      out.perAccount.push({ account: row.Account, status: mode === 'Balance only' ? 'balance updated' : mode });
      return;
    }
    var added = 0, dup = 0;
    (a.transactions || []).forEach(function (t) {
      if (t.pending) return;
      var sourceId = a.id + ':' + t.id;
      if (existing[sourceId]) { dup++; return; }
      var amount = round2(Number(t.amount));
      if (isNaN(amount)) return;
      var description = String(t.description || t.payee || t.memo || '').replace(/\s+/g, ' ').trim();
      if (!description) return;
      var date = ymdFromEpoch(Number(t.transacted_at || t.posted), tz);
      var merchant = cleanMerchant(t.payee || description) || cleanMerchant(description);
      var cat = categorizeTxn({ merchant: merchant, description: description, amount: amount }, input.rules);
      existing[sourceId] = true;
      if (!cat.category && cat.type !== 'Transfer') out.needsSorting++;
      var lr = {
        Date: date, Month: monthOf(date), Account: row.Account, Merchant: merchant, Description: description,
        Amount: amount, Group: cat.group, Category: cat.category, Type: cat.type, Person: row.Owner || '', Notes: '', 'Source ID': sourceId,
      };
      out.ledgerRows.push(lr);
      if (cat.type === 'Expense' && input.largeChargeThreshold && -amount >= input.largeChargeThreshold) out.largeCharges.push(lr);
      added++;
    });
    out.syncedIds.push(a.id);
    out.perAccount.push({ account: row.Account, status: 'synced', added: added, alreadyHad: dup });
  });

  out.ledgerRows.sort(function (x, y) { return x.Date < y.Date ? -1 : x.Date > y.Date ? 1 : 0; });
  return out;
}

// How far back this sync must read: accounts never synced get the full
// backfill, the rest a routine 2-week refresh.
function syncStartDate(accounts, lastSynced, today, backfillDays) {
  var start = addDays(today, -ROUTINE_REFRESH_DAYS);
  accounts.forEach(function (r) {
    var id = String(r['SimpleFIN ID'] || '').trim();
    if (!id || r.Sync !== 'Transactions') return;
    var from = lastSynced[id] ? addDays(lastSynced[id], -ROUTINE_REFRESH_DAYS) : addDays(today, -Math.min(backfillDays || SFIN_MAX_BACK_DAYS, SFIN_MAX_BACK_DAYS));
    if (from < start) start = from;
  });
  return start;
}

// On or after the 1st, record last month's closing balances once.
// Last month's closing balance for every account that doesn't have one yet.
// Normally that's all of them on the first sync of a month. An account that
// arrives later (matched during setup, or added by hand) gets its month-end
// estimated: today's balance with the transactions since month-end taken
// back out. `ledger` only needs Date, Account and Amount.
function planSnapshot(accounts, balancesRows, today, ledger) {
  var month = addMonths(monthOf(today), -1);
  var end = lastDayOfMonth(month);
  var logged = {};
  balancesRows.forEach(function (r) { if (String(r.Month) === month) logged[r.Account] = true; });
  var rows = [];
  accounts.forEach(function (r) {
    if (!r.Account || logged[r.Account] || r.Sync === 'Ignore' || r.Sync === 'Pending review') return;
    var bal = Number(r.Balance);
    if (r.Balance === '' || isNaN(bal)) return;
    var side = isDebtKind(r.Kind) ? 'Debt' : isAssetKind(r.Kind) ? 'Asset' : '';
    if (!side) return;
    var feed = r['SimpleFIN ID'] && r.Sync !== 'Manual';
    var source = feed ? 'Bank feed' : 'Manual';
    var asOf = String(r['Balance date'] || '');
    if (feed && asOf > end && r.Sync === 'Transactions' && ledger) {
      // Undo what posted after month-end. Debts are stored as amounts owed,
      // so a charge (negative) after month-end means less was owed then.
      var since = 0;
      ledger.forEach(function (t) { if (t.Account === r.Account && String(t.Date) > end) since += Number(t.Amount) || 0; });
      bal = side === 'Debt' ? bal + since : bal - since;
      source = 'Estimated from bank feed';
    } else if (feed && asOf > end) {
      source = 'Bank feed, as of ' + asOf;
    }
    rows.push({ Month: month, 'As of': end, Account: r.Account, Kind: r.Kind, Side: side, Balance: round2(bal), Source: source });
  });
  return rows;
}

// ---- I/O -------------------------------------------------------------------

function runSync(opts) {
  opts = opts || {};
  if (getSetting('archive') === 'Yes') return { skipped: 'archived copy' };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return { skipped: 'another sync is running' };
  try {
    var tz = sheetTz();
    var today = formatYmd(new Date(), tz);
    var props = PropertiesService.getScriptProperties();
    var lastSynced = JSON.parse(props.getProperty('last_synced') || '{}');
    var accounts = readTable(TABS.accounts);
    var ledger = readTable(TABS.ledger, { columns: ['Source ID'] });
    var existingIds = {};
    ledger.forEach(function (r) { if (r['Source ID']) existingIds[r['Source ID']] = true; });

    var feed = sfinFetchAccounts({ startYmd: syncStartDate(accounts, lastSynced, today, Number(getSetting('backfill_days')) || SFIN_MAX_BACK_DAYS), todayYmd: today });
    var plan = planSync({
      feed: feed, accounts: accounts, existingIds: existingIds, rules: readTable(TABS.rules),
      lastSynced: lastSynced, today: today, tz: tz, largeChargeThreshold: Number(getSetting('large_charge_threshold')) || 0,
    });

    if (plan.newAccounts.length) appendObjects(TABS.accounts, plan.newAccounts);
    plan.accountUpdates.forEach(function (u) { updateRow(TABS.accounts, u._row, { Balance: u.Balance, 'Balance date': u['Balance date'] }); });
    if (plan.ledgerRows.length) appendObjects(TABS.ledger, plan.ledgerRows);
    plan.syncedIds.forEach(function (id) { lastSynced[id] = today; });
    props.setProperty('last_synced', JSON.stringify(lastSynced));

    var snap = planSnapshot(readTable(TABS.accounts), readTable(TABS.balances), today, readTable(TABS.ledger));
    if (snap.length) appendObjects(TABS.balances, snap);

    var summary = plan.ledgerRows.length + ' new transactions, ' + plan.needsSorting + ' need sorting' +
      (plan.newAccounts.length ? ', ' + plan.newAccounts.length + ' new accounts to review' : '') +
      (plan.errors.length ? ', bank messages: ' + plan.errors.join(' | ') : '') + (snap.length ? ', month-end balances recorded' : '');
    setSetting('last_sync', new Date());
    setSetting('last_sync_result', summary);
    return { ok: true, summary: summary, plan: plan, snapshot: snap.length };
  } catch (e) {
    setSetting('last_sync', new Date());
    setSetting('last_sync_result', 'FAILED: ' + e.message);
    throw e;
  } finally {
    lock.releaseLock();
  }
}

// ---- Update.js ----
// Runs inside the NEW code right after the shell installs a release, in the
// same click. Throwing makes the shell switch back to the previous code.

function afterUpdate(fromVersion) {
  setupSheet(); // adds any new tabs or columns, never deletes data
  if (isAutomationOwner()) installTriggers(); // re-arm under the same person only
  var r = sfinAccessUrl() ? runSync() : { summary: 'no bank connection yet' };
  if (r && r.ok === false && r.error) throw new Error('test sync failed: ' + r.error);
  setSetting('script_version', INARI_VERSION);
  addNote((fromVersion ? 'Updated Inari from ' + fromVersion + ' to ' + INARI_VERSION : 'Installed Inari ' + INARI_VERSION) +
    '. Test sync: ' + (r.summary || r.skipped || 'ok'), 'update');
  return { version: INARI_VERSION, sync: r.summary || r.skipped || 'ok' };
}

// ---- Util.js ----
// Pure helpers. No Google services here, so tests can run them in Node.
// Dates move around as 'YYYY-MM-DD' strings; months as 'YYYY-MM'.

function round2(n) {
  return Math.round(Number(n) * 100) / 100;
}

function ymdFromEpoch(epochSec, tz) {
  return formatYmd(new Date(Number(epochSec) * 1000), tz);
}

function formatYmd(d, tz) {
  if (typeof Utilities !== 'undefined' && Utilities.formatDate) {
    return Utilities.formatDate(d, tz || 'UTC', 'yyyy-MM-dd');
  }
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

// Anything a sheet cell might hold (Date, 'YYYY-MM-DD', '12/3/2026') to 'YYYY-MM-DD'.
function toYmd(v, tz) {
  if (!v) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v.getTime()) ? '' : formatYmd(v, tz);
  var s = String(v).trim();
  var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return m[3] + '-' + pad2(m[1]) + '-' + pad2(m[2]);
  return '';
}

function pad2(n) {
  n = String(n);
  return n.length < 2 ? '0' + n : n;
}

function addDays(ymd, n) {
  var d = new Date(Date.parse(ymd + 'T12:00:00Z') + n * 864e5);
  return d.toISOString().slice(0, 10);
}

function daysBetween(a, b) {
  return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
}

function monthOf(ymd) {
  return String(ymd).slice(0, 7);
}

function addMonths(month, n) {
  var y = Number(month.slice(0, 4));
  var m = Number(month.slice(5, 7)) - 1 + n;
  y += Math.floor(m / 12);
  m = ((m % 12) + 12) % 12;
  return y + '-' + pad2(m + 1);
}

function lastDayOfMonth(month) {
  var y = Number(month.slice(0, 4));
  var m = Number(month.slice(5, 7));
  var d = new Date(Date.UTC(y, m, 0));
  return d.toISOString().slice(0, 10);
}

function monthsRange(fromMonth, toMonth) {
  var out = [];
  for (var m = fromMonth; m <= toMonth; m = addMonths(m, 1)) out.push(m);
  return out;
}

function monthLabel(month) {
  var names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return names[Number(month.slice(5, 7)) - 1] + ' ' + month.slice(0, 4);
}

function money(n, opts) {
  n = Number(n) || 0;
  var neg = n < 0;
  var abs = Math.abs(n);
  var cents = opts && opts.cents;
  var s = abs.toFixed(cents ? 2 : 0).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (neg ? '-$' : '$') + s;
}

function pct(n) {
  if (n === null || n === undefined || isNaN(n)) return '-';
  return Math.round(n * 100) + '%';
}

function escapeHtml(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Bank descriptions to a short, stable merchant name:
// "PURCHASE AUTHORIZED ON 10/09 SQ *BLUE BOTTLE 8473629 OAKLAND CA" -> "BLUE BOTTLE OAKLAND CA"
function cleanMerchant(desc) {
  return String(desc || '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .replace(/\b(PURCHASE AUTHORIZED ON|RECURRING PAYMENT AUTHORIZED ON|POS PURCHASE|DEBIT CARD PURCHASE|PURCHASE|AUTHO\w*)\b/g, ' ')
    .replace(/\b\d{2}\/\d{2}(\/\d{2,4})?\b/g, ' ')
    .trim()
    .replace(/^(RECURRING PAYMENT|RECURRING|SEQ|INTL ON|SQ \*|TST\* ?|SP |PY \*|CK\*|IN \*|PP\*|PAYPAL \*|DD \*|SQU\*)\s+/, '')
    .replace(/^(SQ \*|TST\* ?|SP |PY \*|CK\*|IN \*|PP\*|PAYPAL \*|DD \*|SQU\*)\s*/, '')
    .replace(/\b[A-Z0-9]*\d[A-Z0-9]{5,}\b/g, ' ')
    .replace(/#\s*\d+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 4)
    .join(' ');
}

function semverGreater(a, b) {
  var pa = String(a || '0').replace(/^v/, '').split('.').map(Number);
  var pb = String(b || '0').replace(/^v/, '').split('.').map(Number);
  for (var i = 0; i < 3; i++) {
    var x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}

// ---- Views.js ----
// The three formula views. Nobody types in these tabs: Inari lays them out
// and every number is a formula over the Ledger or the Balances log, so the
// tab count never grows. A new month is just a new column.

// Ledger columns: A Date, B Month, C Account, D Merchant, E Description,
// F Amount, G Group, H Category, I Type.
// Balances log: A Month, B As of, C Account, D Kind, E Side, F Balance.

var MONEY_FMT = '$#,##0;-$#,##0';

// Month headers are text ("2026-12"). Formulas match on real dates, never on
// that text, so a criterion can't be misread as a date.
// First day of the month in a month cell. Inari writes months as text
// ("2026-11"), but picking one from the Month view dropdown makes Sheets
// store a date, so accept both.
function monthStart(ref) {
  return 'IF(ISNUMBER(' + ref + '),DATE(YEAR(' + ref + '),MONTH(' + ref + '),1),DATEVALUE(' + ref + '&"-01"))';
}
function ledgerMonth(ref) {
  return 'Ledger!$A:$A,">="&' + monthStart(ref) + ',Ledger!$A:$A,"<"&EDATE(' + monthStart(ref) + ',1)';
}
function balancesMonth(ref) {
  return "'Balances log'!$B:$B,EOMONTH(" + monthStart(ref) + ',0)';
}

function rebuildViews() {
  rebuildPnl();
  rebuildBalanceSheet();
  rebuildMonthView();
}

// Drops leading months before the Ledger's first transaction, so a new
// household doesn't see a year of empty columns.
function trimToData(months, ledger) {
  var first = '';
  ledger.forEach(function (r) { var m = String(r.Month || ''); if (m && (!first || m < first)) first = m; });
  if (!first) return months.slice(-1);
  var out = months.filter(function (m) { return m >= first; });
  return out.length ? out : months.slice(-1);
}

function viewMonths() {
  var tz = sheetTz();
  var cur = formatYmd(new Date(), tz).slice(0, 7);
  return monthsRange(String(Number(cur.slice(0, 4)) - 1) + '-01', cur);
}

function resetView(name, rows, cols) {
  var sh = ss().getSheetByName(name) || ss().insertSheet(name);
  sh.clear();
  sh.clearConditionalFormatRules();
  sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns()).clearDataValidations();
  sh.setFrozenRows(0);
  sh.setFrozenColumns(0);
  ensureSize(sh, rows || 1, cols || 1);
  return sh;
}

function colLetter(n) {
  var s = '';
  while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

// Rows for the P&L, as pure data, so the layout can be tested.
function pnlLayout(categories) {
  var income = categories.filter(function (c) { return c.Group === 'Income'; });
  var rows = [{ kind: 'section', label: 'INCOME' }];
  income.forEach(function (c) { rows.push({ kind: 'income', group: 'Income', category: c.Category, plan: c['Monthly plan'] }); });
  rows.push({ kind: 'income-uncategorized', label: 'Income not sorted yet' });
  rows.push({ kind: 'total-income', label: 'Total income' });
  rows.push({ kind: 'section', label: 'SPENDING' });
  GROUPS.filter(function (g) { return g !== 'Income'; }).forEach(function (g) {
    var cats = categories.filter(function (c) { return c.Group === g; });
    if (!cats.length) return;
    cats.forEach(function (c) { rows.push({ kind: 'expense', group: g, category: c.Category, plan: c['Monthly plan'] }); });
    rows.push({ kind: 'group-total', group: g, label: g + ' total', count: cats.length });
  });
  rows.push({ kind: 'uncategorized', label: 'Not sorted yet' });
  rows.push({ kind: 'total-spending', label: 'Total spending' });
  rows.push({ kind: 'net', label: 'Net savings' });
  rows.push({ kind: 'rate', label: 'Savings rate' });
  return rows;
}

function rebuildPnl() {
  var months = trimToData(viewMonths(), readTable(TABS.ledger));
  var cats = readTable(TABS.categories).filter(function (c) { return c.Group && c.Category; });
  var layout = pnlLayout(cats);
  var sh = resetView(TABS.pnl, layout.length + 10, months.length + 3);
  var first = 4; // first month column (D)
  sh.getRange(1, 1).setValue('P&L by month').setFontWeight('bold').setFontSize(14);
  sh.getRange(2, 1).setValue('Every number is a formula over the Ledger. Inari rebuilds this tab; edit Categories or the Ledger instead.').setFontColor('#666666');
  var header = ['Group', 'Category', 'Plan / mo'].concat(months.map(function (m) { return "'" + m; }));
  sh.getRange(3, 1, 1, header.length).setValues([header]).setFontWeight('bold').setBackground('#eef2f0');

  var r = 4;
  var incomeRows = [], groupTotalRows = [], uncatRow = 0, totalIncomeRow = 0, totalSpendRow = 0, netRow = 0;
  var grid = [];
  layout.forEach(function (row) {
    var line = [];
    var mcells = months.map(function (m, i) {
      var col = colLetter(first + i);
      var M = col + '$3';
      switch (row.kind) {
        case 'income': return '=SUMIFS(Ledger!$F:$F,' + ledgerMonth(M) + ',Ledger!$H:$H,$B' + r + ',Ledger!$I:$I,"Income")';
        case 'expense': return '=-SUMIFS(Ledger!$F:$F,' + ledgerMonth(M) + ',Ledger!$G:$G,$A' + r + ',Ledger!$H:$H,$B' + r + ',Ledger!$I:$I,"Expense")';
        case 'group-total': return '=SUM(' + col + (r - row.count) + ':' + col + (r - 1) + ')';
        case 'uncategorized': return '=-SUMIFS(Ledger!$F:$F,' + ledgerMonth(M) + ',Ledger!$H:$H,"",Ledger!$I:$I,"Expense")';
        case 'income-uncategorized': return '=SUMIFS(Ledger!$F:$F,' + ledgerMonth(M) + ',Ledger!$H:$H,"",Ledger!$I:$I,"Income")';
        // Totals come straight from the Ledger, so they match it even if a
        // category is missing from the Categories tab.
        case 'total-income': return '=SUMIFS(Ledger!$F:$F,' + ledgerMonth(M) + ',Ledger!$I:$I,"Income")';
        case 'total-spending': return '=-SUMIFS(Ledger!$F:$F,' + ledgerMonth(M) + ',Ledger!$I:$I,"Expense")';
        case 'net': return '=' + col + totalIncomeRow + '-' + col + totalSpendRow;
        case 'rate': return '=IF(' + col + totalIncomeRow + '=0,"",' + col + netRow + '/' + col + totalIncomeRow + ')';
        default: return '';
      }
    });
    if (row.kind === 'income' || row.kind === 'expense') line = [row.group, row.category, row.plan === '' ? '' : Number(row.plan) || ''];
    else if (row.kind === 'section') line = [row.label, '', ''];
    else line = [row.label, '', ''];
    grid.push(line.concat(mcells));
    if (row.kind === 'income') incomeRows.push(r);
    if (row.kind === 'group-total') groupTotalRows.push(r);
    if (row.kind === 'uncategorized') uncatRow = r;
    if (row.kind === 'total-income') totalIncomeRow = r;
    if (row.kind === 'total-spending') totalSpendRow = r;
    if (row.kind === 'net') netRow = r;
    row._r = r;
    r++;
  });
  sh.getRange(4, 1, grid.length, header.length).setValues(grid);
  sh.getRange(4, 3, grid.length, header.length - 2).setNumberFormat(MONEY_FMT);
  layout.forEach(function (row) {
    var rng = sh.getRange(row._r, 1, 1, header.length);
    if (row.kind === 'section') rng.setFontWeight('bold').setBackground('#f6f6f6');
    if (/total|net/.test(row.kind)) rng.setFontWeight('bold');
    if (row.kind === 'rate') sh.getRange(row._r, first, 1, months.length).setNumberFormat('0%');
  });
  sh.setFrozenRows(3);
  sh.setFrozenColumns(3);
  sh.autoResizeColumns(1, 3);
}

function rebuildBalanceSheet() {
  var log = readTable(TABS.balances);
  var months = {};
  log.forEach(function (r) { if (r.Month) months[String(r.Month)] = true; });
  var list = Object.keys(months).sort().slice(-24);
  var accountCount = readTable(TABS.accounts).length;
  var sh = resetView(TABS.balanceSheet, accountCount + 20, list.length + 2);
  sh.getRange(1, 1).setValue('Balance Sheet by month-end').setFontWeight('bold').setFontSize(14);
  sh.getRange(2, 1).setValue('Formulas over the Balances log, which Inari fills on the 1st of each month. Home, vehicle and other manual values come from the Accounts tab.').setFontColor('#666666');
  if (!list.length) {
    sh.getRange(4, 1).setValue('No month-end balances yet. The first column appears on the 1st of next month.');
    return;
  }
  var header = ['Account', 'Kind'].concat(list.map(function (m) { return "'" + m; }));
  sh.getRange(3, 1, 1, header.length).setValues([header]).setFontWeight('bold').setBackground('#eef2f0');
  var accounts = readTable(TABS.accounts).filter(function (a) { return a.Account && a.Sync !== 'Ignore' && a.Sync !== 'Pending review'; });
  var assets = accounts.filter(function (a) { return isAssetKind(a.Kind); });
  var debts = accounts.filter(function (a) { return isDebtKind(a.Kind); });
  var grid = [], r = 4;
  var cell = function (i, rowNum) {
    var col = colLetter(3 + i);
    return "=SUMIFS('Balances log'!$F:$F," + balancesMonth(col + '$3') + ",'Balances log'!$C:$C,$A" + rowNum + ')';
  };
  var sideTotal = function (side) {
    return list.map(function (m, i) {
      return "=SUMIFS('Balances log'!$F:$F," + balancesMonth(colLetter(3 + i) + '$3') + ",'Balances log'!$E:$E,\"" + side + '")';
    });
  };
  grid.push(['ASSETS', ''].concat(list.map(function () { return ''; }))); r++;
  assets.forEach(function (a) { grid.push([a.Account, a.Kind].concat(list.map(function (m, i) { return cell(i, r); }))); r++; });
  var assetTotal = r;
  grid.push(['Total assets', ''].concat(sideTotal('Asset'))); r++;
  grid.push(['DEBTS', ''].concat(list.map(function () { return ''; }))); r++;
  debts.forEach(function (a) { grid.push([a.Account, a.Kind].concat(list.map(function (m, i) { return cell(i, r); }))); r++; });
  var debtTotal = r;
  grid.push(['Total debts', ''].concat(sideTotal('Debt'))); r++;
  grid.push(['Net worth', ''].concat(list.map(function (m, i) { var c = colLetter(3 + i); return '=' + c + assetTotal + '-' + c + debtTotal; })));
  sh.getRange(4, 1, grid.length, header.length).setValues(grid);
  sh.getRange(4, 3, grid.length, list.length).setNumberFormat(MONEY_FMT);
  [4, assetTotal, assetTotal + 1, debtTotal, 4 + grid.length - 1].forEach(function (row) { sh.getRange(row, 1, 1, header.length).setFontWeight('bold'); });
  sh.setFrozenRows(3);
  sh.setFrozenColumns(2);
  sh.autoResizeColumns(1, 2);
}

function rebuildMonthView() {
  var months = trimToData(viewMonths(), readTable(TABS.ledger));
  var sh = resetView(TABS.monthView, 60, 6);
  var cur = months[months.length - 1];
  sh.getRange(1, 1).setValue('Month view').setFontWeight('bold').setFontSize(14);
  sh.getRange(2, 1).setValue('Month:');
  sh.getRange(2, 2).setValue("'" + cur)
    .setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(months.slice().reverse(), true).build())
    .setBackground('#fff6d6').setFontWeight('bold');
  sh.getRange(2, 3).setValue('← pick any month').setFontColor('#666666');
  var L = function (col) { return 'Ledger!$' + col + ':$' + col; };
  var M = ledgerMonth('$B$2');
  var rows = [
    ['Income', '=SUMIFS(' + L('F') + ',' + M + ',' + L('I') + ',"Income")'],
    ['Spending', '=-SUMIFS(' + L('F') + ',' + M + ',' + L('I') + ',"Expense")'],
    ['Net savings', '=B4-B5'],
    ['Savings rate', '=IF(B4=0,"",B6/B4)'],
  ];
  sh.getRange(4, 1, rows.length, 2).setValues(rows);
  sh.getRange(4, 2, 3, 1).setNumberFormat(MONEY_FMT);
  sh.getRange(7, 2).setNumberFormat('0%');
  sh.getRange(4, 1, 4, 1).setFontWeight('bold');

  sh.getRange(9, 1, 1, 4).setValues([['Spending by group', 'Plan', 'Actual', 'Left in plan']]).setFontWeight('bold').setBackground('#eef2f0');
  var groups = GROUPS.filter(function (g) { return g !== 'Income'; });
  var grid = groups.map(function (g, i) {
    var r = 10 + i;
    return [g, '=SUMIFS(Categories!$C:$C,Categories!$A:$A,$A' + r + ')',
      '=-SUMIFS(' + L('F') + ',' + M + ',' + L('G') + ',$A' + r + ',' + L('I') + ',"Expense")', '=B' + r + '-C' + r];
  });
  var nr = 10 + groups.length;
  grid.push(['Not sorted yet', '', '=-SUMIFS(' + L('F') + ',' + M + ',' + L('H') + ',"",' + L('I') + ',"Expense")', '']);
  sh.getRange(10, 1, grid.length, 4).setValues(grid);
  sh.getRange(10, 2, grid.length, 3).setNumberFormat(MONEY_FMT);
  var over = SpreadsheetApp.newConditionalFormatRule().whenNumberLessThan(0).setFontColor('#b3261e')
    .setRanges([sh.getRange(10, 4, groups.length, 1)]).build();
  sh.setConditionalFormatRules([over]);

  var nw = nr + 2;
  var B = function (col) { return "'Balances log'!$" + col + ':$' + col; };
  sh.getRange(nw, 1, 1, 2).setValues([['Net worth (month-end)', '']]).setFontWeight('bold').setBackground('#eef2f0');
  sh.getRange(nw + 1, 1, 3, 2).setValues([
    ['Assets', '=SUMIFS(' + B('F') + ',' + balancesMonth('$B$2') + ',' + B('E') + ',"Asset")'],
    ['Debts', '=SUMIFS(' + B('F') + ',' + balancesMonth('$B$2') + ',' + B('E') + ',"Debt")'],
    ['Net worth', '=B' + (nw + 1) + '-B' + (nw + 2)],
  ]);
  sh.getRange(nw + 1, 2, 3, 1).setNumberFormat(MONEY_FMT);
  sh.getRange(nw + 4, 1).setValue('Month-end balances are recorded on the 1st of the following month.').setFontColor('#666666');

  var g = nw + 6;
  sh.getRange(g, 1, 1, 4).setValues([['Goals', 'Current', 'Progress', 'Status']]).setFontWeight('bold').setBackground('#eef2f0');
  sh.getRange(g + 1, 1).setFormula('=IFERROR(FILTER({Goals!A2:A,Goals!J2:J,Goals!K2:K,Goals!L2:L},Goals!A2:A<>""),"No goals yet")');
  sh.getRange(g + 1, 2, 20, 1).setNumberFormat(MONEY_FMT);
  sh.getRange(g + 1, 3, 20, 1).setNumberFormat('0%');
  sh.setColumnWidth(1, 220);
  sh.setColumnWidths(2, 3, 120);
}

// ---- exports ----
var MENU_HANDLERS = {
  addDays: addDays,
  addMonths: addMonths,
  addNote: addNote,
  afterUpdate: afterUpdate,
  alertUi: alertUi,
  appendObjects: appendObjects,
  autoSortedThisWeek: autoSortedThisWeek,
  automationOwner: automationOwner,
  b64decode: b64decode,
  b64encode: b64encode,
  balancesMonth: balancesMonth,
  byGroup: byGroup,
  categorizeTxn: categorizeTxn,
  claimSetupToken: claimSetupToken,
  cleanMerchant: cleanMerchant,
  closeYear: closeYear,
  colLetter: colLetter,
  computeAlerts: computeAlerts,
  computeGoal: computeGoal,
  computeMonthly: computeMonthly,
  computeWeekly: computeWeekly,
  computeYear: computeYear,
  dailyJob: dailyJob,
  daysBetween: daysBetween,
  daysInMonth: daysInMonth,
  ensureSize: ensureSize,
  escapeHtml: escapeHtml,
  expenseRows: expenseRows,
  feedAccountLabel: feedAccountLabel,
  findNewRecurring: findNewRecurring,
  formatDataTabs: formatDataTabs,
  formatYmd: formatYmd,
  getSetting: getSetting,
  goalAccountBalance: goalAccountBalance,
  guessKind: guessKind,
  headersOf: headersOf,
  htmlTable: htmlTable,
  httpFetch: httpFetch,
  inMonth: inMonth,
  incomeOf: incomeOf,
  installTriggers: installTriggers,
  isArchive: isArchive,
  isAssetKind: isAssetKind,
  isAutomationOwner: isAutomationOwner,
  isDebtKind: isDebtKind,
  lastDayOfMonth: lastDayOfMonth,
  ledgerMonth: ledgerMonth,
  listRule: listRule,
  loadReportData: loadReportData,
  me: me,
  menuCloseYear: menuCloseYear,
  menuConnectBank: menuConnectBank,
  menuInstallTriggers: menuInstallTriggers,
  menuRefreshViews: menuRefreshViews,
  menuRemoveTriggers: menuRemoveTriggers,
  menuRepair: menuRepair,
  menuSendMonthly: menuSendMonthly,
  menuSendWeekly: menuSendWeekly,
  menuSyncNow: menuSyncNow,
  money: money,
  monthLabel: monthLabel,
  monthOf: monthOf,
  monthStart: monthStart,
  monthlyJob: monthlyJob,
  monthsBetween: monthsBetween,
  monthsRange: monthsRange,
  normalizedBalance: normalizedBalance,
  onOpen: onOpen,
  pad2: pad2,
  pct: pct,
  planSnapshot: planSnapshot,
  planSync: planSync,
  plansByGroup: plansByGroup,
  pnlLayout: pnlLayout,
  progressBar: progressBar,
  readTable: readTable,
  rebuildBalanceSheet: rebuildBalanceSheet,
  rebuildMonthView: rebuildMonthView,
  rebuildPnl: rebuildPnl,
  rebuildViews: rebuildViews,
  recipients: recipients,
  refreshGoals: refreshGoals,
  removeMyTriggers: removeMyTriggers,
  renderMonthly: renderMonthly,
  renderWeekly: renderWeekly,
  renderYear: renderYear,
  resetView: resetView,
  round2: round2,
  runMenu: runMenu,
  runSync: runSync,
  semverGreater: semverGreater,
  sendAlerts: sendAlerts,
  sendMail: sendMail,
  sendMonthlyReport: sendMonthlyReport,
  sendWeeklyReport: sendWeeklyReport,
  sendYearEndReport: sendYearEndReport,
  setSetting: setSetting,
  settingsMap: settingsMap,
  setupSheet: setupSheet,
  sfinAccessUrl: sfinAccessUrl,
  sfinFetchAccounts: sfinFetchAccounts,
  sfinWindows: sfinWindows,
  shallowCopy: shallowCopy,
  sheetTz: sheetTz,
  spendOf: spendOf,
  splitAccessUrl: splitAccessUrl,
  ss: ss,
  syncAndFollowUp: syncAndFollowUp,
  syncStartDate: syncStartDate,
  tab: tab,
  toCell: toCell,
  toYmd: toYmd,
  trimToData: trimToData,
  upcomingPayments: upcomingPayments,
  updateRow: updateRow,
  viewMonths: viewMonths,
  weeklyJob: weeklyJob,
  wrapEmail: wrapEmail,
  ymdFromEpoch: ymdFromEpoch,
  ymdToEpoch: ymdToEpoch,
};
var __exports = {};
for (var __k in MENU_HANDLERS) __exports[__k] = MENU_HANDLERS[__k];
__exports.INARI_VERSION = INARI_VERSION;
return __exports;
