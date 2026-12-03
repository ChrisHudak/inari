---
name: inari-plan
description: Answer household money questions and plan with Inari. Use for "why was this month high", "can we afford X", debt payoff plans (avalanche vs snowball), adding or changing goals, reviewing a weekly or monthly Inari email, updating home or vehicle values, or setting next year's goals. Follow the inari skill's rules, sheet map and playbook.
---

# Questions and planning

Always start from the sheet, never from memory. Read what the question needs: the Month view or P&L for totals, the Ledger for the transactions behind a number, Accounts and the Balance Sheet for balances, and Goals, Profile and Notes for context.

## Common asks

**"Why was <month> high?"** Compare each group to its 3-month average. Name the 2–3 biggest differences, and the transactions behind each (merchant, date, amount). Say whether each looks like a one-off or a trend.

**"Can we afford <thing>?"**
1. Get the cost (ask if needed) and whether it's one-time or monthly.
2. One-time: compare it to cash on hand minus the cash cushion goal, and to the monthly money left over. Say which goals it would delay, and by how long.
3. Monthly: subtract it from the average money left over and re-check the goals (playbook reality check).
4. Answer yes, no, or yes-if, with the trade-off in numbers. If it becomes a goal, ask shared or private before adding it.

**Debt payoff plan:** run `scripts/debt_plan.py` with the debts from Accounts (balance, APR, minimum payment) and the monthly amount they can put toward debt:
```
python3 scripts/debt_plan.py --budget 1200 --debt "Freedom (Sam)" 4200 22.99 120 --debt "Truck loan" 14000 6.5 420
```
It prints avalanche (highest rate first) and snowball (smallest balance first) with months to debt-free, total interest and payoff order. Explain the difference in dollars, then let them choose. Save the choice to Notes and the Goals tab.

**Add or change a goal:** gather the same details as Part 2, Step 6, and run the reality check. Write the goal to the Goals tab (Start date = today, Starting amount = the current amount).

**Quarterly values:** ask for home, vehicle and other manual values. A recent estimate or a statement photo is fine. Update Balance and Balance date on Accounts.

**"Set next year's goals" (January):** read last year's year-end numbers from the P&L and Balance Sheet. Celebrate what got done, mark finished goals Done in Notes, carry the rest forward, and add new ones with the reality check. Suggest they run **Inari > Close a year (archive)…** if they haven't yet.

**A weekly or monthly email question:** the numbers come from the Month view and P&L. Answer from those, and explain anything flagged in red.

## Answer shape

Lead with the answer and its number, then 2–4 lines of why, then the next step. Offer a table only when comparing several items. Save any decision to Notes.
