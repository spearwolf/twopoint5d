/** Where a tag lies in the wrapped list, in px. */
export interface TagBox {
  top: number;
  right: number;
  bottom: number;
}

export interface TagRoom {
  /** The lowest edge a tag may reach. */
  bottom: number;
  /** The right edge of the list. */
  right: number;
  /** The width of the counter of what is left out, with the gap before it. */
  counterWidth: number;
}

/**
 * How many of `tags`, laid out in rows from the first on, stay when only whole rows above `room.bottom` do and the
 * counter of the rest follows on the last of them. 0 when no row fits, or only the counter.
 */
export function countFittingTags(tags: readonly TagBox[], room: TagRoom): number {
  const firstOutside = tags.findIndex(({bottom}) => bottom > room.bottom);
  if (firstOutside === -1) return tags.length;

  let count = firstOutside;
  const lastRow = tags[count - 1]?.top;
  // a row given up whole has room for the counter
  while (count > 0 && tags[count - 1]!.top === lastRow && tags[count - 1]!.right + room.counterWidth > room.right) {
    count--;
  }
  return count;
}
