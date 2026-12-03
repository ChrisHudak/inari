---
name: inari-update
description: Walk a household through updating the Inari script inside their Google Sheet. Use when the Settings tab's script_version is older than this plugin's release, when the user asks about an Inari update, or when an update was rolled back. Follow the inari skill's rules.
---

# Updating Inari

This plugin's release version: **0.1.1**. Updates to this plugin itself arrive automatically if the user turned on "Sync automatically" for the Inari marketplace. This skill covers the other half: the script inside their sheet, which only they can update, with one click.

1. **Check versions:** read Settings `script_version`. If it equals the release version, say they're current and stop.
2. **Say what's new** in plain English, from `references/CHANGELOG.md` (only the versions after theirs). Mention anything they'll notice, such as a new email section or a new tab.
3. **First update only:** Google needs one switch turned on. Send them to **https://script.google.com/home/usersettings** and have them turn **Google Apps Script API** on. It may take a minute to apply.
4. In their sheet: **Inari > Update Inari…**, then **Yes**. The current code is backed up first. About a minute later, the new version checks itself: it adds any new tabs or columns, re-arms the automation and runs a test sync.
5. **Verify:** after a minute or two, read Settings `script_version` and the latest Notes row.
   - If the version is new and the note says "Updated Inari…", confirm it's done, with the test sync result.
   - If the note says "failed its self-check", the old version was restored automatically and their data is untouched. Share the error from the note and suggest trying again later.
6. **If it says the Apps Script API setting is off** even after they switched it on, wait a few minutes and retry. If it keeps failing, they can keep using their current version; nothing breaks.

Never ask them to paste code into the script editor; the update menu is the only path.
