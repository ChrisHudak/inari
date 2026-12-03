# The Inari sheet

One Google Sheet per household. The tab set never changes: the month is a column in the data, not a new tab. Row 1 of every data tab is the header row. Read and write by header name, not column position.

## Writing conventions

- **Append** new rows at the bottom of a tab. Never insert rows in the middle or re-sort a data tab.
- **Dates:** `YYYY-MM-DD`.
- **Month columns** (Ledger `Month`, Balances log `Month`): text `YYYY-MM`. Write them with a leading apostrophe (`'2026-12`) so Sheets doesn't turn them into dates.
- **Amounts** on the Ledger: negative = money out, positive = money in. Balances on Accounts and the Balances log are always positive; whether they are assets or debts comes from `Kind`.
- Never clear or rewrite a whole tab. Change only the cells you mean to.

## View tabs (formulas: read, never write)

| Tab | What it shows |
|---|---|
| Month view | Pick a month in B2: income, spending, savings rate, spending by group vs plan, net worth, goals |
| P&L | Categories down, months across (January last year to now), from the Ledger |
| Balance Sheet | Accounts down, month-ends across, from the Balances log |

The script rebuilds these. If they look wrong, the fix is in the data tabs; the user can run Inari > Refresh.

## Data tabs

**Ledger**: one row per transaction, forever. Written by the daily sync; you fill in categories.
`Date | Month | Account | Merchant | Description | Amount | Group | Category | Type | Person | Notes | Source ID`
- `Type` is `Income`, `Expense` or `Transfer`. Transfers are card payments, moves between their own accounts, and savings or investment contributions. They never count as income or spending. A refund is an `Expense` with a positive amount in the category it reverses.
- Loan and mortgage payments from checking are `Expense` in their category (Housing > Mortgage or rent, Transportation > Car payment).
- `Source ID` is the bank feed's ID. Leave it as is. Rows you add by hand (cash, a missing transaction) get `Source ID` = `manual-YYYYMMDD-n`.

**Balances log**: one row per account per month-end, written on the 1st.
`Month | As of | Account | Kind | Side | Balance | Source`

**Accounts**: every account the household has, linked or not.
`Account | Owner | Kind | Institution | Sync | SimpleFIN ID | Balance | Balance date | APR % | Min payment | Due day | Promo ends | Notes`
- `Kind`: Checking, Savings, Investment, Retirement, Home, Vehicle, Other asset, Credit card, Loan, Mortgage, Other debt.
- `Sync`:
  - `Transactions`: checking, savings and credit cards. Transactions are imported.
  - `Balance only`: loans, mortgages, investment and retirement. Their payment rows would double-count what already left checking.
  - `Manual`: not linked. You update Balance from the user or a statement.
  - `Pending review`: new from the feed, waiting for you and the user.
  - `Ignore`: never shown; use it for duplicates and accounts that aren't the household's, such as a business account.
- `APR %` as a number (22.99), `Due day` 1–31, `Promo ends` a date.
- `Account` names are what the household calls them, with the owner when helpful: "Freedom card (Sam)". Renaming an account that already has Ledger rows means the old rows keep the old name. Avoid it after the first sync.

**Categories**: `Group | Category | Monthly plan | Tax | Notes`. The 12 groups are fixed: Income, Housing, Utilities and phone, Transportation, Food, Health, Insurance, Kids and family, Personal and shopping, Fun and travel, Giving, Debt costs. You may add, rename or remove categories under a group, except rows with `Tax` = Yes (Medical, Childcare, Charitable, Mortgage interest), which the year-end tax list depends on. Keep about 3–5 categories per group.

**Rules**: `Match | Group | Category | Type | Added by | Added`. `Match` is text found anywhere in the merchant or description, not case-sensitive. The longest match wins. A rule applies to new transactions only; when you add one, also fill in the existing uncategorized rows it matches. `Added by` says who decided: a person's first name, `Claude` (in a chat), or `Claude (auto)` (the daily scheduled sort). Scheduled runs only ever change `Claude (auto)` rules; anything else is the household's decision.

**Bills**: `Bill | Amount | Frequency | Due day | Next due | Account | Notes`. Fixed bills that aren't a debt account: rent, insurance, utilities, subscriptions worth tracking. `Frequency` is Monthly (uses `Due day`), Quarterly or Yearly (uses `Next due`). Feeds the weekly "coming up" list and low-balance alerts.

**Goals**: `Goal | Type | Target amount | Target date | Account | Start date | Starting amount | Priority | Monthly needed | Current | Progress | Status | Notes`. Account can be one account name, several separated by commas, or a group: `All credit cards`, `All loans`, `All debts`, `All savings`. Inari adds up their balances (ignored and pending accounts don't count). Use a group for goals like "pay off our credit cards".
- `Type`: Debt payoff, Emergency fund, Retirement, Savings, Other.
- You fill Goal through Priority and Notes. The script fills Monthly needed, Current, Progress and Status.
- Link an `Account` when one holds the money or the debt. Otherwise leave it blank and keep `Current` updated by hand.
- `Priority`: 1 is paid first when money is tight.

**Profile**: `Section | Question | Answer | Updated`. The household's interview answers: who's in it, housing, income pattern, goals reasoning, style preferences, "Use other conversations" (Yes/No per person).

**Notes**: `Date | Who | Note | Source`. The shared memory and decisions log. Read the recent ones at the start of any substantial conversation.

**Settings**: `Setting | Value | Notes`. Keys you may set: `household_name`, `report_recipients` (comma-separated emails), `weekly_report_hour`, `alerts` (On/Off), `low_balance_threshold`, `large_charge_threshold`, `setup_stage` (Not started, Part 1, Part 2 ready, Done). Leave `script_version`, `last_sync`, `last_sync_result` and `update_source` alone.

## The sheet's Inari menu (things only the user can click)

- **Connect bank (SimpleFIN)…**: paste the SimpleFIN setup token here, never into chat.
- **Sync now**: pulls new transactions immediately. The first sync per account backfills about 89 days.
- **Turn on automation**: daily sync at 6am, weekly email Sunday afternoon, monthly email on the 1st. One person per household does this once.
- **Refresh P&L, Balance Sheet, Month view**: after category or account changes.
- **Email me the weekly / monthly report now**.
- **Check for updates / Update Inari…**: downloads a newer Inari release into the hidden `_inari_code` tab. Never edit or delete that tab; Inari refuses to run code that doesn't match its fingerprint.
- **Repair sheet**: re-creates anything missing without touching data.
- **Close a year (archive)…**: in January, copies the sheet to an archive and trims old Ledger rows.
