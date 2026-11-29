import guideFiles from '../../../../packages/twopoint5d/docs/guides.json' with {type: 'json'};

/** A guide of the library: `id` is its page at /docs/<id>/, `file` its name in `packages/twopoint5d/docs/`. */
export interface Guide {
  id: string;
  file: string;
}

/** The guides, in the reading order of `packages/twopoint5d/docs/guides.json`. */
export const GUIDES: readonly Guide[] = guideFiles.map((file) => ({id: file.replace(/\.md$/, ''), file}));
