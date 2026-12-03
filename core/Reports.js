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
