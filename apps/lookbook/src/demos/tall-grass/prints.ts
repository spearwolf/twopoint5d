import type {GroundPrintKind} from '@spearwolf/twopoint5d';

/**
 * What treads the grass down. The way of the scavenger stays for as long as a comber may follow it; the lanes of the combers close
 * behind them, so that one sees where they are and not where they were.
 */
export const PRINTS = {
  lane: {life: 60, capacity: 512, radius: 0.42, push: 0.35, crush: 0.92},
  boot: {life: 90, capacity: 256, radius: 0.17, crush: 0, depth: 0.9},
  run: {life: 14, capacity: 1024, radius: 0.68, push: 0.55, crush: 0.95},
  splash: {life: 3.5, capacity: 32, radius: 1.5, push: 1, crush: 0.5},
} satisfies Record<string, GroundPrintKind>;

export type PrintName = keyof typeof PRINTS;
