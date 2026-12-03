// Inari shell. This file is the only code that lives in the sheet's script
// editor, and it rarely changes. The Inari code itself is a single file from a
// tagged GitHub release, kept in the hidden _inari_code tab and checked
// against its SHA-256 fingerprint every time it runs. Updating means
// downloading a newer release into that tab: no Google API or setting needed,
// and copies of the template carry the code with them.
//
// Google calls these functions by name (menu items, time triggers), so their
// names never change: onOpen, inariMenu0..19, shellMenu*, dailyJob,
// weeklyJob, monthlyJob.

var SHELL_VERSION = 1;
var SHELL_REPO = 'ChrisHudak/inari';
var CODE_TAB = '_inari_code';
var CODE_CHUNK = 40000; // a cell holds 50,000 characters
var __inari = null; // the loaded code for this run

// ---- Loading -----------------------------------------------------------------

function shellCompile_(source) {
  var exportsObj = new Function(source)();
  if (!exportsObj || typeof exportsObj.onOpen !== 'function') throw new Error('The Inari code did not load (no onOpen).');
  return exportsObj;
}

function shellSha256_(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}

// Rows of the code tab: header, then 'current' and 'previous':
// slot | version | sha256 | chunk 1 | chunk 2 | ...
function shellCodeTab_(create) {
  var book = SpreadsheetApp.getActiveSpreadsheet();
  var sh = book.getSheetByName(CODE_TAB);
  if (!sh && create) {
    sh = book.insertSheet(CODE_TAB);
    sh.hideSheet();
  }
  return sh;
}

function shellReadSlot_(slot) {
  var sh = shellCodeTab_(false);
  if (!sh || sh.getLastRow() < 2) return null;
  var rows = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) !== slot) continue;
    var source = rows[i].slice(3).join('');
    if (!source) return null;
    return { version: String(rows[i][1]), sha256: String(rows[i][2]), source: source };
  }
  return null;
}

function shellWriteSlots_(current, previous) {
  var sh = shellCodeTab_(true);
  var toRow = function (slot, c) {
    var row = [slot, c ? c.version : '', c ? c.sha256 : ''];
    if (c) for (var i = 0; i < c.source.length; i += CODE_CHUNK) row.push(c.source.slice(i, i + CODE_CHUNK));
    return row;
  };
  var rows = [['slot', 'version', 'sha256', 'code (do not edit: Inari checks it before running)'], toRow('current', current), toRow('previous', previous)];
  var width = rows.reduce(function (m, r) { return Math.max(m, r.length); }, 4);
  rows = rows.map(function (r) {
    while (r.length < width) r.push('');
    return r.map(function (v) { return "'" + v; }); // always text, never a formula
  });
  sh.clear();
  if (sh.getMaxColumns() < width) sh.insertColumnsAfter(sh.getMaxColumns(), width - sh.getMaxColumns());
  sh.getRange(1, 1, rows.length, width).setValues(rows);
}

function shellLoadSlot_(slot) {
  var c = shellReadSlot_(slot);
  if (!c) return null;
  if (shellSha256_(c.source) !== c.sha256) {
    throw new Error('The Inari code in this sheet does not match its fingerprint (the hidden ' + CODE_TAB +
      ' tab was changed). Use Inari > Reinstall Inari code.');
  }
  return { version: c.version, sha256: c.sha256, source: c.source, mod: shellCompile_(c.source) };
}

function inari_() {
  if (__inari) return __inari;
  var c = shellLoadSlot_('current');
  if (!c) throw new Error('This sheet has no Inari code yet. Use Inari > Install Inari code.');
  __inari = c.mod;
  return __inari;
}

// ---- What Google calls ----------------------------------------------------------

function onOpen(e) {
  try {
    inari_().onOpen(e);
  } catch (err) {
    // Without working code, offer only the way back.
    SpreadsheetApp.getUi().createMenu('Inari')
      .addItem('Install Inari code', 'shellMenuInstall')
      .addItem('Reinstall Inari code', 'shellMenuInstall')
      .addToUi();
  }
}

function dailyJob() { return inari_().dailyJob(); }
function weeklyJob() { return inari_().weeklyJob(); }
function monthlyJob() { return inari_().monthlyJob(); }

function shellMenu_(i) { return inari_().runMenu(i); }
function inariMenu0() { return shellMenu_(0); }
function inariMenu1() { return shellMenu_(1); }
function inariMenu2() { return shellMenu_(2); }
function inariMenu3() { return shellMenu_(3); }
function inariMenu4() { return shellMenu_(4); }
function inariMenu5() { return shellMenu_(5); }
function inariMenu6() { return shellMenu_(6); }
function inariMenu7() { return shellMenu_(7); }
function inariMenu8() { return shellMenu_(8); }
function inariMenu9() { return shellMenu_(9); }
function inariMenu10() { return shellMenu_(10); }
function inariMenu11() { return shellMenu_(11); }
function inariMenu12() { return shellMenu_(12); }
function inariMenu13() { return shellMenu_(13); }
function inariMenu14() { return shellMenu_(14); }
function inariMenu15() { return shellMenu_(15); }
function inariMenu16() { return shellMenu_(16); }
function inariMenu17() { return shellMenu_(17); }
function inariMenu18() { return shellMenu_(18); }
function inariMenu19() { return shellMenu_(19); }

// ---- Releases --------------------------------------------------------------------

function shellFetch_(url) {
  if (typeof INARI_HTTP_OVERRIDE === 'function') return INARI_HTTP_OVERRIDE(url, { method: 'get' });
  var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true });
  return { status: res.getResponseCode(), text: res.getContentText('UTF-8') };
}

// Settings > update_source, read straight from the tab so it works even when
// the code is missing or broken.
function shellRepo_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Settings');
  var repo = '';
  if (sh && sh.getLastRow() > 1) {
    sh.getRange(1, 1, sh.getLastRow(), 2).getValues().forEach(function (r) {
      if (String(r[0]) === 'update_source') repo = String(r[1]).trim();
    });
  }
  repo = repo || SHELL_REPO;
  if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(repo)) throw new Error('update_source in Settings should look like owner/repo.');
  return repo;
}

function shellRaw_(path, ref) {
  return 'https://raw.githubusercontent.com/' + shellRepo_() + '/' + ref + '/' + path;
}

function shellLatest_() {
  var res = shellFetch_(shellRaw_('release/latest.json', 'main'));
  if (res.status !== 200) throw new Error('Could not read the latest release (HTTP ' + res.status + ').');
  var rel = JSON.parse(res.text);
  if (!/^v\d+\.\d+\.\d+$/.test(rel.tag || '') || rel.tag !== 'v' + rel.version) throw new Error('The release file has an invalid version.');
  if (rel.bundle !== 'release/core.js' || !/^[0-9a-f]{64}$/.test(rel.sha256 || '')) throw new Error('The release file is missing its code fingerprint.');
  return rel;
}

function shellVersionGreater_(a, b) {
  var x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (var i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

function shellInstalledVersion_() {
  var c = shellReadSlot_('current');
  return c ? c.version : '';
}

function shellCheck() {
  var rel = shellLatest_();
  var have = shellInstalledVersion_();
  return {
    current: have, latest: rel.version, notes: rel.notes || '',
    available: !have || shellVersionGreater_(rel.version, have),
    needsShell: (rel.minShell || 1) > SHELL_VERSION,
  };
}

// Downloads the latest release, checks it, switches to it, then lets the new
// code check the sheet. If anything fails, the previous code comes back.
function shellInstall(opts) {
  opts = opts || {};
  var rel = shellLatest_();
  if ((rel.minShell || 1) > SHELL_VERSION) {
    throw new Error('Inari ' + rel.version + ' needs a one-time step: the sheet\'s script itself has to be replaced. Open Claude and say "Inari, update" for the steps.');
  }
  var before = null;
  try { before = shellReadSlot_('current'); } catch (e) { before = null; }
  if (before && !opts.force && !shellVersionGreater_(rel.version, before.version)) {
    return { updated: false, version: before.version };
  }

  var res = shellFetch_(shellRaw_(rel.bundle, rel.tag));
  if (res.status !== 200) throw new Error('Could not download Inari ' + rel.version + ' (HTTP ' + res.status + ').');
  var sha = shellSha256_(res.text);
  if (sha !== rel.sha256) throw new Error('The download of Inari ' + rel.version + ' did not match its fingerprint, so nothing was changed. Try again later.');
  var mod = shellCompile_(res.text);
  if (mod.INARI_VERSION !== rel.version) throw new Error('The downloaded code says it is ' + mod.INARI_VERSION + ', not ' + rel.version + '. Nothing was changed.');

  var next = { version: rel.version, sha256: sha, source: res.text };
  var keep = before && before.sha256 !== sha ? before : shellReadSlot_('previous');
  shellWriteSlots_(next, keep);
  __inari = mod;
  try {
    var r = mod.afterUpdate(before ? before.version : '');
    return { updated: true, version: rel.version, from: before ? before.version : '', notes: rel.notes || '', check: r };
  } catch (err) {
    var msg = 'Inari ' + rel.version + ' failed its check (' + err.message + ').';
    if (before) {
      shellWriteSlots_(before, null);
      __inari = null;
      msg += ' Switched back to ' + before.version + '.';
      try {
        var old = inari_();
        old.setSetting('script_version', before.version);
        old.addNote(msg, 'update');
        old.sendMail('Inari update was rolled back', old.wrapEmail('Update rolled back', '', '<p>' + old.escapeHtml(msg) + '</p>'));
      } catch (e2) { /* best effort */ }
    }
    throw new Error(msg);
  }
}

function shellAlert_(title, msg) {
  var ui = SpreadsheetApp.getUi();
  ui.alert(title, msg, ui.ButtonSet.OK);
}

function shellMenuCheck() {
  try {
    var u = shellCheck();
    if (u.needsShell) return shellAlert_('Update needs one extra step', 'Inari ' + u.latest + ' is out, and it needs the sheet\'s script replaced once. Open Claude and say "Inari, update".');
    shellAlert_('Inari updates', u.available ? 'Inari ' + u.latest + ' is available (you have ' + (u.current || 'none') + ').\n\n' + u.notes + '\n\nUse Inari > Update Inari… to install it.'
      : 'You have the latest version (' + u.current + ').');
  } catch (e) {
    shellAlert_('Could not check for updates', e.message);
  }
}

function shellMenuUpdate() {
  var ui = SpreadsheetApp.getUi();
  try {
    var u = shellCheck();
    if (u.needsShell) return shellAlert_('Update needs one extra step', 'Inari ' + u.latest + ' needs the sheet\'s script replaced once. Open Claude and say "Inari, update".');
    if (!u.available) return shellAlert_('Inari updates', 'You have the latest version (' + u.current + ').');
    var ok = ui.alert('Update Inari to ' + u.latest + '?', (u.notes || '') +
      '\n\nYour data is not touched. If the new version fails its check, Inari switches back on its own.', ui.ButtonSet.YES_NO);
    if (ok !== ui.Button.YES) return;
    var r = shellInstall();
    shellAlert_('Updated to ' + r.version, 'Inari checked the sheet and ran a test sync: ' + ((r.check && r.check.sync) || 'ok') + '.\n\nReload the sheet to refresh the menu.');
  } catch (e) {
    shellAlert_('Update did not finish', e.message);
  }
}

// Installs the latest release whatever is there now. The fallback when the
// code is missing or damaged, and how the template gets its code.
function shellMenuInstall() {
  try {
    var r = shellInstall({ force: true });
    shellAlert_('Inari ' + r.version + ' installed', 'Reload the sheet to see the full Inari menu.');
  } catch (e) {
    shellAlert_('Install did not finish', e.message);
  }
}
