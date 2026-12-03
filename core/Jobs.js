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
