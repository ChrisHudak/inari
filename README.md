# Inari

A household finance kit. **Google runs it, Claude explains it.**

- **`core/`** is the Inari code that runs inside each household's own Google Sheet. Every morning it syncs the bank feed (SimpleFIN, read-only) and sorts known merchants. It keeps the Ledger, the Balances log and the P&L, Balance Sheet and Month views, and emails a Sunday weekly report, a monthly P&L, alerts and a January year-end summary. No server, and no computer has to stay on. Each release builds it into one file, `release/core.js`.
- **`apps-script/`** is the small shell that sits in the sheet's script editor. It keeps the code in a hidden tab, checks its fingerprint before running it, and installs updates from this repo's tagged releases (with automatic switch-back if a release fails its check).
- **`plugins/inari/`** is a Claude plugin. It runs the two-part setup interview, sorts new merchants, answers questions, plans goals and debt payoff, and walks people through updates.

Household data never comes near this repo: it lives in each household's Google account.

| | |
|---|---|
| Set it up for your household | [docs/SETUP.md](docs/SETUP.md) |
| Maintain and release | [docs/MAINTAINER.md](docs/MAINTAINER.md) |
| What changed | [CHANGELOG.md](CHANGELOG.md) |

## Development

```
npm test     # logic tests plus an end-to-end run against fake Google services
npm run push # push the shell in apps-script/ to your template sheet (needs .clasp.json; rare)
```

Inari helps with budgeting and planning. It isn't a licensed financial advisor.
