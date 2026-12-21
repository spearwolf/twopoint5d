/**
 * The lane of the wood: a ring road for the flight, kept free of trees by the scatter. A circle of
 * `radius` metres about (`centreX`, `centreZ`) — through the clearing at the origin, out to 900 m and back —
 * and `half` metres to each side of it nothing stands; the trees come back over the next `edge` metres.
 */
export const LANE = {centreX: 450, centreZ: 0, radius: 450, half: 12, edge: 8} as const;

/** The clearing the visitor starts in: a disc of `radius` metres with the trees coming back over `edge` metres. */
export const CLEARING = {radius: 14, edge: 6} as const;

/** the eye of the flight on the lane near the clearing, in metres: inside the wood */
export const ROUTE_LOW = 5;
/** the eye of the flight over the far side of the loop, in metres: above the crowns */
export const ROUTE_HIGH = 38;

/** 0 up to `from`, 1 from `to` on, and a smooth step between: `3t² − 2t³` */
function smoothStep(from: number, to: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/**
 * How much of the wood may stand at (`x`, `z`): 0 on the lane and in the clearing, 1 away from both, a smooth
 * rise over `LANE.edge` and `CLEARING.edge` metres between; the smaller of the two counts. Written with
 * `+ − × /` and `Math.sqrt` alone, which every engine answers alike, so the scatter keeps the same places.
 */
export function clearance(x: number, z: number): number {
  const dx = x - LANE.centreX;
  const dz = z - LANE.centreZ;
  const offLane = Math.abs(Math.sqrt(dx * dx + dz * dz) - LANE.radius);
  const offClearing = Math.sqrt(x * x + z * z);
  const lane = smoothStep(LANE.half, LANE.half + LANE.edge, offLane);
  const clearing = smoothStep(CLEARING.radius, CLEARING.radius + CLEARING.edge, offClearing);
  return Math.min(lane, clearing);
}

/** One key of the flight: where the eye is and what it looks at, in world metres. */
export interface FlightPose {
  readonly eye: readonly [number, number, number];
  readonly look: readonly [number, number, number];
}

/**
 * The poses of the flight round the lane, `keys` of them (48 by default): pose 0 stands in the clearing,
 * the others follow the loop on, evenly. The eye keeps `ROUTE_LOW` near the clearing and climbs to
 * `ROUTE_HIGH` over the far half, so the visitor sees the wood from inside and from above; the look is the
 * next pose, a little lower, so it always lies ahead. The chord between two poses strays under a metre from
 * the circle, inside the lane.
 */
export function flightRoute(keys = 48): readonly FlightPose[] {
  const at = (i: number): [number, number] => {
    const angle = Math.PI + (2 * Math.PI * i) / keys;
    return [LANE.centreX + LANE.radius * Math.cos(angle), LANE.centreZ + LANE.radius * Math.sin(angle)];
  };
  const poses: FlightPose[] = [];
  for (let i = 0; i < keys; i++) {
    const t = i / keys;
    const high = smoothStep(0.14, 0.36, Math.min(t, 1 - t));
    const y = ROUTE_LOW + (ROUTE_HIGH - ROUTE_LOW) * high;
    const [x, z] = at(i);
    const [lx, lz] = at(i + 1);
    poses.push({eye: [x, y, z], look: [lx, y * 0.6, lz]});
  }
  return poses;
}
