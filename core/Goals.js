// Goal progress. Pure computeGoal; refreshGoals writes the results back to
// the Goals tab (Monthly needed, Current, Progress, Status).

function monthsBetween(fromYmd, toYmd) {
  var a = fromYmd.slice(0, 7), b = toYmd.slice(0, 7);
  var n = (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + (Number(b.slice(5, 7)) - Number(a.slice(5, 7)));
  return n;
}

// The Account cell can name one account, several separated by commas, or a
// group: "All credit cards", "All loans", "All debts", "All savings".
// Returns the summed balance, or null when nothing it names has a balance.
var GOAL_GROUPS = {
  'all credit cards': function (k) { return k === 'Credit card'; },
  'all loans': function (k) { return isDebtKind(k) && k !== 'Credit card'; },
  'all debts': function (k) { return isDebtKind(k); },
  'all savings': function (k) { return k === 'Savings'; },
};

function goalAccountBalance(spec, accountsByName) {
  var key = String(spec || '').trim().toLowerCase();
  if (!key) return null;
  var picked = [];
  if (GOAL_GROUPS[key]) {
    Object.keys(accountsByName).forEach(function (n) {
      var a = accountsByName[n];
      if (a.Sync !== 'Ignore' && a.Sync !== 'Pending review' && GOAL_GROUPS[key](a.Kind)) picked.push(a);
    });
  } else {
    String(spec).split(',').forEach(function (n) { var a = accountsByName[n.trim()]; if (a) picked.push(a); });
  }
  var total = 0, any = false;
  picked.forEach(function (a) { if (a.Balance !== '' && !isNaN(Number(a.Balance))) { total += Number(a.Balance); any = true; } });
  return any ? total : null;
}

function computeGoal(goal, accountsByName, today) {
  var type = goal.Type || 'Savings';
  var isDebt = type === 'Debt payoff';
  var linked = goal.Account ? goalAccountBalance(goal.Account, accountsByName) : null;
  var current = linked !== null ? linked : (goal.Current === '' || goal.Current === undefined ? NaN : Number(goal.Current));
  var target = isDebt ? 0 : Number(goal['Target amount']);
  var start = goal['Starting amount'] === '' ? NaN : Number(goal['Starting amount']);
  var out = { current: isNaN(current) ? '' : round2(current), progress: '', monthlyNeeded: '', status: '' };
  if (isNaN(current)) { out.status = goal.Account ? 'Account not found' : 'Enter a current amount or link an account'; return out; }
  if (!isDebt && !(target > 0)) { out.status = 'Set a target amount'; return out; }

  var remaining = isDebt ? current : target - current;
  if (isDebt) out.progress = start > 0 ? Math.max(0, Math.min(1, (start - current) / start)) : '';
  else out.progress = Math.max(0, Math.min(1, current / target));
  if (remaining <= 0) { out.status = 'Done'; out.monthlyNeeded = 0; return out; }

  var td = goal['Target date'];
  if (!td) { out.status = 'Set a target date'; return out; }
  var monthsLeft = Math.max(1, monthsBetween(today, td));
  out.monthlyNeeded = round2(remaining / monthsLeft);
  if (td < today) { out.status = 'Past target date'; return out; }

  var sd = goal['Start date'];
  if (!sd || isNaN(start) || sd >= td) { out.status = 'Needs ' + money(out.monthlyNeeded) + '/mo'; return out; }
  var f = Math.max(0, Math.min(1, daysBetween(sd, today) / daysBetween(sd, td)));
  var expected = start + (target - start) * f;
  var behind = isDebt ? current - expected : expected - current;
  out.status = behind > 1 ? 'Behind by ' + money(behind) : 'On track';
  return out;
}

function refreshGoals() {
  var today = formatYmd(new Date(), sheetTz());
  var byName = {};
  readTable(TABS.accounts).forEach(function (a) { byName[a.Account] = a; });
  readTable(TABS.goals).forEach(function (g) {
    if (!g.Goal) return;
    var r = computeGoal(g, byName, today);
    updateRow(TABS.goals, g._row, { 'Monthly needed': r.monthlyNeeded, Current: r.current, Progress: r.progress, Status: r.status });
  });
}
