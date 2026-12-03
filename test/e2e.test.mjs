// End to end against the fake Google services: setup -> connect -> review
// accounts -> backfill -> reports -> automation -> year close -> update.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './harness.mjs';
import { makeFakes } from './fakes.mjs';
import { readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync(new URL('../apps-script/appsscript.json', import.meta.url), 'utf8'));

const DAY = 86400;
const now = Math.floor(Date.now() / 1000);
const ago = (d) => now - d * DAY;

function feed() {
  return {
    errors: [],
    accounts: [
      { id: 'CHK', name: 'Everyday Checking', org: { name: 'Bank A' }, balance: '4200.00', 'balance-date': now,
        transactions: [
          { id: 'p1', posted: ago(40), amount: '5000', description: 'ACME CORP PAYROLL' },
          { id: 'g1', posted: ago(30), amount: '-120.50', description: 'PURCHASE AUTHORIZED ON 11/01 SAFEWAY #1234' },
          { id: 'm1', posted: ago(3), amount: '-64.00', description: 'MYSTERY MERCHANT LLC' },
          { id: 's1', posted: ago(3), amount: '-8.15', description: '7-11' },
          { id: 'f1', posted: ago(3), amount: '-1.00', description: '=HYPERLINK("x")' },
          { id: 'cp', posted: ago(2), amount: '-800.00', description: 'CHASE CREDIT CRD AUTOPAY' },
        ] },
      { id: 'CARD', name: 'Freedom Visa', org: { name: 'Bank B' }, balance: '-950.25', 'balance-date': now,
        transactions: [
          { id: 'c1', posted: ago(5), amount: '-15.99', description: 'NETFLIX.COM' },
          { id: 'c2', posted: ago(2), amount: '800.00', description: 'PAYMENT THANK YOU' },
        ] },
      { id: 'AUTO', name: 'Auto Loan', org: { name: 'CU' }, balance: '-14000', 'balance-date': now,
        transactions: [{ id: 'l1', posted: ago(2), amount: '420', description: 'LOAN PAYMENT' }] },
    ],
  };
}

function setup() {
  const calls = { put: [] };
  const release = { scopes: manifest.oauthScopes };
  const F = makeFakes({
    http: (url, opts) => {
      if (url.startsWith('https://bridge.example/simplefin/accounts')) return { status: 200, text: JSON.stringify(feed()) };
      if (url.endsWith('/main/release/latest.json')) return { status: 200, text: JSON.stringify({ version: '9.9.9', tag: 'v9.9.9', notes: 'Test release', files: ['Config.js', 'appsscript.json'] }) };
      if (url.endsWith('/v9.9.9/apps-script/appsscript.json')) return { status: 200, text: JSON.stringify({ ...manifest, oauthScopes: release.scopes }) };
      if (url.includes('/v9.9.9/apps-script/')) return { status: 200, text: '// new ' + url.split('/').pop() };
      if (url.includes('script.googleapis.com')) {
        if (opts.method === 'get') return { status: 200, text: JSON.stringify({ files: [{ name: 'Config', type: 'SERVER_JS', source: 'var INARI_VERSION = "0.1.0";' }, { name: 'appsscript', type: 'JSON', source: JSON.stringify({ ...manifest, timeZone: 'America/Chicago' }) }] }) };
        calls.put.push(JSON.parse(opts.payload));
        return { status: 200, text: '{}' };
      }
      return { status: 404, text: 'not found: ' + url };
    },
  });
  const I = load(F.globals);
  return { I, F, calls, release };
}

test('full household flow', () => {
  const { I, F, calls, release } = setup();
  const sheet = (n) => F.book.getSheetByName(n);

  // 1. Setup builds every tab, seeds categories and settings.
  I.setupSheet();
  const names = F.book.getSheets().map((s) => s.getName());
  for (const t of Object.values(plainTabs(I))) assert.ok(names.includes(t), 'missing tab ' + t);
  assert.equal(names[0], 'Month view');
  assert.ok(!names.includes('Sheet1'));
  assert.equal(I.readTable('Categories').length, I.DEFAULT_CATEGORIES.length);
  assert.equal(I.getSetting('script_version'), I.INARI_VERSION);
  I.setupSheet(); // idempotent
  assert.equal(I.readTable('Categories').length, I.DEFAULT_CATEGORIES.length);
  assert.equal(I.readTable('Settings').filter((s) => s.Setting === 'alerts').length, 1);

  // 2. Bank connected: accounts arrive as Pending review, no transactions yet.
  F.props.set('simplefin_access_url', 'https://u:p@bridge.example/simplefin');
  let r = I.runSync();
  assert.ok(r.ok);
  let accts = I.readTable('Accounts');
  assert.equal(accts.length, 3);
  assert.ok(accts.every((a) => a.Sync === 'Pending review'));
  assert.equal(I.readTable('Ledger').length, 0);

  // 3. Claude matches accounts (what the plugin does through the Sheets connector).
  const set = (id, fields) => I.updateRow('Accounts', accts.find((a) => a['SimpleFIN ID'] === id)._row, fields);
  set('CHK', { Account: 'Joint checking', Owner: 'Both', Sync: 'Transactions' });
  set('CARD', { Account: 'Freedom (Sam)', Owner: 'Sam', Sync: 'Transactions' });
  set('AUTO', { Account: 'Truck loan', Owner: 'Sam', Kind: 'Loan', Sync: 'Balance only' });
  I.appendObjects('Accounts', [{ Account: 'House', Kind: 'Home', Sync: 'Manual', Balance: 450000 }]);
  I.setSetting('setup_stage', 'Part 1');
  I.setSetting('report_recipients', 'sam@example.com, alex@example.com');

  // 4. Backfill via the daily path: imports, categorizes, sends the Part 2 email.
  r = I.syncAndFollowUp();
  const ledger = I.readTable('Ledger');
  assert.equal(ledger.length, 8);
  assert.ok(ledger.some((x) => x.Description === '7-11'), 'bank text stays text');
  assert.ok(ledger.some((x) => x.Description === '=HYPERLINK("x")'), 'bank text never becomes a formula');
  assert.ok(ledger.every((x) => typeof x.Month === 'string' && /^\d{4}-\d{2}$/.test(x.Month)), 'Month stays text');
  assert.ok(ledger.every((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.Date)));
  assert.equal(ledger.find((x) => x.Merchant === 'NETFLIX.COM').Category, 'Subscriptions');
  assert.equal(ledger.filter((x) => x.Type === 'Transfer').length, 2, 'card payment both sides are transfers');
  assert.equal(I.readTable('Accounts').find((a) => a.Account === 'Freedom (Sam)').Balance, 950.25);
  assert.equal(I.getSetting('setup_stage'), 'Part 2 ready');
  assert.ok(F.mail.some((m) => /Part 2 of setup is ready/.test(m.subject) && m.to === 'sam@example.com,alex@example.com'));

  // 5. Re-sync adds nothing.
  I.runSync();
  assert.equal(I.readTable('Ledger').length, 8);

  // 6. Month-end snapshot exists for last month, including the manual house.
  const bal = I.readTable('Balances log');
  assert.ok(bal.length >= 4);
  assert.ok(bal.some((b) => b.Account === 'House' && b.Source === 'Manual'));
  assert.ok(bal.every((b) => typeof b.Month === 'string'));

  // 7. Views rebuild with text month headers and formulas.
  I.rebuildViews();
  const pnl = sheet('P&L');
  assert.match(String(pnl.get(3, 4)), /^\d{4}-\d{2}$/);
  assert.match(String(pnl.get(5, 4)), /^=SUMIFS\(Ledger!\$F:\$F,Ledger!\$A:\$A,">="&DATEVALUE\(D\$3&"-01"\)/);
  assert.ok(pnl.getMaxColumns() >= 27 || I.viewMonths().length + 3 <= 26, 'P&L grid grows for 24 months');
  assert.match(String(sheet('Balance Sheet').get(3, 3)), /^\d{4}-\d{2}$/);
  assert.match(String(sheet('Month view').get(2, 2)), /^\d{4}-\d{2}$/);

  // 8. Goals and reports.
  I.appendObjects('Goals', [{ Goal: 'Pay off Freedom', Type: 'Debt payoff', Account: 'Freedom (Sam)', 'Starting amount': 1900, 'Target date': '2030-01-01' }]);
  I.refreshGoals();
  assert.ok(Math.abs(I.readTable('Goals')[0].Progress - 949.75 / 1900) < 1e-9);
  F.mail.length = 0;
  I.sendWeeklyReport();
  I.sendMonthlyReport();
  I.sendYearEndReport();
  assert.equal(F.mail.length, 3);
  assert.ok(F.mail.every((m) => m.htmlBody.includes('<table') || m.htmlBody.includes('<p')));
  assert.ok(F.mail[1].htmlBody.includes('Pay off Freedom'));

  // 9. Automation triggers: one owner per household.
  I.installTriggers();
  I.installTriggers();
  assert.deepEqual(F.triggers.map((t) => t.fn).sort(), ['dailyJob', 'monthlyJob', 'weeklyJob']);
  assert.equal(F.props.get('automation_owner'), 'me@example.com');
  assert.ok(F.triggers.every((t) => t.tz === F.book.getSpreadsheetTimeZone()), 'schedules follow the sheet time zone');
  assert.ok(I.isAutomationOwner());

  // 10. Year close archives a full copy and trims old ledger rows.
  I.appendObjects('Ledger', [{ Date: '2020-05-01', Month: '2020-05', Account: 'Joint checking', Merchant: 'OLD', Amount: -1, Type: 'Expense', 'Source ID': 'old' }]);
  const url = I.closeYear('2021-01-01');
  assert.ok(url);
  assert.equal(F.created.length, 1);
  assert.ok(F.created[0].getSheetByName('Ledger'));
  assert.ok(!I.readTable('Ledger').some((x) => x.Merchant === 'OLD'));
  assert.equal(I.readTable('Ledger').length, 8);
  assert.ok(!F.created[0].getSheetByName('Hoja 1'), 'placeholder tab removed whatever its name');
  assert.match(String(F.created[0].getSheetByName('P&L').get(3, 4)), /^\d{4}-\d{2}$/);

  // 11. Update: backup, install, post-update check.
  const u = I.runUpdate();
  assert.equal(u.version, '9.9.9');
  assert.equal(calls.put.length, 1);
  assert.deepEqual(calls.put[0].files.map((f) => [f.name, f.type]), [['Config', 'SERVER_JS'], ['appsscript', 'JSON']]);
  assert.equal(JSON.parse(calls.put[0].files[1].source).timeZone, 'America/Chicago', "household's time zone is kept");
  assert.ok(sheet('_inari_backup').hidden);
  assert.ok(F.triggers.some((t) => t.fn === 'postUpdateCheck'));
  I.postUpdateCheck();
  assert.ok(!F.triggers.some((t) => t.fn === 'postUpdateCheck'));
  assert.ok(I.readTable('Notes').some((n) => /Updated Inari/.test(n.Note)));

  // 12. A failing self-check restores the backup.
  F.props.set('simplefin_access_url', 'not-a-url');
  I.postUpdateCheck();
  assert.equal(calls.put.length, 2);
  assert.equal(calls.put[1].files[0].source, 'var INARI_VERSION = "0.1.0";');
  assert.ok(I.readTable('Notes').some((n) => /failed its self-check/.test(n.Note)));

  // 13. A release that needs a new permission waits for the menu, not a trigger.
  F.props.set('simplefin_access_url', 'https://u:p@bridge.example/simplefin');
  release.scopes = manifest.oauthScopes.concat(['https://www.googleapis.com/auth/drive.file']);
  const before = F.triggers.length;
  const u2 = I.runUpdate();
  assert.ok(u2.needsAuth);
  assert.equal(F.triggers.length, before, 'no post-update trigger when consent is needed');
  assert.equal(F.props.get('update_pending'), 'yes');
});

function plainTabs(I) {
  return JSON.parse(JSON.stringify(I.TABS));
}
