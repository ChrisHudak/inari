---
name: inari-sort
description: Sort uncategorized Inari transactions and teach Inari new merchant rules. Use when the user says "sort my new charges", "categorize my transactions", for the household's daily "Inari scheduled sort" task (unattended: no questions), when the weekly email says transactions need a category, or when a merchant or transaction is in the wrong category ("Inari, X should be Y"). Follow the inari skill's rules and sheet map.
---

# Sorting transactions

The daily sync sorts known merchants by rule. You handle the rest, then add rules so next time it's automatic.

1. **Find the rows:** Ledger rows where `Category` is blank and `Type` is not `Transfer`. Also check anything the user says is wrong.
2. **Group them by merchant.** For each merchant decide:
   - **Obvious** (a grocery chain, a gas station, a known subscription): sort it without asking.
   - **Ambiguous** (Amazon, Venmo, Zelle, Costco, a person's name, a check): ask, in one batch: "Three I'm unsure about: $64 to MYSTERY MERCHANT LLC on Dec 1, $200 Venmo to Alex on Nov 28, Check #1043 $1,500. What were these?"
3. **Write the categories** into the Ledger rows (`Group`, `Category`, and `Type` when it's actually Income or Transfer). Use only categories that exist on the Categories tab. If none fits, propose a new category and add it first.
4. **Add a Rule** when a merchant will clearly repeat with the same meaning: Match = a distinctive part of the merchant name (not so short it matches other merchants), Group, Category, Type when not Expense, Added by = "Claude", Added = today. **Don't add rules for** Amazon, Venmo, Zelle, PayPal, checks, ATM withdrawals, or a person's name; those vary every time.
5. **Transfers:** money moving between their own accounts, card payments, and contributions to savings or investment accounts are `Transfer` with no category. If a transfer goes to an account Inari doesn't track, ask whether to add it to Accounts.
6. **Refunds** stay `Expense` with a positive amount, in the category of what was returned.
7. **Splitting a transaction** (one Costco run that's half groceries, half household goods): change the original row's Amount to the first part, and append a manual row for the second part with the same Date, Month, Account and Merchant, Notes "Split from <Source ID>", and Source ID `manual-YYYYMMDD-n`. Confirm the two parts add up to the original.
8. **Report back in one line:** "Sorted 23 transactions, added 4 rules (Chewy, Blue Bottle, Comcast, City Water). 2 left for you: …"

## Scheduled runs (unattended)

When the request comes from the household's scheduled task ("Inari scheduled sort", or it says scheduled or unattended), nobody is there to answer. Do the best you can and let them correct you later:

1. Do steps 1–7 above **without asking anything.** For an ambiguous merchant, pick the most likely category from the merchant name, the amount, the household's past rows for similar merchants, and their Profile. Leave a row blank only when there is nothing to go on (a check, a payment to a person's name with no history). Those show up in the weekly email for the household.
2. **Never change a row that already has a category, or a Rule added by anyone other than `Claude (auto)`.** The household's own choices always win.
3. On every row you sorted by guessing rather than by an obvious merchant, add to the row's `Notes`: "Claude's guess (scheduled sort)".
4. New Rules from a scheduled run get `Added by` = `Claude (auto)` and `Added` = today. The Sunday email lists them under "Sorted for you this week" so the household can check them.
5. Write all changes in as few calls as possible (one range per column block), so the run stays short.
6. Add one row to Notes: Who `Claude (auto)`, "Scheduled sort: sorted N transactions, added M rules, K left for you", Source `scheduled sort`.
7. End with that same one line. No questions, no suggestions.

## Corrections

When someone says a merchant or charge is wrong ("Inari, Chewy should be Pets", "that Costco run was groceries"):

1. Fix the Rule: set its Group, Category and Type, and change `Added by` to their first name and `Added` to today, so scheduled runs never change it back. If there was no rule and the merchant repeats, add one.
2. Fix every Ledger row from that merchant that was sorted automatically (by the rule, or with a "Claude's guess" note), and remove the guess note. Leave rows they categorized themselves alone, unless they say to change those too.
3. Say what changed in one line: "Fixed Chewy: Pets now, 14 charges moved from Shopping."
4. If the same kind of mistake keeps happening (say, every pharmacy going to Shopping), save the pattern to Profile (Section "Sorting preferences") and follow it from then on, in scheduled runs too.
