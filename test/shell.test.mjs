// The sheet's script as households have it: only Shell.js. It downloads the
// release bundle, checks its fingerprint, runs it, updates and rolls back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { loadShell } from './harness.mjs';
import { makeFakes } from './fakes.mjs';
import { buildBundle } from '../scripts/bundle.mjs';

const sha = (t) => createHash('sha256').update(t, 'utf8').digest('hex');
const withVersion = (text, v) => text.replace(/var INARI_VERSION = '[^']*';/, `var INARI_VERSION = '${v}';`);

function setup() {
  const base = buildBundle().text;
  const served = {}; // tag -> bundle text
  const rel = {};
  const publish = (version, text, extra = {}) => {
    served['v' + version] = text;
    Object.assign(rel, { version, tag: 'v' + version, notes: 'Notes for ' + version, bundle: 'release/core.js', sha256: sha(text), minShell: 1 }, extra);
  };
  const fetched = [];
  const F = makeFakes({
    http: (url) => {
      fetched.push(url);
      if (url.startsWith('https://bridge.example/simplefin/accounts')) {
        return { status: 200, text: JSON.stringify({ errors: [], accounts: [{ id: 'CHK', name: 'Checking', org: { name: 'Bank' }, balance: '100', 'balance-date': Math.floor(Date.now() / 1000), transactions: [] }] }) };
      }
      if (url === 'https://raw.githubusercontent.com/ChrisHudak/inari/main/release/latest.json') return { status: 200, text: JSON.stringify(rel) };
      const m = url.match(/^https:\/\/raw\.githubusercontent\.com\/ChrisHudak\/inari\/(v[\d.]+)\/release\/core\.js$/);
      if (m && served[m[1]]) return { status: 200, text: served[m[1]] };
      return { status: 404, text: 'not found: ' + url };
    },
  });
  const S = loadShell(F.globals);
  const fresh = () => { S.__inari = null; }; // each Google run starts with nothing loaded
  return { S, F, base, publish, rel, fetched, fresh };
}

const slot = (F, name) => {
  const sh = F.book.getSheetByName('_inari_code');
  for (let r = 2; r <= 3; r++) if (sh.get(r, 1) === name) return { version: sh.get(r, 2), sha: sh.get(r, 3) };
  return null;
};

test('shell: install, run, update, refuse bad downloads, roll back', () => {
  const { S, F, base, publish, rel, fresh } = setup();
  publish('1.0.0', withVersion(base, '1.0.0'));

  // A sheet with no code offers only the install item; jobs say why they can't run.
  S.onOpen();
  assert.deepEqual(F.menus.at(-1).items.map((i) => i[1]), ['shellMenuInstall', 'shellMenuInstall']);
  assert.throws(() => S.dailyJob(), /no Inari code yet/);

  // Install: downloads, checks, stores hidden, runs the new code's check (which builds the tabs).
  S.shellMenuInstall();
  assert.match(F.alerts.at(-1)[0], /Inari 1\.0\.0 installed/);
  assert.ok(F.book.getSheetByName('_inari_code').hidden);
  assert.deepEqual(slot(F, 'current'), { version: '1.0.0', sha: rel.sha256 });
  assert.ok(F.book.getSheetByName('Ledger'), 'tabs built by the installed code');
  fresh();
  assert.ok(S.inari_().readTable('Notes').some((n) => /^Installed Inari 1\.0\.0\./.test(n.Note)), 'a first install says installed, not updated');

  // A new run loads from the tab and gets the full menu; items dispatch through slots.
  fresh();
  S.onOpen();
  const items = F.menus.at(-1).items.filter(Boolean);
  assert.ok(items.length > 5);
  const refresh = items.find(([label]) => /^Refresh/.test(label))[1];
  assert.match(refresh, /^inariMenu\d+$/);
  fresh();
  S[refresh](); // rebuilds the views without error

  // Connect a bank so updates have something to check.
  F.props.set('simplefin_access_url', 'https://u:p@bridge.example/simplefin');
  fresh();
  S.dailyJob();
  assert.equal(S.inari_().readTable('Accounts').length, 1);

  // Nothing newer: Check for updates says so.
  fresh();
  S.shellMenuCheck();
  assert.match(F.alerts.at(-1)[1], /latest version \(1\.0\.0\)/);

  // Update to 1.1.0 from the menu: old code kept as "previous".
  publish('1.1.0', withVersion(base, '1.1.0'));
  fresh();
  S.shellMenuUpdate();
  assert.match(F.alerts.at(-1)[0], /Updated to 1\.1\.0/);
  assert.equal(slot(F, 'current').version, '1.1.0');
  assert.equal(slot(F, 'previous').version, '1.0.0');
  fresh();
  assert.equal(S.inari_().getSetting('script_version'), '1.1.0');
  assert.ok(S.inari_().readTable('Notes').some((n) => /Updated Inari from 1\.0\.0 to 1\.1\.0/.test(n.Note)));

  // A download that doesn't match its fingerprint changes nothing.
  publish('1.2.0', withVersion(base, '1.2.0'));
  rel.sha256 = '0'.repeat(64);
  fresh();
  assert.throws(() => S.shellInstall(), /did not match its fingerprint/);
  assert.equal(slot(F, 'current').version, '1.1.0');

  // Code that says a different version than the release changes nothing.
  publish('1.2.0', withVersion(base, '9.9.9'));
  fresh();
  assert.throws(() => S.shellInstall(), /says it is 9\.9\.9/);
  assert.equal(slot(F, 'current').version, '1.1.0');

  // A release that fails its own check switches back, notes it and emails.
  F.mail.length = 0;
  publish('1.3.0', withVersion(base, '1.3.0').replace('function afterUpdate(fromVersion) {', 'function afterUpdate(fromVersion) { throw new Error("boom");'));
  fresh();
  assert.throws(() => S.shellInstall(), /failed its check \(boom\)\. Switched back to 1\.1\.0/);
  assert.equal(slot(F, 'current').version, '1.1.0');
  fresh();
  assert.equal(S.inari_().getSetting('script_version'), '1.1.0');
  assert.ok(S.inari_().readTable('Notes').some((n) => /failed its check/.test(n.Note)));
  assert.ok(F.mail.some((m) => /rolled back/.test(m.subject)));
  assert.equal(S.inari_().readTable('Accounts').length, 1, 'data untouched');

  // A release that needs a newer shell is refused with directions.
  publish('2.0.0', withVersion(base, '2.0.0'), { minShell: 2 });
  fresh();
  assert.throws(() => S.shellInstall(), /needs a one-time step/);
  S.shellMenuCheck();
  assert.match(F.alerts.at(-1)[0], /one extra step/);

  // Someone editing the hidden code tab: the code refuses to run, the menu
  // falls back to reinstall, and reinstall repairs it.
  const tab = F.book.getSheetByName('_inari_code');
  tab.set(2, 4, tab.get(2, 4) + '\n// edited');
  fresh();
  assert.throws(() => S.dailyJob(), /does not match its fingerprint/);
  S.onOpen();
  assert.deepEqual(F.menus.at(-1).items.map((i) => i[1]), ['shellMenuInstall', 'shellMenuInstall']);
  publish('2.0.0', withVersion(base, '2.0.0'));
  fresh();
  S.shellMenuInstall();
  fresh();
  assert.equal(S.inari_().INARI_VERSION, '2.0.0');
});

test('shell: the bundle round-trips through the code tab across chunks', () => {
  const { S, F, base, publish, fresh } = setup();
  const text = withVersion(base, '1.0.0');
  assert.ok(text.length > 2 * 40000, 'bundle spans several cells');
  publish('1.0.0', text);
  S.shellInstall({ force: true });
  fresh();
  const stored = [];
  const tab = F.book.getSheetByName('_inari_code');
  for (let c = 4; c <= 26; c++) stored.push(tab.get(2, c));
  assert.equal(stored.join(''), text);
});
