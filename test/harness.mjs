// Loads every Apps Script file into one Node vm context (Apps Script shares
// one global scope across files) with stand-ins for Google's Utilities, so
// the pure logic can be tested without Google.
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createHash } from 'node:crypto';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'core');
const shellFile = join(dirname(fileURLToPath(import.meta.url)), '..', 'apps-script', 'Shell.js');

function utilities() {
  return {
    DigestAlgorithm: { SHA_256: 'sha256' },
    Charset: { UTF_8: 'utf8' },
    // Apps Script returns signed bytes.
    computeDigest: (alg, text) => [...createHash(alg).update(text, 'utf8').digest()].map((b) => (b > 127 ? b - 256 : b)),
    base64Decode: (s) => [...Buffer.from(s, 'base64')],
    base64Encode: (s) => Buffer.from(s, 'utf8').toString('base64'),
    newBlob: (bytes) => ({ getDataAsString: () => Buffer.from(bytes).toString('utf8') }),
    formatDate: (d, tz, fmt) => {
      if (fmt !== 'yyyy-MM-dd') throw new Error('stub only formats yyyy-MM-dd');
      return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    },
  };
}

// The sheet's script as Google runs it: only the shell. The Inari code comes
// from the release bundle the shell downloads.
export function loadShell(extra = {}) {
  const ctx = vm.createContext({ Utilities: utilities(), console, ...extra });
  vm.runInContext(readFileSync(shellFile, 'utf8'), ctx, { filename: 'Shell.js' });
  return new Proxy(ctx, { get: (t, k) => (k in t ? t[k] : vm.runInContext(String(k), ctx)) });
}

export function load(extra = {}) {
  const Utilities = utilities();
  const ctx = vm.createContext({ Utilities, console, ...extra });
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.js')).sort()) {
    vm.runInContext(readFileSync(join(dir, f), 'utf8'), ctx, { filename: f });
  }
  // Top-level `var`/`function` land on the context; return a proxy that also
  // reaches anything else by evaluating its name.
  return new Proxy(ctx, { get: (t, k) => (k in t ? t[k] : vm.runInContext(String(k), ctx)) });
}
