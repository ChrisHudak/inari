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
