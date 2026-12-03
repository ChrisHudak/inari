# Changelog

## 0.2.4

- The P&L counts income Claude hasn't sorted yet (a new "Income not sorted yet" row), so total income matches your accounts.
- The P&L and Month view start at your first transaction instead of showing empty months.
- The Balance Sheet gets last month's closing balance for every account, including ones matched after the month ended. Those are estimated from today's balance and the transactions since, and marked "Estimated from bank feed".
- A goal can track several accounts: put `All credit cards`, `All loans`, `All debts`, `All savings`, or names separated by commas in its Account cell.
- Merchant names drop bank prefixes like "RECURRING PAYMENT" and "SEQ".

## 0.2.3

- Fixed: picking a month in the Month view dropdown showed $0 everywhere. Google Sheets turns the picked month into a date, and Inari now reads either.

## 0.2.2

- Claude can sort your new charges every morning on its own, even with your computer off: setup Part 2 helps you create a daily scheduled task in the Claude app. It sorts as best it can, learns each new merchant, and never changes a choice you made.
- Sunday's email has a "Sorted for you this week" section. If something's wrong, tell Claude ("Inari, Chewy should be Pets") and it fixes the rule and every charge it sorted.

## 0.2.1

- Setup opens with a welcome: "This is your first step to creating abundance."
- Setup asks one question at a time, using Claude's question box with suggested answers where your Claude app has one.
- Claude doesn't use what it knows from your other conversations until you've said yes to that.
- A brand-new sheet's first note now says "Installed Inari", and the setup guide is clearer about where to add the plugin.

## 0.2.0

- Updates now take one click and a few seconds, with nothing to switch on in Google first. If a new version fails its own check, Inari switches back to the one you had.
- The Inari code now lives in a hidden tab of your sheet and is checked before every run. Don't edit or delete the `_inari_code` tab.
- One-time step for sheets made before 0.2.0: replace the sheet's script with the new shell. Claude walks you through it.

## 0.1.2

- Your sheet's time zone (File > Settings) now sets both your transaction dates and when your emails go out. Setup asks for it.

## 0.1.1

- Setup now gives you the link to copy the Inari template sheet. No changes to how your sheet works.

## 0.1.0

First release.

- Bank feed through SimpleFIN, synced every morning, with known merchants sorted automatically.
- One sheet that never grows tabs: Ledger, Balances log, P&L, Balance Sheet and a Month view with a month picker.
- A Sunday weekly email, a monthly P&L on the 1st, alerts only when something needs you, and a January year-end summary with a tax list.
- Goals with progress and on-track status.
- Two-part setup in Claude, sorting help, planning and debt payoff comparisons.
- One-click updates from the sheet's Inari menu.
