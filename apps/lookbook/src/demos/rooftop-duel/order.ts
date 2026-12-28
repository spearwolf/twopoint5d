/** The turn of what is see-through, back to front. What is not sorts itself out by its depth. */
export const ORDER = {
  sky: -40,
  bolts: -38,
  skylineFar: -36,
  skylineNear: -32,
  /** the fronts of the mist: one more for each that is nearer */
  mist: -30,
  /** the mirrored fighters are drawn at the turn of a pass, −1, and the wet floor over them */
  floor: 0,
  banners: 5,
  wearBehind: 9,
  fighters: 10,
  wearBefore: 12,
  blows: 20,
  flyers: 22,
  rain: 30,
} as const;
