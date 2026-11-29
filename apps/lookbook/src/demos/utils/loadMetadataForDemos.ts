import tagCategoriesJson from '../../data/tag-categories.json' with {type: 'json'};
import {baseUrl, makeUrl} from './makeUrl.js';

export interface IDemo {
  id: string;
  title: string;
  shortDescription?: string;
  description?: string;
  url: string;
  href: string;
  /**
   * `<name>.webp` in `public/images/demo-preview/`, `<name>` being the demo page; written by
   * `pnpm lookbook:generate-previews`.
   */
  previewImage: string;
  tags?: string[];
  /**
   * Position of the demo among the others, ascending; 0 when missing, like the `order`
   * of a tag category.
   */
  order?: number;
}

export interface ITag {
  demoIds: Set<string>;
  relatedTags: Set<string>;
}

interface ICategory {
  name: string;
  description?: string;
  order?: number;
  tagId?: string;
  includeTags: string[];
  tags: string[];
}

const hiddenTags = new Set(tagCategoriesJson.hiddenTags || []);

const tagCategories: Map<string, ICategory> = new Map();

tagCategoriesJson.categories.forEach((category) => {
  tagCategories.set(category.name, {
    ...category,
    tags: [],
  });
});

const tags: Map<string, {demoIds: Set<string>; relatedTags: Set<string>}> = new Map();

const demos = Object.entries(
  import.meta.glob('../../pages/lookbook/demos/*.json', {
    eager: true,
  }),
).map(([filepath, json]: [string, any]) => {
  const id = filepath.replace(/.*\/([^/.]+)\.json$/, '$1');
  if (json.tags) {
    json.tags.forEach((tag: string) => {
      if (hiddenTags.has(tag)) {
        return; // Skip hidden tags
      }
      if (!tags.has(tag)) {
        tags.set(tag, {demoIds: new Set(), relatedTags: new Set()});
      }
      const meta = tags.get(tag)!;
      meta.demoIds.add(id);
      json.tags.filter((t: string) => t !== tag && !hiddenTags.has(t)).forEach((t: string) => meta.relatedTags.add(t));
    });
  }
  // a copy: json.tags is the array of the imported metadata module
  return {
    ...json,
    id,
    href: makeUrl(json.url),
    // the id keeps the underscore of `_<name>.json`; the image is named after the page
    previewImage: `${id.replace(/^_/, '')}.webp`,
    tags: json.tags ? [...json.tags].sort() : undefined,
  };
}) as IDemo[];

// sort() is stable: demos with the same order keep the alphabetical order of their files
demos.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

const uniqTagKeys = Array.from(tags.keys()).sort();

const defaultCategory: ICategory = {
  ...tagCategoriesJson.defaultCategory,
  includeTags: [],
  tags: [],
};

uniqTagKeys.forEach((tag) => {
  let foundCategory = false;
  for (const category of tagCategories.values()) {
    if (category.includeTags.includes(tag)) {
      category.tags.push(tag);
      foundCategory = true;
      break;
    }
  }
  if (!foundCategory) {
    if (!tagCategories.has(defaultCategory.name)) {
      tagCategories.set(defaultCategory.name, defaultCategory);
    }
    tagCategories.get(defaultCategory.name)!.tags.push(tag);
  }
});

export const loadMetadataForDemos = () => ({
  baseUrl,
  demos,
  tags,
  uniqTagKeys,
  tagCategories: Array.from(tagCategories.values()).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
});
