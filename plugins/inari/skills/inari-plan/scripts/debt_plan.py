#!/usr/bin/env python3
"""Compare paying off debts highest-rate-first (avalanche) vs smallest-balance-first (snowball).

Usage:
  python3 debt_plan.py --budget 1200 --debt "Card A" 4200 22.99 120 --debt "Loan" 14000 6.5 420

--debt NAME BALANCE APR_PERCENT MIN_PAYMENT   (repeat for each debt)
--budget  total per month put toward all debts (defaults to the sum of minimums)
"""
import argparse
import json

MAX_MONTHS = 1200


def simulate(debts, order, budget):
    bal = [d["balance"] for d in debts]
    rate = [d["apr"] / 100 / 12 for d in debts]
    mins = [d["min"] for d in debts]
    interest = 0.0
    month = 0
    paid_off = {}
    while any(b > 0.005 for b in bal) and month < MAX_MONTHS:
        month += 1
        left = budget
        for i, b in enumerate(bal):
            if b > 0:
                it = b * rate[i]
                interest += it
                bal[i] += it
        for i, b in enumerate(bal):
            if b > 0:
                pay = min(mins[i], b)
                bal[i] -= pay
                left -= pay
        for i in order:
            if left <= 0:
                break
            if bal[i] > 0:
                pay = min(left, bal[i])
                bal[i] -= pay
                left -= pay
        for i, b in enumerate(bal):
            if b <= 0.005 and i not in paid_off:
                paid_off[i] = month
    if month >= MAX_MONTHS:
        return {"months": None, "total_interest": None, "payoff_order": [], "note": "Never pays off at this budget: payments don't cover the interest."}
    seq = sorted(paid_off.items(), key=lambda kv: kv[1])
    return {
        "months": month,
        "years": round(month / 12, 1),
        "total_interest": round(interest, 2),
        "payoff_order": [{"debt": debts[i]["name"], "paid_off_month": m} for i, m in seq],
    }


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--debt", nargs=4, action="append", metavar=("NAME", "BALANCE", "APR", "MIN"), required=True)
    p.add_argument("--budget", type=float)
    a = p.parse_args()
    debts = [{"name": n, "balance": float(b), "apr": float(r), "min": float(m)} for n, b, r, m in a.debt]
    debts = [d for d in debts if d["balance"] > 0]
    minimums = sum(d["min"] for d in debts)
    budget = a.budget if a.budget is not None else minimums
    if budget < minimums:
        print(json.dumps({"error": f"Budget ${budget:,.0f} is below the total of minimum payments (${minimums:,.0f})."}))
        return
    idx = list(range(len(debts)))
    avalanche = simulate(debts, sorted(idx, key=lambda i: -debts[i]["apr"]), budget)
    snowball = simulate(debts, sorted(idx, key=lambda i: debts[i]["balance"]), budget)
    out = {"monthly_budget": budget, "sum_of_minimums": minimums, "avalanche": avalanche, "snowball": snowball}
    if avalanche["total_interest"] is not None and snowball["total_interest"] is not None:
        out["avalanche_saves"] = round(snowball["total_interest"] - avalanche["total_interest"], 2)
        out["month_difference"] = snowball["months"] - avalanche["months"]
    print(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()
