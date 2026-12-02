// Prints the notes of one release for its GitHub page: the version's section of CHANGELOG.md, the installers to
// download, and a link to the full list of changes. The release workflow publishes them with the release; a tag
// without a section in CHANGELOG.md fails the build, so no release goes out without notes.
// Usage: node scripts/release-notes.mjs v0.9.10 [--check]
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = 'https://github.com/kaanisthatyou/rumpus';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** The body of `## [version]` (or `## version`) up to the next version heading or the link list. */
export function section(changelog, version) {
  const lines = changelog.split('\n');
  const head = new RegExp(`^## \\[?${version.replace(/\./g, '\\.')}\\]?( |$)`);
  const start = lines.findIndex((l) => head.test(l));
  if (start < 0) return undefined;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith('## ') || /^\[[^\]]+\]: /.test(l));
  return (end < 0 ? rest : rest.slice(0, end)).join('\n').trim();
}

/** The tag before this one in the changelog's order (newest first), for the compare link. */
export function previous(changelog, version) {
  const versions = [...changelog.matchAll(/^## \[?([0-9][^\] ]*)\]?/gm)].map((m) => m[1]);
  const at = versions.indexOf(version);
  return at >= 0 ? versions[at + 1] : undefined;
}

export function notes(changelog, tag) {
  const version = tag.replace(/^v/, '');
  const body = section(changelog, version);
  if (!body) return undefined;
  const before = previous(changelog, version);
  const file = (name) => `[${name}](${REPO}/releases/download/${tag}/${name})`;
  return [
    body,
    '',
    '## Install',
    '',
    '| Platform | Download |',
    '| --- | --- |',
    `| Windows 10/11 (x64) | ${file(`Rumpus-Setup-${version}.exe`)} |`,
    `| Linux (x64), any distribution | ${file(`Rumpus-${version}-x86_64.AppImage`)} |`,
    `| Debian, Ubuntu (x64) | ${file(`Rumpus-${version}-amd64.deb`)} |`,
    '',
    'An installed Rumpus updates itself. Rumpus drives the CLIs already on the computer (Claude Code, Codex): it',
    'needs one of them signed in, and never reads or copies their logins.',
    '',
    before && before !== '0.1.0'
      ? `**Full changelog:** [v${before}...${tag}](${REPO}/compare/v${before}...${tag})`
      : `**Full changelog:** [CHANGELOG.md](${REPO}/blob/${tag}/CHANGELOG.md)`,
  ].join('\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const tag = process.argv[2];
  if (!tag) {
    console.error('usage: node scripts/release-notes.mjs <tag> [--check]');
    process.exit(2);
  }
  const text = notes(readFileSync(join(root, 'CHANGELOG.md'), 'utf8'), tag);
  if (!text) {
    console.error(`CHANGELOG.md has no section for ${tag}`);
    process.exit(1);
  }
  if (!process.argv.includes('--check')) process.stdout.write(`${text}\n`);
}
