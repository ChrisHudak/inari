---
name: inari-sort
description: Sort uncategorized Inari transactions and teach Inari new merchant rules. Use when the user says "sort my new charges", "categorize my transactions", or the weekly email says transactions need a category, or when a transaction is in the wrong category. Follow the inari skill's rules and sheet map.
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
