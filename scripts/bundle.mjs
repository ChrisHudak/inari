// Builds the single-file Inari code that households' sheets download and run
// (through the shell in apps-script/Shell.js). The core files are joined in
// name order, the same order the tests load them, and the result returns
// every top-level function plus INARI_VERSION.
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const coreDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'core');

export function buildBundle() {
  const files = readdirSync(coreDir).filter((f) => /^[A-Za-z]+\.js$/.test(f)).sort();
  const names = new Set();
  const parts = files.map((f) => {
    const src = readFileSync(join(coreDir, f), 'utf8');
    for (const m of src.matchAll(/^function ([A-Za-z_$][\w$]*)\s*\(/gm)) {
      if (names.has(m[1])) throw new Error(`function ${m[1]} is defined twice (second time in ${f})`);
      names.add(m[1]);
    }
    return `// ---- ${f} ----\n${src.replace(/\r\n/g, '\n')}`;
  });
  const list = [...names].sort();
  const footer = '\n// ---- exports ----\nvar MENU_HANDLERS = {\n' +
    list.map((n) => `  ${n}: ${n},`).join('\n') +
    '\n};\nvar __exports = {};\nfor (var __k in MENU_HANDLERS) __exports[__k] = MENU_HANDLERS[__k];\n' +
    '__exports.INARI_VERSION = INARI_VERSION;\nreturn __exports;\n';
  const text = '// Inari code bundle, built from core/ by scripts/release.mjs. Do not edit.\n' + parts.join('\n') + footer;
  return { text, sha256: createHash('sha256').update(text, 'utf8').digest('hex'), files, functions: list.length };
}
