// The latest published version of the library, read from its changelog: what the atlas marks as new.
import {getEntry} from 'astro:content';
import {readChangelog} from './changelog';

export async function latestRelease(): Promise<string> {
  const html = (await getEntry('changelog', 'changelog'))?.rendered?.html;
  if (!html) throw new Error('latestRelease: CHANGELOG.md of the library was not loaded');
  const release = readChangelog(html).releases.find(({date}) => date);
  if (!release) throw new Error('latestRelease: CHANGELOG.md of the library has no release with a date');
  return release.version;
}
