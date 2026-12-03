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
