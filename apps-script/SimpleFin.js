// SimpleFIN Bridge client (https://www.simplefin.org/protocol.html).
// Read-only: the access URL can see balances and transactions, never move money.
// The access URL is kept in Script Properties, which only people with edit
// access to this sheet can reach.

var SFIN_PROP = 'simplefin_access_url';
var SFIN_WINDOW_DAYS = 45; // the Bridge warns above 45 days per request
var SFIN_MAX_BACK_DAYS = 89;

function httpFetch(url, opts) {
  if (typeof INARI_HTTP_OVERRIDE === 'function') return INARI_HTTP_OVERRIDE(url, opts || {});
  var params = { muteHttpExceptions: true, followRedirects: true };
  for (var k in (opts || {})) params[k] = opts[k];
  var res = UrlFetchApp.fetch(url, params);
  return { status: res.getResponseCode(), text: res.getContentText() };
}

function b64decode(s) {
  var t = String(s).replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  while (t.length % 4) t += '=';
  return Utilities.newBlob(Utilities.base64Decode(t)).getDataAsString();
}
function b64encode(s) {
  return Utilities.base64Encode(s);
}

// Apps Script has no URL class and UrlFetchApp ignores credentials in a URL,
// so split "https://user:pass@host/path" into a base URL and an auth header.
function splitAccessUrl(raw) {
  var m = String(raw || '').trim().match(/^https:\/\/([^:@\/]+):([^@\/]+)@(.+?)\/?$/);
  if (!m) throw new Error('The SimpleFIN access link is not in the expected https://user:pass@host form.');
  return {
    base: 'https://' + m[3],
    headers: { Authorization: 'Basic ' + b64encode(decodeURIComponent(m[1]) + ':' + decodeURIComponent(m[2])) },
  };
}

// A setup token is base64 of a one-time claim URL. POSTing to it returns
// the long-lived access URL. Each token works once.
function claimSetupToken(token) {
  var claimUrl;
  try {
    claimUrl = b64decode(token).trim();
  } catch (e) {
    throw new Error("That doesn't look like a SimpleFIN setup token. Copy the whole token from bridge.simplefin.org.");
  }
  if (!/^https:\/\//.test(claimUrl)) throw new Error("That doesn't look like a SimpleFIN setup token. Copy the whole token from bridge.simplefin.org.");
  var res = httpFetch(claimUrl, { method: 'post', payload: '' });
  if (res.status === 403) throw new Error('SimpleFIN says this token was already used. Create a new setup token at bridge.simplefin.org.');
  if (res.status < 200 || res.status >= 300) throw new Error('SimpleFIN claim failed (HTTP ' + res.status + ').');
  var access = String(res.text).trim();
  splitAccessUrl(access); // validates
  return access;
}

function sfinAccessUrl() {
  if (typeof INARI_SFIN_URL_OVERRIDE === 'string') return INARI_SFIN_URL_OVERRIDE;
  return PropertiesService.getScriptProperties().getProperty(SFIN_PROP) || '';
}

// Request windows covering startYmd..todayYmd, each at most 45 days.
function sfinWindows(startYmd, todayYmd) {
  var earliest = addDays(todayYmd, -SFIN_MAX_BACK_DAYS);
  if (startYmd < earliest) startYmd = earliest;
  var out = [];
  for (var s = startYmd; s <= todayYmd; s = addDays(s, SFIN_WINDOW_DAYS)) {
    var e = addDays(s, SFIN_WINDOW_DAYS);
    if (e > addDays(todayYmd, 1)) e = addDays(todayYmd, 1);
    out.push([s, e]);
  }
  return out;
}

function ymdToEpoch(ymd) {
  return Math.floor(Date.parse(ymd + 'T00:00:00Z') / 1000);
}

// Returns {accounts: [...], errors: [...]}, transactions merged per account
// across windows. balancesOnly skips transactions entirely.
function sfinFetchAccounts(opts) {
  opts = opts || {};
  var raw = sfinAccessUrl();
  if (!raw) throw new Error('No bank connection yet. Use Inari > Connect bank (SimpleFIN) first.');
  var conn = splitAccessUrl(raw);
  var windows = opts.balancesOnly ? [null] : sfinWindows(opts.startYmd, opts.todayYmd);

  var byId = {};
  var order = [];
  var errors = {};
  windows.forEach(function (w) {
    var qs = w ? '?start-date=' + ymdToEpoch(w[0]) + '&end-date=' + ymdToEpoch(w[1]) : '?balances-only=1';
    var res = httpFetch(conn.base + '/accounts' + qs, { method: 'get', headers: conn.headers });
    if (res.status === 403) throw new Error('SimpleFIN refused the saved bank connection (it may have been revoked). Create a new setup token at bridge.simplefin.org and use Inari > Connect bank again.');
    if (res.status === 402) throw new Error('SimpleFIN says the subscription needs attention (payment required). Check your account at bridge.simplefin.org.');
    if (res.status < 200 || res.status >= 300) throw new Error('SimpleFIN request failed (HTTP ' + res.status + ').');
    var body = JSON.parse(res.text);
    (body.errors || []).forEach(function (e) { errors[typeof e === 'string' ? e : (e && e.msg) || JSON.stringify(e)] = true; });
    (body.accounts || []).forEach(function (a) {
      var prev = byId[a.id];
      if (!prev) {
        prev = byId[a.id] = shallowCopy(a);
        prev.transactions = [];
        order.push(a.id);
      } else if ((a['balance-date'] || 0) > (prev['balance-date'] || 0)) {
        prev.balance = a.balance;
        prev['available-balance'] = a['available-balance'];
        prev['balance-date'] = a['balance-date'];
      }
      var seen = {};
      prev.transactions.forEach(function (t) { seen[t.id] = true; });
      (a.transactions || []).forEach(function (t) { if (!seen[t.id]) prev.transactions.push(t); });
    });
  });
  return { accounts: order.map(function (id) { return byId[id]; }), errors: Object.keys(errors) };
}

function shallowCopy(o) {
  var c = {};
  for (var k in o) c[k] = o[k];
  return c;
}
