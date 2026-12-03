// Pure helpers. No Google services here, so tests can run them in Node.
// Dates move around as 'YYYY-MM-DD' strings; months as 'YYYY-MM'.

function round2(n) {
  return Math.round(Number(n) * 100) / 100;
}

function ymdFromEpoch(epochSec, tz) {
  return formatYmd(new Date(Number(epochSec) * 1000), tz);
}

function formatYmd(d, tz) {
  if (typeof Utilities !== 'undefined' && Utilities.formatDate) {
    return Utilities.formatDate(d, tz || 'UTC', 'yyyy-MM-dd');
  }
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

// Anything a sheet cell might hold (Date, 'YYYY-MM-DD', '12/3/2026') to 'YYYY-MM-DD'.
function toYmd(v, tz) {
  if (!v) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v.getTime()) ? '' : formatYmd(v, tz);
  var s = String(v).trim();
  var m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return m[1] + '-' + m[2] + '-' + m[3];
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return m[3] + '-' + pad2(m[1]) + '-' + pad2(m[2]);
  return '';
}

function pad2(n) {
  n = String(n);
  return n.length < 2 ? '0' + n : n;
}

function addDays(ymd, n) {
  var d = new Date(Date.parse(ymd + 'T12:00:00Z') + n * 864e5);
  return d.toISOString().slice(0, 10);
}

function daysBetween(a, b) {
  return Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
}

function monthOf(ymd) {
  return String(ymd).slice(0, 7);
}

function addMonths(month, n) {
  var y = Number(month.slice(0, 4));
  var m = Number(month.slice(5, 7)) - 1 + n;
  y += Math.floor(m / 12);
  m = ((m % 12) + 12) % 12;
  return y + '-' + pad2(m + 1);
}

function lastDayOfMonth(month) {
  var y = Number(month.slice(0, 4));
  var m = Number(month.slice(5, 7));
  var d = new Date(Date.UTC(y, m, 0));
  return d.toISOString().slice(0, 10);
}

function monthsRange(fromMonth, toMonth) {
  var out = [];
  for (var m = fromMonth; m <= toMonth; m = addMonths(m, 1)) out.push(m);
  return out;
}

function monthLabel(month) {
  var names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return names[Number(month.slice(5, 7)) - 1] + ' ' + month.slice(0, 4);
}

function money(n, opts) {
  n = Number(n) || 0;
  var neg = n < 0;
  var abs = Math.abs(n);
  var cents = opts && opts.cents;
  var s = abs.toFixed(cents ? 2 : 0).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return (neg ? '-$' : '$') + s;
}

function pct(n) {
  if (n === null || n === undefined || isNaN(n)) return '-';
  return Math.round(n * 100) + '%';
}

function escapeHtml(s) {
  return String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Bank descriptions to a short, stable merchant name:
// "PURCHASE AUTHORIZED ON 10/09 SQ *BLUE BOTTLE 8473629 OAKLAND CA" -> "BLUE BOTTLE OAKLAND CA"
function cleanMerchant(desc) {
  return String(desc || '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .replace(/\b(PURCHASE AUTHORIZED ON|RECURRING PAYMENT AUTHORIZED ON|POS PURCHASE|DEBIT CARD PURCHASE|PURCHASE|AUTHO\w*)\b/g, ' ')
    .replace(/\b\d{2}\/\d{2}(\/\d{2,4})?\b/g, ' ')
    .trim()
    .replace(/^(RECURRING PAYMENT|RECURRING|SEQ|INTL ON|SQ \*|TST\* ?|SP |PY \*|CK\*|IN \*|PP\*|PAYPAL \*|DD \*|SQU\*)\s+/, '')
    .replace(/^(SQ \*|TST\* ?|SP |PY \*|CK\*|IN \*|PP\*|PAYPAL \*|DD \*|SQU\*)\s*/, '')
    .replace(/\b[A-Z0-9]*\d[A-Z0-9]{5,}\b/g, ' ')
    .replace(/#\s*\d+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 4)
    .join(' ');
}

function semverGreater(a, b) {
  var pa = String(a || '0').replace(/^v/, '').split('.').map(Number);
  var pb = String(b || '0').replace(/^v/, '').split('.').map(Number);
  for (var i = 0; i < 3; i++) {
    var x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
}
