// Inari > Update: replaces this sheet's script with a tagged release from the
// public GitHub repo, through the Apps Script API. One-time requirement: the
// "Google Apps Script API" switch at https://script.google.com/home/usersettings.
//
// Flow: back up current code to a hidden tab -> install release -> one minute
// later the NEW code runs postUpdateCheck (migrate sheet, test sync). If that
// fails, the backup is restored.

var API = 'https://script.googleapis.com/v1/projects/';
var BACKUP_TAB = '_inari_backup';
var CHUNK = 40000; // a cell holds 50,000 characters

function rawUrl(path, ref) {
  var src = String(getSetting('update_source') || 'ChrisHudak/inari').trim();
  if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(src)) throw new Error('update_source in Settings should look like owner/repo.');
  return 'https://raw.githubusercontent.com/' + src + '/' + (ref || 'main') + '/' + path;
}

function fetchLatestRelease() {
  var res = httpFetch(rawUrl('release/latest.json'), { method: 'get' });
  if (res.status !== 200) throw new Error('Could not read the latest release (HTTP ' + res.status + ').');
  var rel = JSON.parse(res.text);
  if (!/^v\d+\.\d+\.\d+$/.test(rel.tag || '')) throw new Error('The release manifest has an invalid tag.');
  (rel.files || []).forEach(function (f) {
    if (!/^[A-Za-z]+\.js$/.test(f) && f !== 'appsscript.json') throw new Error('The release manifest lists an unexpected file: ' + f);
  });
  if (!rel.files || rel.files.indexOf('appsscript.json') === -1) throw new Error('The release manifest is missing appsscript.json.');
  return rel;
}

function checkForUpdate() {
  var rel = fetchLatestRelease();
  return { current: INARI_VERSION, latest: rel.version, available: semverGreater(rel.version, INARI_VERSION), notes: rel.notes || '' };
}

function menuCheckUpdate() {
  try {
    var u = checkForUpdate();
    alertUi(u.available ? 'Inari ' + u.latest + ' is available (you have ' + u.current + ').\n\n' + u.notes + '\n\nUse Inari > Update Inari… to install it.'
      : 'You have the latest version (' + u.current + ').');
  } catch (e) {
    alertUi('Could not check for updates: ' + e.message);
  }
}

function scriptApi(method, body) {
  var opts = { method: method, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } };
  if (body) { opts.contentType = 'application/json'; opts.payload = JSON.stringify(body); }
  var res = httpFetch(API + ScriptApp.getScriptId() + '/content', opts);
  if (res.status === 403 && /usersettings|not enabled|has not been used/i.test(res.text)) {
    throw new Error('Google needs one setting turned on first. Open https://script.google.com/home/usersettings, switch "Google Apps Script API" on, wait a minute, and try again.\n\nGoogle said: ' + shortErr(res.text));
  }
  if (res.status < 200 || res.status >= 300) throw new Error('Apps Script API ' + method.toUpperCase() + ' failed (HTTP ' + res.status + '): ' + shortErr(res.text));
  return JSON.parse(res.text || '{}');
}

function shortErr(t) {
  try { return JSON.parse(t).error.message; } catch (e) { return String(t).slice(0, 300); }
}

function saveBackup(files, version) {
  var book = ss();
  var sh = book.getSheetByName(BACKUP_TAB) || book.insertSheet(BACKUP_TAB);
  sh.clear();
  sh.hideSheet();
  var rows = files.map(function (f) {
    var chunks = [];
    for (var i = 0; i < f.source.length; i += CHUNK) chunks.push(f.source.slice(i, i + CHUNK));
    return [f.name, f.type].concat(chunks);
  });
  var width = rows.reduce(function (m, r) { return Math.max(m, r.length); }, 2);
  rows = rows.map(function (r) { while (r.length < width) r.push(''); return r.map(function (c) { return "'" + c; }); });
  sh.getRange(1, 1).setValue("'backup of " + version);
  sh.getRange(2, 1, rows.length, width).setValues(rows);
}

function loadBackup() {
  var sh = ss().getSheetByName(BACKUP_TAB);
  if (!sh || sh.getLastRow() < 2) throw new Error('No code backup found.');
  return sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues().map(function (r) {
    return { name: String(r[0]), type: String(r[1]), source: r.slice(2).join('') };
  });
}

function runUpdate() {
  var rel = fetchLatestRelease();
  if (!semverGreater(rel.version, INARI_VERSION)) return { updated: false, message: 'Already on ' + INARI_VERSION };
  var current = scriptApi('get');
  saveBackup(current.files || [], INARI_VERSION);
  var files = rel.files.map(function (f) {
    var res = httpFetch(rawUrl('apps-script/' + f, rel.tag), { method: 'get' });
    if (res.status !== 200) throw new Error('Could not download ' + f + ' (HTTP ' + res.status + ').');
    return f === 'appsscript.json' ? { name: 'appsscript', type: 'JSON', source: res.text } : { name: f.replace(/\.js$/, ''), type: 'SERVER_JS', source: res.text };
  });
  var plan = mergeManifest(current.files || [], files);
  var props = PropertiesService.getScriptProperties();
  props.setProperty('update_from', INARI_VERSION);
  scriptApi('put', { files: plan.files });
  // A time trigger can't ask for new permissions. If the release needs one,
  // the person finishes the update from the menu, where Google can ask.
  if (plan.newScopes.length) {
    props.setProperty('update_pending', 'yes');
    return { updated: true, version: rel.version, notes: rel.notes || '', needsAuth: true, newScopes: plan.newScopes };
  }
  ScriptApp.newTrigger('postUpdateCheck').timeBased().after(60 * 1000).create();
  return { updated: true, version: rel.version, notes: rel.notes || '' };
}

// Keeps the household's own time zone in the new manifest (time triggers run
// in it) and lists any permission the new release adds.
function mergeManifest(currentFiles, newFiles) {
  var cur = currentFiles.filter(function (f) { return f.name === 'appsscript'; })[0];
  var curJson = {};
  try { curJson = JSON.parse(cur ? cur.source : '{}'); } catch (e) { curJson = {}; }
  var newScopes = [];
  var files = newFiles.map(function (f) {
    if (f.name !== 'appsscript') return f;
    var j = JSON.parse(f.source);
    if (curJson.timeZone) j.timeZone = curJson.timeZone;
    var had = curJson.oauthScopes || [];
    newScopes = (j.oauthScopes || []).filter(function (s) { return had.indexOf(s) === -1; });
    return { name: f.name, type: f.type, source: JSON.stringify(j, null, 2) };
  });
  return { files: files, newScopes: newScopes };
}

function menuRunUpdate() {
  var ui = SpreadsheetApp.getUi();
  try {
    var u = checkForUpdate();
    if (!u.available) return ui.alert('You have the latest version (' + u.current + ').');
    var ok = ui.alert('Update Inari to ' + u.latest + '?', (u.notes || '') + '\n\nYour data is not touched. The current code is backed up first and restored automatically if anything fails.', ui.ButtonSet.YES_NO);
    if (ok !== ui.Button.YES) return;
    var r = runUpdate();
    if (r.needsAuth) ui.alert('One more step', 'Inari ' + r.version + ' is installed and needs one new permission. Reload this sheet, then click Inari > Finish update and allow it when Google asks.', ui.ButtonSet.OK);
    else ui.alert('Installing ' + r.version, 'Done. In about a minute Inari checks itself and writes the result to Settings (script_version) and Notes. Reload the sheet after that.', ui.ButtonSet.OK);
  } catch (e) {
    ui.alert('Update did not run', e.message, ui.ButtonSet.OK);
  }
}

// Runs in the NEW code, a minute after an update.
function menuFinishUpdate() {
  postUpdateCheck();
  alertUi('Update check finished. See the newest row on the Notes tab.');
}

function postUpdateCheck() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'postUpdateCheck') ScriptApp.deleteTrigger(t); });
  var props = PropertiesService.getScriptProperties();
  var from = props.getProperty('update_from') || '?';
  props.deleteProperty('update_pending');
  try {
    setupSheet();
    if (isAutomationOwner()) installTriggers(); // re-arm under the same person only
    var r = sfinAccessUrl() ? runSync() : { summary: 'no bank connection yet' };
    setSetting('script_version', INARI_VERSION);
    addNote('Updated Inari from ' + from + ' to ' + INARI_VERSION + '. Test sync: ' + (r.summary || r.skipped), 'update');
  } catch (e) {
    var msg = 'Update to ' + INARI_VERSION + ' failed its self-check (' + e.message + '). Restoring ' + from + '.';
    try {
      scriptApi('put', { files: loadBackup() });
      setSetting('script_version', from);
    } catch (e2) {
      msg += ' Restoring also failed: ' + e2.message + '. Open Claude and ask Inari for help.';
    }
    addNote(msg, 'update');
    try { sendMail('Inari update was rolled back', wrapEmail('Update rolled back', '', '<p>' + escapeHtml(msg) + '</p>')); } catch (e3) { /* best effort */ }
  }
}
