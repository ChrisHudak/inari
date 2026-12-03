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
