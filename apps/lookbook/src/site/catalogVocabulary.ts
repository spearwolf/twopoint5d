// The vocabulary of the feature catalog in the order its files give it: the topics in the order a
// reader meets them, the kinds of art and of builds in the order of `kinds.yaml`. Astro's `file()`
// loader would hand them back sorted by id, so they are parsed here.
import {parse} from 'yaml';
import kindsYaml from '../../../../packages/twopoint5d/catalog/kinds.yaml?raw';
import topicsYaml from '../../../../packages/twopoint5d/catalog/topics.yaml?raw';
import type {Kind, Topic} from './atlas';

export const topics: readonly Topic[] = parse(topicsYaml);

const kinds: {assets: Kind[]; builds: Kind[]} = parse(kindsYaml);

/** "I have …": the art a decider brings. */
export const assetKinds: readonly Kind[] = kinds.assets;

/** "I build …": what a decider makes. */
export const buildKinds: readonly Kind[] = kinds.builds;
