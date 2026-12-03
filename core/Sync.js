// Daily bank sync: SimpleFIN -> Ledger, Accounts balances, month-end
// Balances log snapshot. planSync/planSnapshot are pure (tested in Node);
// runSync does the I/O.

var ROUTINE_REFRESH_DAYS = 14; // routine syncs re-read 2 weeks; Source IDs make it idempotent

function guessKind(feedAcct) {
  var name = String((feedAcct.name || '') + ' ' + ((feedAcct.org && feedAcct.org.name) || '')).toLowerCase();
  var bal = Number(feedAcct.balance);
  if (/mortgage|home loan|heloc/.test(name)) return 'Mortgage';
  if (/loan|auto|vehicle|student/.test(name)) return 'Loan';
  if (/401k|401\(k\)|403b|\bira\b|roth|pension|retire/.test(name)) return 'Retirement';
  if (/brokerage|invest|individual|trading/.test(name)) return 'Investment';
  if (/saving|money market|hysa/.test(name)) return 'Savings';
  if (/card|visa|mastercard|amex|express|discover|credit/.test(name) || bal < 0) return 'Credit card';
  return 'Checking';
}

function feedAccountLabel(a) {
  var inst = (a.org && (a.org.name || a.org.domain)) || 'Bank';
  return (inst + ' ' + (a.name || '')).replace(/\s+/g, ' ').trim();
}

// For the Balance column: debts are stored as the positive amount owed.
function normalizedBalance(kind, feedBalance) {
  var b = round2(Number(feedBalance));
  if (isNaN(b)) return '';
  return isDebtKind(kind) ? Math.abs(b) : b;
}

// input: {feed: {accounts, errors}, accounts: Accounts rows, existingIds: {sourceId:true},
//         rules: Rules rows, lastSynced: {feedId: ymd}, today, tz}
function planSync(input) {
  var tz = input.tz || 'UTC';
  var byFeedId = {};
  input.accounts.forEach(function (r) {
    var id = String(r['SimpleFIN ID'] || '').trim();
    if (id) byFeedId[id] = r;
  });
  var existing = input.existingIds || {};
  var out = { newAccounts: [], accountUpdates: [], ledgerRows: [], perAccount: [], needsSorting: 0, largeCharges: [], errors: input.feed.errors || [], syncedIds: [] };

  input.feed.accounts.forEach(function (a) {
    var row = byFeedId[a.id];
    var balDate = a['balance-date'] ? ymdFromEpoch(a['balance-date'], tz) : input.today;
    if (!row) {
      var kind = guessKind(a);
      out.newAccounts.push({
        Account: feedAccountLabel(a), Owner: '', Kind: kind, Institution: (a.org && a.org.name) || '',
        Sync: 'Pending review', 'SimpleFIN ID': a.id, Balance: normalizedBalance(kind, a.balance), 'Balance date': balDate,
        Notes: 'New from the bank feed. Confirm the name, owner and kind, then set Sync.',
      });
      out.perAccount.push({ account: feedAccountLabel(a), status: 'new, pending review' });
      return;
    }
    var mode = row.Sync || 'Pending review';
    if (mode === 'Ignore') return;
    out.accountUpdates.push({ _row: row._row, Balance: normalizedBalance(row.Kind, a.balance), 'Balance date': balDate });
    if (mode !== 'Transactions') {
      out.perAccount.push({ account: row.Account, status: mode === 'Balance only' ? 'balance updated' : mode });
      return;
    }
    var added = 0, dup = 0;
    (a.transactions || []).forEach(function (t) {
      if (t.pending) return;
      var sourceId = a.id + ':' + t.id;
      if (existing[sourceId]) { dup++; return; }
      var amount = round2(Number(t.amount));
      if (isNaN(amount)) return;
      var description = String(t.description || t.payee || t.memo || '').replace(/\s+/g, ' ').trim();
      if (!description) return;
      var date = ymdFromEpoch(Number(t.transacted_at || t.posted), tz);
      var merchant = cleanMerchant(t.payee || description) || cleanMerchant(description);
      var cat = categorizeTxn({ merchant: merchant, description: description, amount: amount }, input.rules);
      existing[sourceId] = true;
      if (!cat.category && cat.type !== 'Transfer') out.needsSorting++;
      var lr = {
        Date: date, Month: monthOf(date), Account: row.Account, Merchant: merchant, Description: description,
        Amount: amount, Group: cat.group, Category: cat.category, Type: cat.type, Person: row.Owner || '', Notes: '', 'Source ID': sourceId,
      };
      out.ledgerRows.push(lr);
      if (cat.type === 'Expense' && input.largeChargeThreshold && -amount >= input.largeChargeThreshold) out.largeCharges.push(lr);
      added++;
    });
    out.syncedIds.push(a.id);
    out.perAccount.push({ account: row.Account, status: 'synced', added: added, alreadyHad: dup });
  });

  out.ledgerRows.sort(function (x, y) { return x.Date < y.Date ? -1 : x.Date > y.Date ? 1 : 0; });
  return out;
}

// How far back this sync must read: accounts never synced get the full
// backfill, the rest a routine 2-week refresh.
function syncStartDate(accounts, lastSynced, today, backfillDays) {
  var start = addDays(today, -ROUTINE_REFRESH_DAYS);
  accounts.forEach(function (r) {
    var id = String(r['SimpleFIN ID'] || '').trim();
    if (!id || r.Sync !== 'Transactions') return;
    var from = lastSynced[id] ? addDays(lastSynced[id], -ROUTINE_REFRESH_DAYS) : addDays(today, -Math.min(backfillDays || SFIN_MAX_BACK_DAYS, SFIN_MAX_BACK_DAYS));
    if (from < start) start = from;
  });
  return start;
}

// On or after the 1st, record last month's closing balances once.
// Last month's closing balance for every account that doesn't have one yet.
// Normally that's all of them on the first sync of a month. An account that
// arrives later (matched during setup, or added by hand) gets its month-end
// estimated: today's balance with the transactions since month-end taken
// back out. `ledger` only needs Date, Account and Amount.
function planSnapshot(accounts, balancesRows, today, ledger) {
  var month = addMonths(monthOf(today), -1);
  var end = lastDayOfMonth(month);
  var logged = {};
  balancesRows.forEach(function (r) { if (String(r.Month) === month) logged[r.Account] = true; });
  var rows = [];
  accounts.forEach(function (r) {
    if (!r.Account || logged[r.Account] || r.Sync === 'Ignore' || r.Sync === 'Pending review') return;
    var bal = Number(r.Balance);
    if (r.Balance === '' || isNaN(bal)) return;
    var side = isDebtKind(r.Kind) ? 'Debt' : isAssetKind(r.Kind) ? 'Asset' : '';
    if (!side) return;
    var feed = r['SimpleFIN ID'] && r.Sync !== 'Manual';
    var source = feed ? 'Bank feed' : 'Manual';
    var asOf = String(r['Balance date'] || '');
    if (feed && asOf > end && r.Sync === 'Transactions' && ledger) {
      // Undo what posted after month-end. Debts are stored as amounts owed,
      // so a charge (negative) after month-end means less was owed then.
      var since = 0;
      ledger.forEach(function (t) { if (t.Account === r.Account && String(t.Date) > end) since += Number(t.Amount) || 0; });
      bal = side === 'Debt' ? bal + since : bal - since;
      source = 'Estimated from bank feed';
    } else if (feed && asOf > end) {
      source = 'Bank feed, as of ' + asOf;
    }
    rows.push({ Month: month, 'As of': end, Account: r.Account, Kind: r.Kind, Side: side, Balance: round2(bal), Source: source });
  });
  return rows;
}

// ---- I/O -------------------------------------------------------------------

function runSync(opts) {
  opts = opts || {};
  if (getSetting('archive') === 'Yes') return { skipped: 'archived copy' };
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return { skipped: 'another sync is running' };
  try {
    var tz = sheetTz();
    var today = formatYmd(new Date(), tz);
    var props = PropertiesService.getScriptProperties();
    var lastSynced = JSON.parse(props.getProperty('last_synced') || '{}');
    var accounts = readTable(TABS.accounts);
    var ledger = readTable(TABS.ledger, { columns: ['Source ID'] });
    var existingIds = {};
    ledger.forEach(function (r) { if (r['Source ID']) existingIds[r['Source ID']] = true; });

    var feed = sfinFetchAccounts({ startYmd: syncStartDate(accounts, lastSynced, today, Number(getSetting('backfill_days')) || SFIN_MAX_BACK_DAYS), todayYmd: today });
    var plan = planSync({
      feed: feed, accounts: accounts, existingIds: existingIds, rules: readTable(TABS.rules),
      lastSynced: lastSynced, today: today, tz: tz, largeChargeThreshold: Number(getSetting('large_charge_threshold')) || 0,
    });

    if (plan.newAccounts.length) appendObjects(TABS.accounts, plan.newAccounts);
    plan.accountUpdates.forEach(function (u) { updateRow(TABS.accounts, u._row, { Balance: u.Balance, 'Balance date': u['Balance date'] }); });
    if (plan.ledgerRows.length) appendObjects(TABS.ledger, plan.ledgerRows);
    plan.syncedIds.forEach(function (id) { lastSynced[id] = today; });
    props.setProperty('last_synced', JSON.stringify(lastSynced));

    var snap = planSnapshot(readTable(TABS.accounts), readTable(TABS.balances), today, readTable(TABS.ledger));
    if (snap.length) appendObjects(TABS.balances, snap);

    var summary = plan.ledgerRows.length + ' new transactions, ' + plan.needsSorting + ' need sorting' +
      (plan.newAccounts.length ? ', ' + plan.newAccounts.length + ' new accounts to review' : '') +
      (plan.errors.length ? ', bank messages: ' + plan.errors.join(' | ') : '') + (snap.length ? ', month-end balances recorded' : '');
    setSetting('last_sync', new Date());
    setSetting('last_sync_result', summary);
    return { ok: true, summary: summary, plan: plan, snapshot: snap.length };
  } catch (e) {
    setSetting('last_sync', new Date());
    setSetting('last_sync_result', 'FAILED: ' + e.message);
    throw e;
  } finally {
    lock.releaseLock();
  }
}
