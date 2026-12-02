import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module without types
import { notes, previous, section } from '../release-notes.mjs';

const changelog = readFileSync(join(__dirname, '../../CHANGELOG.md'), 'utf8');
const version: string = JSON.parse(readFileSync(join(__dirname, '../../apps/desktop/package.json'), 'utf8')).version;

describe('release notes', () => {
  it('has a section for the app version, so the release workflow can publish it', () => {
    expect(section(changelog, version)).toMatch(/^### /);
  });

  it('takes one version section, without the next one or the link list', () => {
    const text = '## [1.1.0] - x\n\n### Fixed\n- b\n\n## [1.0.0] - y\n\n### Added\n- a\n\n[1.1.0]: link\n';
    expect(section(text, '1.1.0')).toBe('### Fixed\n- b');
    expect(section(text, '1.0.0')).toBe('### Added\n- a');
    expect(section(text, '1.0')).toBeUndefined();
    expect(previous(text, '1.1.0')).toBe('1.0.0');
  });

  it('adds the installers of the tag and the compare link', () => {
    const body = notes('## [1.1.0] - x\n\n- b\n\n## [1.0.0] - y\n\n- a\n', 'v1.1.0');
    expect(body).toContain('/releases/download/v1.1.0/Rumpus-Setup-1.1.0.exe');
    expect(body).toContain('/compare/v1.0.0...v1.1.0');
    expect(notes('## [1.1.0] - x\n', 'v2.0.0')).toBeUndefined();
  });
});
