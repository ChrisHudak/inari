# Setting up Inari

Inari is a household finance assistant. Your bank feed, ledger and reports live in **your own Google Sheet**, and Claude helps you set it up, sort charges and plan. Nobody else sees your data.

**Time:** about 15–20 minutes now, plus 15 minutes a day or two later. After that it runs on its own.

## What you need

| | Cost | Why |
|---|---|---|
| A paid Claude plan (Pro or above) | about $20/month | Claude runs setup, sorting and planning |
| A Google account | free | Your Inari sheet, and the emails it sends you |
| SimpleFIN Bridge | about $15/year | Connects your banks read-only; it can't move money |

## 1. Turn two things on in Claude

1. **Settings > Capabilities:** turn on **Code execution and file creation**. Inari's skills need it.
2. **Settings > Connectors:** connect **Google Drive**, so Claude can read and write your Inari sheet.

## 2. Add the Inari plugin

1. In Claude, open **Customize > Plugins** and add a marketplace from GitHub: `ChrisHudak/inari`.
2. Install **inari**.
3. Turn on **Sync automatically** for the marketplace, so you get improvements without doing anything.

## 3. Start

Open a new chat and say: **"Set up Inari."** Claude walks you through everything else:

- **Copying the Inari sheet into your Google Drive.** Google shows a "hasn't verified this app" warning when you first authorize it. That's normal for a personal script running in your own account: click Advanced, then Go to Inari.
- **A short interview:** your household, home, accounts and debts.
- **Connecting your banks** at bridge.simplefin.org. You paste the setup token into the sheet's own Inari menu, never into a chat.

When your history has loaded, Inari emails you that **Part 2** is ready. Open Claude and say **"Inari, part 2."**

## What you'll get

- **Sunday afternoon:** a one-minute weekly email covering spending vs plan, bills coming up and anything that needs you.
- **The 1st of each month:** your P&L, net worth and goal progress.
- **Alerts** only when something needs attention: low balance ahead, a large or new recurring charge, a promo rate ending, a bank link that needs a re-login.
- **January:** a year-in-review summary with a list for tax time.
- **Any time:** ask Claude things like "why was November high?" or "can we afford the trip in March?"

## Two people, one household

Each of you uses your own Claude with the plugin, pointed at the same sheet. Share the sheet with your partner (edit access) in Google Sheets. Only one of you connects the bank and turns on the automation. Both of you get the emails.

## Privacy

- Your data stays in your Google account and your Claude account.
- The bank connection is read-only and stored inside your sheet. Anyone you give **edit** access to the sheet can use it, so share edit access only within your household.
- Inari helps with budgeting and planning. It isn't a licensed financial advisor.

## Updates

The Claude side updates itself. When the sheet has an update, Claude tells you, and you click **Inari > Update Inari…** in the sheet. It takes a few seconds, and if the new version fails its own check, Inari switches back by itself.
