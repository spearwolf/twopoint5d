// The Astro integration that holds the built site to its URL contract (`urlContract.ts`): once the
// build has written the site, it gathers the pages and their ids, the record of
// `published-urls.txt`, the site URLs the package links to and the links of the site itself, and
// fails the build with every offence.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import type {AstroIntegration} from 'astro';
import {builtPages, checkUrlContract, htmlIds, htmlLinks, parseRecord, siteUrlsIn} from './urlContract.js';

/** @returns the files below `dir`, relative to it, with forward slashes */
const filesBelow = (dir: string): string[] =>
  fs
    .readdirSync(dir, {recursive: true, withFileTypes: true})
    .flatMap((entry) =>
      entry.isFile() ? [path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/')] : [],
    );

// The files that carry the package's links into the site. A dist/ built without the agent package
// would hand over none of its links, and the check of the record would pass without them.
const PACKAGE_FILES = ['README-pkg.md', 'CHANGELOG.md', 'dist/CAPABILITIES.md', 'dist/skills/using-twopoint5d/SKILL.md'];

/** @returns the texts of the package that may link the site: its README, its changelog and every Markdown file of its dist/ */
const packageTexts = (packageDir: string): string[] => {
  for (const file of PACKAGE_FILES) {
    const full = path.join(packageDir, file);
    if (!fs.existsSync(full)) {
      throw new Error(
        `urlContract: ${full} is missing, so the links of the package would go unchecked — build the library before the site (pnpm build:twopoint5d)`,
      );
    }
  }
  const dist = path.join(packageDir, 'dist');
  return [
    path.join(packageDir, 'README-pkg.md'),
    path.join(packageDir, 'CHANGELOG.md'),
    ...filesBelow(dist)
      .filter((file) => file.endsWith('.md'))
      .map((file) => path.join(dist, file)),
  ].map((file) => fs.readFileSync(file, 'utf8'));
};

/** Fails `astro build` when a URL of the record, of the package or of the site leads to no built page. */
export function urlContract(): AstroIntegration {
  let root = '';
  let origin = '';
  return {
    name: 'url-contract',
    hooks: {
      'astro:config:done': ({config}) => {
        if (!config.site) throw new Error('urlContract: the `site` option of astro.config.mjs is missing');
        root = fileURLToPath(config.root);
        origin = new URL(config.site).origin;
      },
      'astro:build:done': ({dir, logger}) => {
        const outDir = fileURLToPath(dir);
        const files = filesBelow(outDir);
        const read = (file: string): string => fs.readFileSync(path.join(outDir, file), 'utf8');

        const htmlFileOf = new Map(
          files.filter((file) => file.endsWith('.html')).map((file) => [builtPages([file]).values().next().value ?? '', file]),
        );
        const idsCache = new Map<string, ReadonlySet<string>>();
        const idsOf = (page: string): ReadonlySet<string> | undefined => {
          const file = htmlFileOf.get(page);
          if (file === undefined) return undefined;
          let ids = idsCache.get(page);
          if (!ids) idsCache.set(page, (ids = htmlIds(read(file))));
          return ids;
        };

        const siteLinks = files.flatMap((file) => {
          if (file.endsWith('.html')) return htmlLinks(read(file));
          if (file.endsWith('.txt')) return siteUrlsIn(read(file), origin);
          return [];
        });
        const packageLinks = packageTexts(path.resolve(root, '../../packages/twopoint5d')).flatMap((text) =>
          siteUrlsIn(text, origin),
        );
        const recordFile = path.join(root, 'published-urls.txt');
        if (!fs.existsSync(recordFile)) throw new Error(`urlContract: ${recordFile} is missing — restore it from git`);
        const record = parseRecord(fs.readFileSync(recordFile, 'utf8'));

        const offences = checkUrlContract({record, packageLinks, siteLinks, pages: builtPages(files), idsOf});
        if (offences.length > 0) {
          throw new Error(`urlContract: ${offences.length} URL(s) break the contract of the site\n${offences.join('\n')}`);
        }
        logger.info(
          `${record.length} recorded URLs, ${new Set(packageLinks).size} package links and ${new Set(siteLinks).size} site links lead to built pages`,
        );
      },
    },
  };
}
