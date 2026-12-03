// Alerts: only when something needs attention, at most one email a day, and
// the same alert is not repeated within 7 days.

function computeAlerts(d) {
  var out = [];
  var today = d.today;
  var low = Number(d.lowBalanceThreshold) || 0;
  var big = Number(d.largeChargeThreshold) || 0;
  var soon = upcomingPayments(d.bills, [], today, 7);

  d.accounts.forEach(function (a) {
    if (CASH_KINDS.indexOf(a.Kind) === -1 || a.Sync === 'Ignore' || a.Balance === '' || !low) return;
    var due = d.bills.filter(function (b) { return b.Account === a.Account; }).map(function (b) { return b.Bill; });
    var dueAmt = soon.filter(function (p) { return due.indexOf(p.what) !== -1; }).reduce(function (s, p) { return s + p.amount; }, 0);
    var projected = Number(a.Balance) - dueAmt;
    if (projected < low) {
      out.push({ key: 'low:' + a.Account, text: a.Account + ' is ' + (dueAmt ? 'projected at ' + money(projected) + ' after bills due this week' : 'at ' + money(Number(a.Balance))) + ', below your ' + money(low) + ' threshold.' });
    }
  });

  (d.newRows || []).forEach(function (r) {
    if (big && r.Type === 'Expense' && -Number(r.Amount) >= big) {
      out.push({ key: 'large:' + r['Source ID'], text: 'Large charge: ' + money(-Number(r.Amount), { cents: true }) + ' at ' + r.Merchant + ' (' + r.Account + ', ' + r.Date + ').' });
    }
  });

  findNewRecurring(d.ledger, d.newRows || [], today).forEach(function (s) {
    out.push({ key: 'recurring:' + s.merchant, text: 'New recurring charge: ' + s.merchant + ', about ' + money(s.amount, { cents: true }) + ' a month since ' + s.since + '.' });
  });

  d.accounts.forEach(function (a) {
    var p = a['Promo ends'];
    if (p && p >= today && p <= addDays(today, 60) && Number(a.Balance) > 0) {
      out.push({ key: 'promo:' + a.Account + ':' + p, text: 'The promo rate on ' + a.Account + ' ends ' + p + ' with ' + money(Number(a.Balance)) + ' still on it.' });
    }
  });
  soon.forEach(function (p) {
    if (big && p.amount >= big) out.push({ key: 'due:' + p.what + ':' + p.due, text: p.what + ' (' + money(p.amount) + ') is due ' + p.due + '.' });
  });

  (d.feedErrors || []).forEach(function (e) {
    out.push({ key: 'feed:' + e, text: 'Bank connection needs attention: ' + e + ' Fix it at bridge.simplefin.org (usually a re-login).' });
  });
  d.accounts.forEach(function (a) {
    if (a.Sync === 'Transactions' && a['Balance date'] && a['Balance date'] < addDays(today, -5)) {
      out.push({ key: 'stale:' + a.Account, text: a.Account + ' has not updated since ' + a['Balance date'] + '. Its bank link may need a re-login at bridge.simplefin.org.' });
    }
  });
  (d.newAccounts || []).forEach(function (a) {
    out.push({ key: 'newacct:' + a['SimpleFIN ID'], text: 'A new bank account showed up: ' + a.Account + '. Tell Inari in Claude whose it is, or set Sync on the Accounts tab.' });
  });
  return out;
}

// A merchant whose charges first appeared within ~70 days, at least twice,
// about a month apart, for about the same amount, with a charge in this sync.
function findNewRecurring(ledger, newRows, today) {
  var fresh = {};
  newRows.forEach(function (r) { if (r.Type === 'Expense' && r.Merchant) fresh[r.Merchant] = true; });
  var out = [];
  Object.keys(fresh).forEach(function (m) {
    var hits = ledger.concat(newRows).filter(function (r) { return r.Merchant === m && r.Type === 'Expense'; });
    var seen = {};
    hits = hits.filter(function (r) { var k = r['Source ID'] || r.Date + r.Amount; if (seen[k]) return false; seen[k] = true; return true; });
    hits.sort(function (a, b) { return a.Date < b.Date ? -1 : 1; });
    if (hits.length < 2 || hits[0].Date < addDays(today, -70)) return;
    for (var i = 1; i < hits.length; i++) {
      var gap = daysBetween(hits[i - 1].Date, hits[i].Date);
      var a1 = -Number(hits[i - 1].Amount), a2 = -Number(hits[i].Amount);
      if (gap < 25 || gap > 35 || Math.abs(a1 - a2) > 0.1 * Math.max(a1, a2)) return;
    }
    out.push({ merchant: m, amount: -Number(hits[hits.length - 1].Amount), since: hits[0].Date });
  });
  return out;
}

function sendAlerts(alerts) {
  if (String(getSetting('alerts')).toLowerCase() === 'off' || !alerts.length) return 0;
  var props = PropertiesService.getScriptProperties();
  var sent = JSON.parse(props.getProperty('alerts_sent') || '{}');
  var today = formatYmd(new Date(), sheetTz());
  var fresh = alerts.filter(function (a) { return !sent[a.key] || sent[a.key] < addDays(today, -7); });
  if (!fresh.length) return 0;
  var body = '<ul>' + fresh.map(function (a) { return '<li style="margin-bottom:8px">' + escapeHtml(a.text) + '</li>'; }).join('') + '</ul>';
  sendMail(fresh.length === 1 ? 'Heads up: ' + fresh[0].text.slice(0, 70) : fresh.length + ' things need a look', wrapEmail('Heads up', today, body));
  fresh.forEach(function (a) { sent[a.key] = today; });
  Object.keys(sent).forEach(function (k) { if (sent[k] < addDays(today, -60)) delete sent[k]; });
  props.setProperty('alerts_sent', JSON.stringify(sent));
  return fresh.length;
}
