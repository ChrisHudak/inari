# Maintaining Inari

For the repo owner. Code lives in two places: `apps-script/` (runs inside each household's sheet) and `plugins/inari/` (the Claude plugin). Nothing here holds household data, and nothing should.

## 1. Create the template sheet (once)

1. Create a blank Google Sheet named **Inari (template)** in your own Drive. Then **Extensions > Apps Script** and copy the Script ID (Project Settings).
2. Turn on the Google Apps Script API: https://script.google.com/home/usersettings
3. From the repo root:
   ```
   cp .clasp.json.example .clasp.json   # paste the Script ID into it
   clasp login
   npm run push
   ```
4. Reload the sheet, then **Inari > Repair sheet** and authorize. Every tab appears.
5. In the template, leave Settings `report_recipients` and `household_name` blank, and connect **no** bank.
6. **Share > General access > Anyone with the link > Viewer.** Copy the link and change the ending from `/edit…` to `/copy`.
7. Put that link in `plugins/inari/skills/inari-setup/SKILL.md` in place of `TEMPLATE_COPY_LINK`.

Copies of the template carry the script. Triggers and the bank connection do not; each household sets up its own.

## 2. Release

```
npm test
npm version patch --no-git-tag-version    # or minor / major
# add a "## <version>" section to CHANGELOG.md, in plain English for households
npm run release
npm run push                              # update your template sheet's code too
git add -A && git commit -m "Release vX.Y.Z"
git tag vX.Y.Z
git push origin main --tags               # main and the tag together
```

Households' sheets read `release/latest.json` on `main`, then download the files from the tag. Push the tag together with main, never after.

Test each release on your own household's sheet (Inari > Update Inari…) for a few days before telling friends.

## 3. Rules for changes

- **Pure logic stays pure.** Anything in `Util`, `Rules`, `Sync` (`planSync`, `planSnapshot`), `Reports` (`compute*`), `Goals` (`computeGoal`) and `Alerts` (`computeAlerts`) must not touch Google services, so `npm test` covers it. `test/e2e.test.mjs` runs the whole flow against fake Google services.
- **Sheet migrations go through `setupSheet()`**. It adds missing tabs and columns and never deletes data. `postUpdateCheck` runs it after every update.
- **Never rename a column or tab** that households already have. Add new ones instead.
- **Things households change often belong in tabs** (Rules, Categories, Settings), not code, so they don't need a script update.
- **The SimpleFIN access link stays in Script Properties.** Never log it or email it.

## 4. Known limits (from research, 2026-12-03)

- Consumer Apps Script quotas: 6 minutes per run, 90 minutes of triggers per day, 20,000 web calls per day, 100 email recipients per day. Inari uses a tiny fraction of these.
- SimpleFIN: at most 45 days per request and about 90 days of history. The sync splits requests to stay inside both.
- The in-sheet updater depends on each user's Apps Script API switch. It has not been tried on a household account yet.
- Plugin skills need Code execution. Whether they run in the Claude phone app is untested.
