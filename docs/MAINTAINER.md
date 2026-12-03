# Maintaining Inari

For the repo owner. Code lives in three places: `core/` (the Inari code households' sheets run), `apps-script/` (the shell in each sheet's script editor, which loads, checks and updates the core) ## How the sheet gets its code

The sheet's script editor holds only `apps-script/Shell.js`. The Inari code is `release/core.js`, built from `core/` at release time and stored in the sheet's hidden `_inari_code` tab together with its SHA-256 fingerprint. Every run checks the fingerprint, then loads the code. **Inari > Update Inari…** downloads `release/latest.json` from `main`, then `release/core.js` from that release's tag, checks the fingerprint and version, keeps the old code as "previous", and runs the new code's `afterUpdate()`. If that throws, it switches back.

Copies of the template carry the `_inari_code` tab, so a household's copy works without downloading anything.

Why not have the script replace itself? The Apps Script API call needs the API switched on in the script's own Google Cloud project, and Google hides those projects from everyone, owners included (tested 2026-12-03).

## 1. Create the template sheet (done 2026-12-03; repeat only to rebuild it)

1. `clasp create --type sheets --title "Inari (template)" --rootDir apps-script`, then `git checkout apps-script/appsscript.json` (create overwrites it) and `npm run push`.
2. Open the sheet. The Inari menu shows **Install Inari code**: click it and authorize. It downloads the latest release and builds every tab.
3. Leave Settings `report_recipients` and `household_name` blank, and connect **no** bank.
4. **File > Settings > Time zone**: America/Denver (households change theirs during setup).
5. **Share > General access > Anyone with the link > Viewer.** Copy the link, change the ending from `/edit…` to `/copy`, and put it in `plugins/inari/skills/inari-setup/SKILL.md`.

## 2. Release

```
npm test
npm version patch --no-git-tag-version    # or minor / major
# add a "## <version>" section to CHANGELOG.md, in plain English for households
npm run release                           # builds release/core.js and its fingerprint
git add -A && git commit -m "Release vX.Y.Z"
git tag vX.Y.Z
git push origin main --tags               # main and the tag together
```

Then, in the template sheet, **Inari > Update Inari…** so new copies start on the new version.

Households' sheets read `release/latest.json` on `main`, then download `release/core.js` from the tag. Push the tag together with main, never after.

**Shell changes are rare and manual for households.** Only change `apps-script/` when a release truly needs it (a new Google permission in `appsscript.json`, or a new name Google must call). Then raise `SHELL_VERSION` in `Shell.js` and `minShell` in `scripts/release.mjs` together, `npm run push` to the template, and households get the "one-time step" from the inari-update skill. Menu items don't need a shell change: the shell has 20 numbered slots (`inariMenu0..19`) that the core's `MENU` list maps onto.

Test each release on your own household's sheet (Inari > Update Inari…) for a few days before telling friends.

ase on your own household's sheet (Inari > Update Inari…) for a few days before telling friends.

## 3. Rules for changes

- **Pure logic stays pure.** Anything in `core/`: `Util`, `Rules`, `Sync` (`planSync`, `planSnapshot`), `Reports` (`compute*`), `Goals` (`computeGoal`) and `Alerts` (`computeAlerts`) must not touch Google services, so `npm test` covers it. `test/e2e.test.mjs` runs the whole flow against fake Google services.
- **Sheet migrations go through `setupSheet()`**. It adds missing tabs and columns and never deletes data. `afterUpdate()` runs it after every update.
- **Never rename a column or tab** that households already have. Add new ones instead.
- **Things households change often belong in tabs** (Rules, Categories, Settings), not code, so they don't need a script update.
- **The SimpleFIN access link stays in Script Properties.** Never log it or email it.

## 4. Known limits (from research, 2026-12-03)

- Consumer Apps Script quotas: 6 minutes per run, 90 minutes of triggers per day, 20,000 web calls per day, 100 email recipients per day. Inari uses a tiny fraction of these.
- SimpleFIN: at most 45 days per request and about 90 days of history. The sync splits requests to stay inside both.
- The shell runs the stored code with `new Function`, which Apps Script's V8 runtime allows. Tested against fakes; the first real run is Chris's test sheet.
- Anyone with edit access to a sheet can change its code (true of any bound script), so households should share edit access only within the household.
- Plugin skills need Code execution. Whether they run in the Claude phone app is untested.
