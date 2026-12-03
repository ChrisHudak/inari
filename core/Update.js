// Runs inside the NEW code right after the shell installs a release, in the
// same click. Throwing makes the shell switch back to the previous code.

function afterUpdate(fromVersion) {
  setupSheet(); // adds any new tabs or columns, never deletes data
  if (isAutomationOwner()) installTriggers(); // re-arm under the same person only
  var r = sfinAccessUrl() ? runSync() : { summary: 'no bank connection yet' };
  if (r && r.ok === false && r.error) throw new Error('test sync failed: ' + r.error);
  setSetting('script_version', INARI_VERSION);
  addNote((fromVersion ? 'Updated Inari from ' + fromVersion + ' to ' + INARI_VERSION : 'Installed Inari ' + INARI_VERSION) +
    '. Test sync: ' + (r.summary || r.skipped || 'ok'), 'update');
  return { version: INARI_VERSION, sync: r.summary || r.skipped || 'ok' };
}
