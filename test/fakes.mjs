// A small in-memory stand-in for the Google services Inari uses, enough to
// run setup, sync, views, reports and the updater end to end in Node.
// Mimics the Sheets behaviors that matter: "'" forces text, YYYY-MM-DD
// strings become dates, formulas are stored but not evaluated.

class Range {
  constructor(sheet, r, c, nr, nc) { Object.assign(this, { sheet, r, c, nr, nc }); }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = [];
      for (let j = 0; j < this.nc; j++) row.push(this.sheet.get(this.r + i, this.c + j));
      out.push(row);
    }
    return out;
  }
  setValues(v) {
    if (v.length !== this.nr || v.some((row) => row.length !== this.nc)) throw new Error(`setValues size mismatch: range ${this.nr}x${this.nc}, data ${v.length}x${v[0] && v[0].length}`);
    v.forEach((row, i) => row.forEach((x, j) => this.sheet.set(this.r + i, this.c + j, x)));
    return this;
  }
  setValue(x) { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.sheet.set(this.r + i, this.c + j, x); return this; }
  setFormula(f) { return this.setValue(f); }
  getNumRows() { return this.nr; }
  getNumColumns() { return this.nc; }
  clearContent() { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) this.sheet.cells.delete(`${this.r + i},${this.c + j}`); return this; }
  clearDataValidations() { return this; }
}
for (const m of ['setNumberFormat', 'setFontWeight', 'setBackground', 'setFontSize', 'setFontColor', 'setDataValidation']) Range.prototype[m] = function () { return this; };

class Sheet {
  constructor(book, name) { this.book = book; this.name = name; this.cells = new Map(); this.hidden = false; this.maxRows = 1000; this.maxCols = 26; }
  getName() { return this.name; }
  setName(n) { this.name = n; return this; }
  get(r, c) { const v = this.cells.get(`${r},${c}`); return v === undefined ? '' : v; }
  set(r, c, x) {
    if (r < 1 || c < 1) throw new Error(`bad cell ${r},${c}`);
    if (r > this.maxRows || c > this.maxCols) throw new Error(`Range ${r},${c} is outside the sheet's ${this.maxRows}x${this.maxCols} grid (${this.name})`);
    if (typeof x === 'string' && x.startsWith("'")) x = x.slice(1);
    else if (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)) x = new Date(x + 'T00:00:00Z');
    else if (typeof x === 'string' && /^\d{4}-\d{2}$/.test(x)) throw new Error(`"${x}" would become a date in Sheets; write it as text`);
    else if (typeof x === 'string' && /^\d{1,2}-\d{1,2}$/.test(x)) throw new Error(`"${x}" would become a date in Sheets; write it as text`);
    if (x === '' || x === null || x === undefined) this.cells.delete(`${r},${c}`);
    else this.cells.set(`${r},${c}`, x);
  }
  getLastRow() { let m = 0; for (const k of this.cells.keys()) m = Math.max(m, Number(k.split(',')[0])); return m; }
  getLastColumn() { let m = 0; for (const k of this.cells.keys()) m = Math.max(m, Number(k.split(',')[1])); return m; }
  getMaxRows() { return this.maxRows; }
  getMaxColumns() { return this.maxCols; }
  insertRowsAfter(after, n) { this.maxRows += n; return this; }
  insertColumnsAfter(after, n) { this.maxCols += n; return this; }
  getRange(r, c, nr = 1, nc = 1) {
    if (nr < 1 || nc < 1) throw new Error(`getRange with ${nr} rows x ${nc} cols (Sheets throws on this)`);
    if (r + nr - 1 > this.maxRows || c + nc - 1 > this.maxCols) throw new Error(`getRange(${r},${c},${nr},${nc}) is outside the sheet's ${this.maxRows}x${this.maxCols} grid (${this.name})`);
    return new Range(this, r, c, nr, nc);
  }
  getDataRange() { return new Range(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
  appendRow(row) { const r = this.getLastRow() + 1; row.forEach((x, j) => this.set(r, j + 1, x)); }
  clear() { this.cells.clear(); return this; }
  copyTo(book) { const s = book.insertSheet('Copy of ' + this.name); s.maxRows = this.maxRows; s.maxCols = this.maxCols; for (const [k, v] of this.cells) s.cells.set(k, v); return s; }
  getFormulas() { return []; }
  hideSheet() { this.hidden = true; }
  column(header) {
    const headers = this.getRange(1, 1, 1, Math.max(1, this.getLastColumn())).getValues()[0];
    const c = headers.indexOf(header) + 1;
    const out = [];
    for (let r = 2; r <= this.getLastRow(); r++) out.push(this.get(r, c));
    return out;
  }
}
for (const m of ['setFrozenRows', 'setFrozenColumns', 'clearConditionalFormatRules', 'setConditionalFormatRules', 'autoResizeColumns', 'setColumnWidth', 'setColumnWidths']) Sheet.prototype[m] = function () { return this; };

class Book {
  constructor(name, first = 'Sheet1') { this.name = name; this.sheets = [new Sheet(this, first)]; this.url = 'https://docs.google.com/spreadsheets/d/' + name.length; }
  getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; }
  insertSheet(n) { if (this.getSheetByName(n)) throw new Error('duplicate sheet ' + n); const s = new Sheet(this, n); this.sheets.push(s); return s; }
  getSheets() { return this.sheets.slice(); }
  deleteSheet(s) { this.sheets = this.sheets.filter((x) => x !== s); }
  setActiveSheet(s) { this.active = s; return s; }
  moveActiveSheet(i) { this.sheets = this.sheets.filter((x) => x !== this.active); this.sheets.splice(i - 1, 0, this.active); }
  getSpreadsheetTimeZone() { return 'UTC'; }
  getUrl() { return this.url; }
}

const chain = () => new Proxy({}, { get: (t, k) => (k === 'build' ? () => ({}) : () => chain()) });

export function makeFakes({ http } = {}) {
  const book = new Book('Inari');
  const created = [];
  const props = new Map();
  const mail = [];
  const triggers = [];
  const menus = [];
  const alerts = [];
  const store = {
    getProperty: (k) => (props.has(k) ? props.get(k) : null),
    setProperty: (k, v) => props.set(k, String(v)),
    deleteProperty: (k) => props.delete(k),
  };
  const globals = {
    SpreadsheetApp: {
      getActiveSpreadsheet: () => book,
      create: (n) => { const b = new Book(n, 'Hoja 1'); created.push(b); return b; },
      newDataValidation: chain,
      newConditionalFormatRule: chain,
      getUi: () => ({
        alert: (...a) => { alerts.push(a); return 'YES'; },
        ButtonSet: { OK: 'OK', YES_NO: 'YES_NO' },
        Button: { YES: 'YES' },
        createMenu: (name) => {
          const menu = { name, items: [] };
          const b = {
            addItem: (label, fn) => (menu.items.push([label, fn]), b),
            addSeparator: () => (menu.items.push(null), b),
            addToUi: () => { menus.push(menu); },
          };
          return b;
        },
      }),
    },
    Session: { getScriptTimeZone: () => 'UTC', getEffectiveUser: () => ({ getEmail: () => 'me@example.com' }) },
    PropertiesService: { getScriptProperties: () => store },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    MailApp: { sendEmail: (m) => mail.push(m) },
    Logger: { log: () => {} },
    ScriptApp: {
      getScriptId: () => 'SCRIPT123',
      getOAuthToken: () => 'tok',
      getProjectTriggers: () => triggers.slice(),
      deleteTrigger: (t) => triggers.splice(triggers.indexOf(t), 1),
      WeekDay: { SUNDAY: 'SUNDAY' },
      newTrigger: (fn) => {
        const t = { fn, getHandlerFunction: () => fn };
        const b = new Proxy({}, { get: (_, k) => (k === 'create' ? () => (triggers.push(t), t) : k === 'inTimezone' ? (z) => ((t.tz = z), b) : () => b) });
        return b;
      },
    },
    INARI_HTTP_OVERRIDE: (url, opts) => http(url, opts),
  };
  return { globals, book, created, props, mail, triggers, menus, alerts };
}
