---
name: inari-setup
description: Part 1 of Inari setup (the Google Sheet + SimpleFIN household kit). Use when someone says "set up Inari", "set up my Inari sheet", wants to start using Inari, set up their household finances with Inari, or connect their bank accounts. Walks them through copying the sheet, a short interview about their household, accounts and debts, and connecting SimpleFIN. Follow the inari skill's rules and sheet map.
---

# Inari setup, Part 1: get hooked up

Goal: in about 15–20 minutes, every account is connected or listed and the first bank sync has started. Part 1 only needs to be complete, not smart; Part 2 (`inari-part2`) does the tailoring once real history exists.

Work one step at a time and ask one question per message, in the question box when the app has one (rule 0 in the `inari` skill). Save each answer as you go (rule 1 in the `inari` skill), so they can stop and pick up later. If they come back mid-setup, read Settings `setup_stage`, Profile and Accounts, and continue where they left off.

## Step 0: Before starting

When setup starts for the first time (Settings `setup_stage` is `Not started` or there's no sheet yet), open with this welcome, as written:

> **Welcome to Inari setup. This is your first step to creating abundance.**

Then say briefly what's ahead: about 15 minutes now, a second 15-minute session in a day or two, then it runs on its own. They need:
- A Google account (their Inari sheet and reports live there)
- A SimpleFIN Bridge account (about $15/year; it connects banks read-only and can't move money)
- Roughly what accounts and debts they have. Exact numbers can come later or from statement photos.

Also check that the Google Drive connector is on (see the `inari` skill). Then say: "Inari helps with budgeting and planning. It isn't a licensed financial advisor."

## Step 1: Make their sheet

1. Send them to the template's copy link: https://docs.google.com/spreadsheets/d/1XWhp7Cuz4tngIHRdejiFc4MYwe00Iw8czpLqCPfkT50/copy. They click **Make a copy**, keeping "Inari" in the name ("Inari – The Smiths").
2. In their copy, they wait for the **Inari** menu to appear (reload if needed), then click **Inari > Repair sheet**. Google asks them to authorize the script.
   - Google shows "Google hasn't verified this app." Explain before they see it: this is the Inari script inside their own copy, running in their own account. The warning appears for any personal script. They click **Advanced > Go to Inari (unsafe)**, then **Allow**.
   - Permissions it asks for: edit this spreadsheet, send email as them (for their reports), connect to outside services (SimpleFIN and update downloads), run on a schedule, and see their email address (so only one person runs the automation).
3. Find the sheet through the Drive connector to confirm you can see it. Set Settings `setup_stage` = `Part 1`.

## Step 2: Household

Ask, one at a time: who's in the household? Who handles which accounts? Will a partner also use Inari?
Then ask what time zone they live in. Their copy starts in the template's zone, and Inari uses the sheet's time zone for every transaction date and for when emails go out. Have them open **File > Settings > Time zone** in the sheet, pick theirs, and save. Confirm it before moving on.
Save to Profile (Section "Household"). Set Settings `household_name` ("The Smiths") and `report_recipients` (the emails that should get reports; ask, don't guess).

## Step 3: Housing

Own or rent?
- **Own:** estimated home value, mortgage lender, balance, interest rate, monthly payment, whether taxes and insurance are in escrow, HOA dues, and any second mortgage or home-equity line.
  - Accounts: a `Home` row (Sync `Manual`, Balance = estimated value) and a `Mortgage` row (Sync `Manual` for now).
  - Bills: HOA, and property taxes and insurance if not in escrow.
- **Rent:** rent amount, due day, lease end date, deposit held.
  - Bills: a "Rent" row.
  - Profile: lease end, so Inari can remind them.

## Step 4: Assets

Go category by category, one question each, and add every account to Accounts with Sync `Manual` and a rough balance if they know it:
- Checking and savings: bank and nickname.
- 401(k), IRA, brokerage, HSA, 529.
- Vehicles, trailers, boats, RVs: owned outright, financed (also add the loan under Debts) or leased (a monthly Bill).
- Anything else: a business stake, rental property, land, money owed to them.

## Step 5: Debts (a list only)

Credit cards and loans, including family loans and 0% promos. Names and rough balances are enough now; rates and minimums come in Part 2. Add each to Accounts with Sync `Manual`.

## Step 6: Connect SimpleFIN

1. Show them the account list you just built: that's their checklist.
2. At **bridge.simplefin.org** they create an account, then connect each bank on the list. Some banks and credit unions aren't supported; those stay Manual, updated from statement photos.
3. They create a **Setup Token** there, then in their sheet click **Inari > Connect bank (SimpleFIN)…** and paste it. **Not into this chat.** The token works once, and the read-only connection is saved inside their sheet.
4. When they say it's done, read Accounts. New rows appear with Sync = `Pending review`.

## Step 7: Match accounts

For each `Pending review` row:
1. Find the account on their list that it matches. If unsure, ask.
2. Update the pending row in place: `Account` (the name they use, owner in parentheses if helpful), `Owner`, `Kind`, and `Sync`:
   - `Transactions` for checking, savings and credit cards.
   - `Balance only` for loans, mortgages, investment and retirement.
   - `Ignore` for anything that isn't the household's.
3. Copy over anything useful from their manual row (notes, rough details). Then set the manual row's Sync to `Ignore`, with Notes "Merged into the bank feed row".
4. Feed accounts not on their list: ask whose they are.

Then list what's still Manual, so they know which ones Inari will ask them to update from statements.

## Step 8: Start the first sync

They click **Inari > Sync now**, which pulls about 3 months of history (up to a minute or two), then **Inari > Turn on automation** (only one person per household).

Close Part 1:
- Tell them Inari will email them when the history is in ("Part 2 of setup is ready"), usually right after the sync.
- Part 2 takes about 15 minutes. You'll go through their actual spending, tailor categories and set goals.
- Add a Note: "Part 1 done: N accounts linked, M manual."
