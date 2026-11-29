// The text of a guide's heading by its slug, for the links an atlas page draws to the guides. Each
// guide is rendered once for all pages of the build.
import {getCollection, render} from 'astro:content';

const headingsOfGuide = new Map<string, Promise<Map<string, string>>>();

async function readHeadings(guideId: string): Promise<Map<string, string>> {
  const entry = (await getCollection('guides')).find(({id}) => id === guideId);
  if (!entry) throw new Error(`guideHeadings: no guide ${guideId}`);
  const {headings} = await render(entry);
  return new Map(headings.map(({slug, text}) => [slug, text]));
}

/** The heading a `guide` ref of an entry, `<file>.md#<anchor>`, points at. */
export async function guideHeadingText(ref: string): Promise<string> {
  const [file = '', anchor = ''] = ref.split('#');
  const guideId = file.replace(/\.md$/, '');
  let headings = headingsOfGuide.get(guideId);
  if (!headings) {
    headings = readHeadings(guideId);
    headingsOfGuide.set(guideId, headings);
  }
  const text = (await headings).get(anchor);
  if (text === undefined) throw new Error(`guideHeadings: ${ref} names no heading of the guide`);
  return text;
}
