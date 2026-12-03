---
name: inari-part2
description: Part 2 of Inari setup. Use when the user says "Inari part 2", got the "Part 2 of setup is ready" email, or wants to tailor their categories or set their financial goals for the first time. Studies their real spending and asks pointed questions, then sets categories, bills, debt details and goals. Follow the inari skill's rules and sheet map.
---

# Inari setup, Part 2: pointed questions

By now the Ledger has about 3 months of history. Study it first, then ask only what it raises. **Never ask people to guess what they spend; tell them, and ask whether that's right.** About 15 minutes.

## Step 0: Study the data (before your first question)

Read Ledger, Accounts, Bills, Categories, Rules, Profile and Notes. With code execution, compute from the last full months:
- Income by month and its pattern (pay dates, irregular deposits)
- Spending by group and by merchant
- Recurring charges: the same merchant at about the same amount about monthly
- Uncategorized rows grouped by merchant
- Anything unusual: a big one-off, a category that stopped or started, a new merchant type that suggests a life change

Give a 3–4 line overview first: "Over Sept–Nov you averaged $8,400 in and $7,100 out, so about $1,300 left over a month (15%). Here's what I'd like to check with you."

## Step 1: Categories

Propose categories from what they actually buy: "You spend about $380 a month at Chewy and a vet clinic. Want a Pets category under Personal and shopping?" "$600 at marinas and fuel docks. Is that a boat?"
- Keep the 12 groups. Aim for 3–5 categories per group. Before adding one, check whether an existing category fits, and merge near-duplicates.
- Never rename or remove rows with Tax = Yes.
- Write the changes to Categories. Then sort the uncategorized rows the way `inari-sort` does, and add Rules for repeat merchants.

## Step 2: Recurring charges

"I found 14 subscriptions totaling $212 a month: [list with amounts]. Any you forgot about or want to cancel?"
- Add the ones that are bills to the Bills tab (insurance, utilities, phone, rent): amount and due day.
- Cancelling is their call. Note any they plan to cancel in Notes.

## Step 3: Income

Confirm the pattern you saw: "Paychecks land on the 1st and 15th, plus irregular deposits from Acme LLC. Is that side income?"
Fix the categories on those rows and add Rules. Save the pattern to Profile (Section "Income").

## Step 4: Debt details

For every debt account (balance > 0), fill in Accounts: `APR %`, `Min payment`, `Due day`, `Promo ends`.
- A statement photo is the easiest source. Say which statement and date you read.
- If a 0% promo exists, ask what the rate becomes afterward. Put it in Notes.

## Step 5: Accounts not listed, and life circumstances

- Transfers to or from accounts that aren't on Accounts: "Money goes to 'Vanguard' every month. Should I track that account?"
- Changes the data suggests: "Childcare stopped in August. Did something change?" "Big Home Depot months in spring. Is there an ongoing project?"

Save the answers to Profile or Notes.

## Step 6: Goals

1. **Other conversations (ask once per person):** "Can I use what I know from your other Claude conversations to suggest goals?" Save the answer to Profile ("Use other conversations: Yes/No (name)"). If yes, and memory or past chats are available, suggest money-related goals from them, each as a question. Ask shared or private before anything goes in the sheet (rule 5).
2. **Pick goal types:** pay down debt, emergency fund, retirement, save for something (vacation, car, down payment, wedding, project), other (college, giving, irregular-bills fund).
3. **Details by type:**
   - Debt: which debts; fastest payoff (highest rate first) or quick wins (smallest balance first); target debt-free date.
   - Emergency fund: how many months of expenses; which account holds it.
   - Retirement: current contributions; employer match and whether they get all of it.
   - Savings: what, how much, by when; separate account or just tracked.
4. **Rank them:** "If money is tight in a month, which goal gets paid first?" Offer the suggested order from `references/playbook.md` (in the `inari` skill) as a default they can change.
5. **Reality check:** add up what the goals need per month against the average money left over. If it doesn't fit, follow the playbook's reality check: show the gap and offer options.
6. Write each goal to the Goals tab: Goal, Type, Target amount, Target date, Account, Start date (today), Starting amount (the current balance), Priority, Notes. Ask them to click **Inari > Refresh…**, or wait for the monthly run, to compute progress.

## Step 7: Plan amounts and style

- Set `Monthly plan` on Categories from the 3-month averages, adjusted for what they just decided ("Dining out $640 → $500 to fund the trip"). Confirm the total against income minus goal contributions.
- Style: how hands-on Inari should be, how often to check in, and how to deliver bad news. Save to Profile (Section "Style").
- Alerts: confirm `low_balance_threshold` and `large_charge_threshold` in Settings.

## Step 8: Daily sorting while you're away

New merchants show up every week. Offer to have Claude sort them every morning, even with their computer off:

1. Explain in one line: "Every morning after your bank sync, Claude sorts any new charges and learns each new merchant. Sunday's email shows what it decided, and you just tell me if something's wrong."
2. If they want it, help them make a **scheduled task** in the Claude app (Scheduled in the sidebar, then New task). If you can create scheduled tasks yourself in this app, offer to do it for them; otherwise walk them through it:
   - **Name:** Inari daily sort
   - **Instructions:** `Inari scheduled sort: sort my new Inari charges in unattended mode. My Inari sheet: <their sheet's link>`
   - **When:** every day at 7:00 AM (their sheet syncs the bank at 6).
   - It must run in the cloud (the default on Pro, Max and Ultra plans), so it works with the computer off.
3. Scheduled runs can't click "Allow". When the app asks about Google Sheets tools for the task, they choose to always allow them. On a work account whose organization requires approval for every change, an admin has to relax that (Organization settings > Capabilities > Tool approvals) or the task will stop at the first change.
4. Suggest they click **Run now** once and check the Notes tab for the "Scheduled sort: …" line, so they know it works.
5. Save to Profile (Section "Sorting"): "Daily scheduled sort: on (7:00 AM)" or "off".

## Close

- Set Settings `setup_stage` = `Done`.
- Summarize in 5 lines or fewer: net worth today (assets minus debts from Accounts), monthly money left over, goals in priority order, whether daily sorting is on, and the first weekly email date (Sunday afternoon).
- Add a Note: "Part 2 done", with the key decisions.
- List any open questions saved to Notes.
- Remind them once: Inari helps with budgeting and planning and isn't a licensed financial advisor.
