// Loads every Apps Script file into one Node vm context (Apps Script shares
// one global scope across files) with stand-ins for Google's Utilities, so
// the pure logic can be tested without Google.
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps-script');

export function load(extra = {}) {
  const Utilities = {
    base64Decode: (s) => [...Buffer.from(s, 'base64')],
    base64Encode: (s) => Buffer.from(s, 'utf8').toString('base64'),
    newBlob: (bytes) => ({ getDataAsString: () => Buffer.from(bytes).toString('utf8') }),
    formatDate: (d, tz, fmt) => {
      if (fmt !== 'yyyy-MM-dd') throw new Error('stub only formats yyyy-MM-dd');
      return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    },
  };
  const ctx = vm.createContext({ Utilities, console, ...extra });
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.js')).sort()) {
    vm.runInContext(readFileSync(join(dir, f), 'utf8'), ctx, { filename: f });
  }
  // Top-level `var`/`function` land on the context; return a proxy that also
  // reaches anything else by evaluating its name.
  return new Proxy(ctx, { get: (t, k) => (k in t ? t[k] : vm.runInContext(String(k), ctx)) });
}
