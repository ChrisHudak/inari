---
name: inari-update
description: Walk a household through updating the Inari script inside their Google Sheet. Use when the Settings tab's script_version is older than this plugin's release, when the user asks about an Inari update, or when an update was rolled back. Follow the inari skill's rules.
---

# Updating Inari

This plugin's release version: **0.2.2**. Updates to this plugin itself arrive automatically if the user turned on "Sync automatically" for the Inari marketplace. This skill covers the other half: the script inside their sheet, which only they can update, with one click.

How it works: the sheet's script is a small shell that never changes. The Inari code itself lives in the hidden `_inari_code` tab, and **Inari > Update Inari…** downloads the newer release from GitHub, checks its fingerprint, switches to it and runs a check. No Google setting or API is involved.

1. **Check versions:** read Settings `script_version`. If it equals the release version, say they're current and stop.
2. **Say what's new** in plain English, from `references/CHANGELOG.md` (only the versions after theirs). Mention anything they'll notice, such as a new email section or a new tab.
3. In their sheet: **Inari > Update Inari…**, then **Yes**. It takes a few seconds. The new version adds any new tabs or columns, re-arms the automation and runs a test sync, then says "Updated to …". They reload the sheet to refresh the menu.
4. **Verify:** read Settings `script_version` and the latest Notes row.
   - If the version is new and the note says "Updated Inari…", confirm it's done, with the test sync result.
   - If the note says "failed its check … Switched back", the previous version is running again and their data is untouched. Share the error from the note and suggest trying again later.
5. **If the menu only shows "Install Inari code"**, the code tab is missing or was edited. **Inari > Reinstall Inari code** puts the latest release back; their data is untouched.
6. **If it says the update "needs a one-time step"**, the release needs a new version of the shell itself (rare: for example a new Google permission). Then, and only then:
   1. Open https://raw.githubusercontent.com/ChrisHudak/inari/main/apps-script/Shell.js and copy everything.
   2. In the sheet: **Extensions > Apps Script**, open `Shell.gs`, select all, paste, and click Save. Close the tab.
   3. Reload the sheet, run **Inari > Update Inari…**, and allow the permission Google asks for.

Never ask them to edit the hidden `_inari_code` tab or to paste anything other than the shell in step 6.
