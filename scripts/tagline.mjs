// The one sentence that says what Rumpus is lives in brand/tagline.json. This writes it into the README, the landing
// page (its first screen and what search engines and link previews read) and llms.txt.
// Usage: node scripts/tagline.mjs   (after editing brand/tagline.json)
import { readFileSync, writeFileSync } from 'node:fs';

const file = (path) => new URL(`../${path}`, import.meta.url);
const { en, tr } = JSON.parse(readFileSync(file('brand/tagline.json'), 'utf8'));

/** Puts `text` between what `before` ends with and `after` starts with; a place that is gone is an error. */
function put(path, places) {
  let s = readFileSync(file(path), 'utf8');
  for (const [before, after, text] of places) {
    const start = s.indexOf(before);
    const from = start + before.length;
    const to = s.indexOf(after, from);
    if (start < 0 || to < 0) throw new Error(`${path}: no place for the sentence after ${before}`);
    s = s.slice(0, from) + text + s.slice(to);
  }
  writeFileSync(file(path), s);
}

const attr = en.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
put('README.md', [['<!-- tagline -->\n', '\n<!-- /tagline -->', `**${en}**`]]);
put('site/llms.txt', [['> ', '\n', en]]);
put('site/index.html', [
  ['name="description"\n      content="', '"', attr],
  ['property="og:description"\n      content="', '"', attr],
  ['data-t="hero.lead">', '</p>', en],
]);
put('site/app.js', [["'hero.lead':\n    '", "',\n", tr.replaceAll("'", '’')]]);
