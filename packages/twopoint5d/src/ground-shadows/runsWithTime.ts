/**
 * The attributes whose object changes its shadow by itself while `time` runs, each with the test of a
 * value that does: the near map is drawn every frame and the middle and far maps four times a second
 * while one object runs. @internal
 */
export const RUNS_WITH_TIME: Map<string, (value: number) => boolean> = new Map([['glitch', (value) => value > 0 && value < 1]]);
