// The sources the site renders from outside the app: the guides of the library under /docs/, its
// feature catalog under /atlas/ and its changelog at /changelog/. The paths are relative to the root
// of the app.
import {defineCollection} from 'astro:content';
import {glob} from 'astro/loaders';
import {z} from 'astro/zod';
import {GUIDES} from './site/guides';

const guides = defineCollection({
  loader: glob({base: '../../packages/twopoint5d/docs', pattern: GUIDES.map(({file}) => file)}),
});

// one entry, the whole file; `src/site/changelog.ts` cuts it into its releases
const changelog = defineCollection({
  loader: glob({base: '../../packages/twopoint5d', pattern: 'CHANGELOG.md'}),
});

// `scripts/catalog/catalog.test.mjs` holds every entry to the rules of `catalog/README.md`; this
// schema only types the frontmatter for the pages
const catalog = defineCollection({
  loader: glob({base: '../../packages/twopoint5d/catalog', pattern: '*/*.md'}),
  schema: z.object({
    id: z.string(),
    title: z.string(),
    topic: z.string(),
    since: z.string(),
    sinceIgnore: z.array(z.string()).optional(),
    exports: z.array(z.string()).nonempty(),
    assets: z.array(z.string()).optional(),
    builds: z.array(z.string()).optional(),
    demos: z.array(z.string()).optional(),
    guide: z.array(z.string()).optional(),
    combinesWith: z.array(z.object({id: z.string(), why: z.string()})).optional(),
    variants: z.array(z.object({name: z.string(), description: z.string(), demo: z.string().optional()})).optional(),
  }),
});

export const collections = {guides, changelog, catalog};
