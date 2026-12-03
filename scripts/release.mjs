// Prepare a release: stamp the version from package.json everywhere it
// appears, copy the changelog into the plugin, build release/core.js (the
// code sheets download) and write release/latest.json (how they find it).
//
//   npm version patch --no-git-tag-version   # or minor / major
//   npm run release
//   then commit, tag v<version>, and push the tag together with main.
//
// It refuses while the template link is still a placeholder (pass
// --allow-placeholder to stamp anyway for local testing).
import { readFileSync, writeFileSync, readdirSync, mkdirSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { buildBundle } from './bundle.mjs';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const p = (...x) => join(root, ...x);
const version = JSON.parse(readFileSync(p('package.json'), 'utf8')).version;
const tag = 'v' + version;

const edit = (file, fn) => {
  const before = readFileSync(p(file), 'utf8');
  const after = fn(before);
  if (after !== before) writeFileSync(p(file), after);
};
const json = (file, fn) => edit(file, (s) => JSON.stringify(fn(JSON.parse(s)), null, 2) + '\n');

edit('core/Config.js', (s) => s.replace(/var INARI_VERSION = '[^']*';/, `var INARI_VERSION = '${version}';`));
json('plugins/inari/.claude-plugin/plugin.json', (o) => ({ ...o, version }));
json('.claude-plugin/marketplace.json', (o) => ({ ...o, plugins: o.plugins.map((x) => ({ ...x, version })) }));
edit('plugins/inari/skills/inari/SKILL.md', (s) => s.replace(/release version \(`[^`]*`\)/, `release version (\`${version}\`)`));
edit('plugins/inari/skills/inari-update/SKILL.md', (s) => s.replace(/release version: \*\*[^*]*\*\*/, `release version: **${version}**`));
mkdirSync(p('plugins/inari/skills/inari-update/references'), { recursive: true });
copyFileSync(p('CHANGELOG.md'), p('plugins/inari/skills/inari-update/references/CHANGELOG.md'));

const changelog = readFileSync(p('CHANGELOG.md'), 'utf8');
const section = changelog.split(/^## /m).find((s) => s.startsWith(version + '\n') || s.startsWith(version + ' '));
if (!section) throw new Error(`CHANGELOG.md has no "## ${version}" section. Add one first.`);
const notes = section.split('\n').slice(1).join('\n').trim();

// The bundle is what sheets download; latest.json carries its fingerprint.
// minShell: raise it (and SHELL_VERSION in apps-script/Shell.js) only when a
// release cannot run in older shells, e.g. it needs a new Google permission.
const bundle = buildBundle();
const minShell = 1;
mkdirSync(p('release'), { recursive: true });
writeFileSync(p('release/core.js'), bundle.text);
writeFileSync(p('release/latest.json'), JSON.stringify({ version, tag, notes, bundle: 'release/core.js', sha256: bundle.sha256, minShell }, null, 2) + '\n');
const files = bundle.files;

const placeholder = readFileSync(p('plugins/inari/skills/inari-setup/SKILL.md'), 'utf8').includes('TEMPLATE_COPY_LINK');
if (placeholder && !process.argv.includes('--allow-placeholder')) {
  console.error('Stamped files, but the template link in inari-setup/SKILL.md is still TEMPLATE_COPY_LINK. See docs/MAINTAINER.md step 1.');
  process.exit(1);
}
console.log(`Release ${tag} prepared (${files.length} core files, ${bundle.text.length} characters, sha256 ${bundle.sha256.slice(0, 12)}…). Next: npm test, commit, git tag ${tag}, push main and the tag together.`);
