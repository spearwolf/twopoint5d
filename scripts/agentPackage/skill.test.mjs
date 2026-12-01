import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {describe, it} from 'node:test';
import {fileURLToPath} from 'node:url';
import {parse} from 'yaml';
import {forEachLineOutsideFences, markdownAnchors} from '../catalog/markdown.mjs';
import {readCatalog} from '../catalog/readCatalog.mjs';
import {SITE_ORIGIN} from './siteOrigin.mjs';

// The skill is installed on its own, out of the npm package or copied into `.claude/skills/`:
// a link that leaves its folder resolves to nothing there.
const skillDir = fileURLToPath(new URL('../../packages/twopoint5d/skills/using-twopoint5d/', import.meta.url));
const docsDir = fileURLToPath(new URL('../../packages/twopoint5d/docs/', import.meta.url));

/**
 * @param {string} dir
 * @returns {string[]} every `.md` below `dir`, relative to it in POSIX form
 */
function markdownFiles(dir) {
  return fs
    .readdirSync(dir, {recursive: true, encoding: 'utf8'})
    .filter((name) => name.endsWith('.md'))
    .map((name) => name.split(path.sep).join('/'))
    .sort();
}

/**
 * The targets of the inline links outside fenced blocks and code spans.
 * @param {string} markdown
 * @returns {string[]}
 */
function inlineLinks(markdown) {
  /** @type {string[]} */
  const lines = [];
  forEachLineOutsideFences(markdown, (line) => lines.push(line));
  const text = lines.join('\n');
  const inlineLink = /`(?:[^`\n]|\n(?![ \t]*\n))*`|\[[^\]]*\]\(\s*<?([^)\s>]+)/g;
  return [...text.matchAll(inlineLink)].map((match) => match[1]).filter((url) => url !== undefined);
}

const files = markdownFiles(skillDir);
const skill = fs.readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8');
const links = files.flatMap((file) =>
  inlineLinks(fs.readFileSync(path.join(skillDir, file), 'utf8')).map((url) => ({file, url})),
);

describe('the skill using-twopoint5d', () => {
  it('the frontmatter names the skill and describes it in 1 to 1024 characters', () => {
    const match = /^---\n([\s\S]*?)\n---\n/.exec(skill);
    assert.ok(match, 'SKILL.md starts with a frontmatter');
    const data = /** @type {{name?: unknown, description?: unknown}} */ (parse(match[1] ?? ''));
    assert.equal(data.name, 'using-twopoint5d');
    assert.equal(typeof data.description, 'string');
    const description = /** @type {string} */ (data.description);
    assert.ok(description.length >= 1 && description.length <= 1024, `description of ${description.length} characters`);
  });

  it('SKILL.md has at most 200 lines', () => {
    const count = skill.split('\n').length - (skill.endsWith('\n') ? 1 : 0);
    assert.ok(count <= 200, `SKILL.md has ${count} lines`);
  });

  it('every link is an https URL or a file inside the folder', () => {
    assert.ok(links.length > 0);
    for (const {file, url} of links) {
      if (url.startsWith('https://')) continue;
      assert.ok(!/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith('/'), `${file}: ${url} is no https URL`);
      assert.ok(!url.split('/').includes('..'), `${file}: ${url} climbs with ../`);
      const linked = url.split('#')[0];
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), linked || path.posix.basename(file)));
      assert.ok(fs.existsSync(path.join(skillDir, target)), `${file}: ${url} names no file of the skill`);
    }
  });

  it('every atlas link names an entry of the catalog', () => {
    const {entries} = readCatalog();
    const pages = new Set(
      entries.map((entry) => {
        const data = /** @type {{topic: string, id: string}} */ (entry.data);
        return `${SITE_ORIGIN}/atlas/${data.topic}/${data.id}/`;
      }),
    );
    const atlasLinks = links.filter(({url}) => url.startsWith(`${SITE_ORIGIN}/atlas/`));
    assert.ok(atlasLinks.length > 0);
    for (const {file, url} of atlasLinks) {
      assert.ok(pages.has(url), `${file}: ${url} is no page of the atlas`);
    }
  });

  it('every docs link names a guide and one of its headings', () => {
    const guides = /** @type {string[]} */ (JSON.parse(fs.readFileSync(path.join(docsDir, 'guides.json'), 'utf8')));
    /** @type {Map<string, Set<string>>} */
    const anchors = new Map(
      guides.map((guide) => [guide.replace(/\.md$/, ''), markdownAnchors(fs.readFileSync(path.join(docsDir, guide), 'utf8'))]),
    );
    for (const {file, url} of links.filter(({url}) => url.startsWith(`${SITE_ORIGIN}/docs/`))) {
      const match = /^\/docs\/([a-z0-9-]+)\/(?:#(.+))?$/.exec(url.slice(SITE_ORIGIN.length));
      assert.ok(match, `${file}: ${url} is not /docs/<guide>/#<anchor>`);
      const headings = anchors.get(match[1] ?? '');
      assert.ok(headings, `${file}: ${url} names no guide`);
      if (match[2] !== undefined) assert.ok(headings.has(match[2]), `${file}: ${url} names no heading of the guide`);
    }
  });
});
