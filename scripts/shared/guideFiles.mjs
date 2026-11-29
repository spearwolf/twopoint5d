// The guides of the library, in reading order: the files of `packages/twopoint5d/docs/` that
// are written for its users. `packages/twopoint5d/docs/guides.json` holds the list once, for
// the catalog check, the check of the guides' links and the site, which renders them at
// /docs/<guide>/. `architecture.md` and the proposals are written for maintainers and stay out.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';

const guidesFile = fileURLToPath(new URL('../../packages/twopoint5d/docs/guides.json', import.meta.url));

/** @type {readonly string[]} */
export const GUIDE_FILES = Object.freeze(JSON.parse(fs.readFileSync(guidesFile, 'utf8')));
