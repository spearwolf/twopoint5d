// "Say it" of /agents/ and the front page: the words to hand to an agent, and what came back when one
// got them. A prompt is only listed here once it was run as it stands, and its result is served as the
// agent left it, under public/made-by-agents/<id>/; how the runs were made is in made-by-agents/README.md.
import {makeUrl} from '~demos/utils/makeUrl';

/** The starter kit: the art of the platformer demo, zipped (assets-src/platformer/kit.mjs). */
export const KIT = makeUrl('assets/platformer/street-fight-kit.zip');

/** What a run took and left behind. */
export interface Run {
  /** the length of the run, minutes and seconds */
  minutes: string;
  /** the lines below `src/` */
  lines: number;
  model: string;
  date: string;
}

export interface Order {
  id: string;
  /** the name of the order, on its tab */
  label: string;
  /** what the game is, for the prompt: "Build me …" */
  what: string;
  /** what happens in it */
  how: string;
  /** the art it is made of, for the prompt, where it is not the starter kit */
  art?: string;
  /** what its picture shows */
  alt: string;
  run: Run;
}

export const ORDERS: readonly Order[] = [
  {
    id: 'street-brawl',
    label: 'a street brawl',
    what: 'a street brawl platformer',
    how: 'She runs, jumps and kicks her way through a level wider than the screen, by keyboard and on a phone by touch, and the bots fight back.',
    alt: 'A fighter with an orange ponytail kicks a white robot on one ball wheel under a yellow comic star, in a violet neon city with a huge yellow moon. HP top left, eight bots left top right.',
    run: {minutes: '7:21', lines: 804, model: 'Claude Sonnet 5.6', date: '25 December 2026'},
  },
  {
    id: 'website-hero',
    label: 'a website hero',
    what: 'the hero section of a landing page',
    how: 'The city fills the window, its layers slide apart as the mouse moves, and she stands in front of it in her guard. Every click is a flying kick. The headline "Kick the default." is HTML over the canvas.',
    alt: 'The headline "Kick the default." over a violet neon city and a huge yellow moon; below it the fighter in the middle of a flying kick.',
    run: {minutes: '4:23', lines: 257, model: 'Claude Sonnet 5.6', date: '25 December 2026'},
  },
  {
    id: 'title-screen',
    label: 'a title screen',
    what: 'the title screen of a fighting game',
    how: 'Start, Options and Quit answer to mouse and keyboard, the bots roll past behind them, and Start leads through a transition into a stage where she waits in her guard.',
    alt: 'The title Neon Fist in yellow over a neon city, below it Start, Options and Quit, and robots in four colours that roll past.',
    run: {minutes: '8:47', lines: 388, model: 'Claude Sonnet 5.6', date: '25 December 2026'},
  },
  {
    id: 'open-world-walk',
    label: 'an open world',
    what: 'a walk through an open world at dusk',
    art: 'No art to load: everything is simple geometry and colour, lit like a film.',
    how: 'Hills without an end, dry grass up to the hips, gusts one can see coming, long shadows, ruined houses nobody walks through, and a lake that mirrors the sky. Third person, by keyboard and on a phone by touch; a trail stays in the grass. Glowing crates lie about, a collected one stays gone, and every start leads into the same world.',
    alt: 'A walker in a red coat stands to the hips in golden grass above a lake that mirrors a violet evening sky; a ruin, bare trees and glowing crates, hills with more of them to the horizon.',
    run: {minutes: '8:48', lines: 619, model: 'Claude Sonnet 5.6', date: '29 December 2026'},
  },
];

/** The words of an order. @param site the origin of the site */
export const promptOf = ({what, how, art}: Pick<Order, 'what' | 'how' | 'art'>, site: URL): string =>
  [
    `Build me ${what} with @spearwolf/twopoint5d.`,
    'Read node_modules/@spearwolf/twopoint5d/CAPABILITIES.md first.',
    art ?? `The art: download ${new URL(KIT, site).href} and unpack it into art/. Its README.md says what is in it.`,
    how,
    'Before you write a loader, a shader or a frame loop of your own: check whether the library ships it.',
    'Then open it in a browser and look at it before you tell me it works.',
  ].join('\n');

/** Where the result of an order is served, and the picture of it. */
export const resultOf = ({id}: Pick<Order, 'id'>) => ({
  page: makeUrl(`made-by-agents/${id}/`),
  picture: makeUrl(`made-by-agents/${id}.webp`),
  code: `https://github.com/spearwolf/twopoint5d/tree/main/apps/lookbook/made-by-agents/${id}`,
});
