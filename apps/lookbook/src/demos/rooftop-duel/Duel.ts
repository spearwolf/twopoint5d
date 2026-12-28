import type {CameraRig, Stage2D} from '@spearwolf/twopoint5d';
import {Fog} from 'three/webgpu';
import type {DuelAssets} from './assets';
import {Autopilot} from './Autopilot';
import {Blows} from './Blows';
import {ANVIL, Fighter, HEALTH, KITE} from './Fighter';
import {slip} from './finish';
import {Flyers} from './Flyers';
import {Light} from './Light';
import {Mist} from './Mist';
import {BLOWS, FELLING, forceOf, NO_WISHES, type Strike, type Wishes} from './moves';
import {ORDER} from './order';
import {BANNERS} from './plan';
import {Rain} from './Rain';
import {Roofs} from './Roofs';
import {type Report, ROUNDS, winnerOf} from './rounds';
import {Sky} from './Sky';
import {Lines, Soft} from './Soft';
import {approach, type Heading, Storm} from './Storm';
import {Wear} from './Wear';

/** the camera stands this far from the fight, and closer when they are close */
export const DISTANCE = 10;
const EYE = 1.72;
/** the camera over the roofs while the gusts are charted */
const CHART = {y: 5.6, distance: 13, pitch: -0.3} as const;

const STARTS = [-3.1, 0.9] as const;

type Phase = 'call' | 'fight' | 'over';

/** The whole of it: one storm, two fighters in it, three rounds. */
export class Duel {
  readonly storm = new Storm();
  readonly light = new Light();
  readonly fighters: readonly [Fighter, Fighter];

  onReport: ((report: Report) => void) | undefined;
  /** a blow has landed */
  onBlow: ((force: number, strike: Strike) => void) | undefined;
  /** no shaking, no flashes, for whoever asks for less motion */
  isCalm = false;
  /** how strongly the one who is hit is printed in the signal ink */
  flashShare = 1;
  /** the roofs from above, the gusts printed on them */
  isCharted = false;

  readonly #rig: CameraRig;
  readonly #roofs: Roofs;
  readonly #sky: Sky;
  readonly #mist: Mist;
  readonly #rain: Rain;
  readonly #lines = new Lines();
  readonly #soft: Readonly<Record<Heading, Soft>>;
  readonly #flyers: Flyers;
  readonly #blows: Blows;
  readonly #scarf: Wear;
  readonly #coat: Wear;
  readonly #flap: Wear;
  readonly #banners: readonly Wear[];
  readonly #pilots = [new Autopilot(5, 0.75), new Autopilot(17, 0.5)] as const;
  readonly #pose = {position: [0, EYE, DISTANCE] as [number, number, number], look: {yaw: 0, pitch: 0}};
  readonly #at = {x: 0, y: 0};
  readonly #to = {x: 0, y: 0};

  #now = 0;
  #freeze = 0;
  #shake = 0;
  #flutter = 0;
  #charted = 0;
  #phase: Phase = 'call';
  #phaseAt = 0;
  #round = 0;
  #wins: [number, number] = [0, 0];
  #call: Report['call'];
  #gale: number | undefined;
  #galeAt = -9;

  constructor(assets: DuelAssets, {scene}: Stage2D, rig: CameraRig) {
    const {storm, light} = this;
    this.#rig = rig;
    this.#roofs = new Roofs(assets, storm, light);
    this.#sky = new Sky(assets, storm, light);
    this.#mist = new Mist(assets.gust, storm, light);
    this.#rain = new Rain(storm);
    this.#soft = {right: new Soft(storm.winds.right, assets.soft), left: new Soft(storm.winds.left, assets.soft)};
    this.#flyers = new Flyers(assets.fx, storm);
    this.#blows = new Blows(assets.fx);
    this.fighters = [new Fighter(assets.kite, KITE), new Fighter(assets.anvil, ANVIL)];

    this.#scarf = new Wear(
      {columns: 1, rows: 24, width: [0.13, 0.36], length: 2.5, drag: 3.2, depth: 0.8, floor: 0.02},
      assets.scarf,
      storm,
      light,
      {lift: 0.16},
    );
    this.#coat = new Wear(
      {columns: 6, rows: 9, width: [0.6, 1.25], length: 1.12, drag: 1, depth: 0.93, floor: 0.02},
      assets.coat,
      storm,
      light,
      {lift: -0.02, whirl: 0.4},
    );
    this.#flap = new Wear(
      {columns: 4, rows: 9, width: [0.24, 0.56], length: 1.02, drag: 0.95, depth: 0.93, floor: 0.02},
      assets.flap,
      storm,
      light,
      {lift: -0.02, whirl: 0.4},
    );
    this.#banners = BANNERS.map(({x, y, z}) => {
      const banner = new Wear(
        {columns: 4, rows: 14, width: [0.62, 0.62], length: 2.5, drag: 1.3, depth: 0.96},
        assets.banner,
        storm,
        light,
      );
      banner.cloth.hold(x - 0.31, y, z, x + 0.31, y, z);
      banner.cloth.drop();
      banner.renderOrder = ORDER.banners;
      return banner;
    });
    this.#scarf.renderOrder = ORDER.wearBehind;
    this.#coat.renderOrder = ORDER.wearBehind;
    this.#flap.renderOrder = ORDER.wearBefore;

    for (const [i, fighter] of this.fighters.entries()) {
      fighter.onLand = () => this.#blows.fire('puff', fighter.x, 0.12);
      fighter.onFall = () => {
        this.#blows.fire('splash', fighter.x, 0.2);
        if (!this.isCalm) this.#shake = Math.max(this.#shake, i === 0 ? 0.04 : 0.09);
      };
    }

    // the rain takes the colour out of what is far
    scene.fog = new Fog('#1c4456', 13, 62);
    scene.add(
      this.#sky,
      this.#roofs,
      this.#lines,
      this.#soft.right,
      this.#soft.left,
      this.#mist,
      ...this.#banners,
      this.#scarf,
      this.#coat,
      this.#fighterSprites(0),
      this.#fighterSprites(1),
      this.#flap,
      this.#blows,
      this.#flyers.sprites,
      this.#rain,
    );
    this.start(0);
  }

  /** Everybody on their feet for a round, 0 to 2; round 0 starts the match anew. */
  start(round: number): void {
    if (round === 0) this.#wins = [0, 0];
    this.#round = round;
    const {name, strength} = ROUNDS[round] ?? ROUNDS[0];
    this.storm.strength = strength;
    this.fighters[0].stand(this.#now, STARTS[0], 1);
    this.fighters[1].stand(this.#now, STARTS[1], -1);
    this.#dress(0);
    for (const wear of [this.#scarf, this.#coat, this.#flap]) wear.cloth.drop();
    // the wind has had its hands on them for a while when the round is called
    for (let i = 0; i < 90; i++) this.#dress(1 / 60);
    this.#go('call', {big: name, small: `round ${round + 1}`});
  }

  /** @param player what the visitor asks for; `undefined` lets the page play both */
  update(seconds: number, player?: Readonly<Wishes>): void {
    // a blow that lands holds the fight for a moment, never the storm
    const held = Math.min(seconds, this.#freeze);
    this.#freeze -= held;
    const step = seconds - held;
    this.#now += step;
    const now = this.#now;

    this.storm.update(seconds);
    this.#flutter += seconds * (3 + 13 * this.storm.strength);
    this.#sky.update(seconds, this.storm.strength, this.isCalm);
    if (step > 0) this.#fight(now, step, player);
    if (this.#gale !== undefined && now - this.#galeAt > 0.9) {
      this.#gale = undefined;
      this.#tell();
    }
    this.#frame(seconds);
  }

  /** Once the rig has placed the camera of this frame, and before the stage draws. */
  beforeDraw(seconds: number): void {
    const now = this.#now;
    const {camera} = this.#rig;
    this.#shake = Math.max(0, this.#shake - seconds * 0.45);
    camera.position.x += Math.sin(now * 97 + this.#freeze * 900) * this.#shake;
    camera.position.y += Math.cos(now * 83 + this.#freeze * 700) * this.#shake;
    // the plates jump apart where a blow lands
    slip.value = 1.1 + (this.isCalm ? 0 : this.#shake * 32);

    for (const [i, fighter] of this.fighters.entries()) {
      fighter.draw(now, this.isCalm ? 0.25 : this.flashShare);
      this.light.feet[i]?.value.set(fighter.x, Math.max(0, 1 - Math.abs(fighter.y) * 0.45));
    }
    this.#dress(seconds);
    const {heading} = this.storm;
    this.#soft.right.visible = heading === 'right';
    this.#soft.left.visible = heading === 'left';
    this.#soft[heading].update(this.#flutter);
    this.#flyers.update(seconds, camera.position.x);
    this.#blows.step(seconds, camera);
  }

  set share(share: number) {
    this.#blows.share = share;
    this.#rain.share = share;
  }

  dispose(): void {
    for (const part of [this.#roofs, this.#sky, this.#mist, this.#rain, this.#lines, this.#blows]) part.dispose();
    for (const wear of [this.#scarf, this.#coat, this.#flap, ...this.#banners]) wear.dispose();
    for (const fighter of this.fighters) fighter.dispose();
    this.#flyers.dispose();
    this.#soft.right.dispose();
    this.#soft.left.dispose();
    // last: everything above reads the wind
    this.storm.dispose();
  }

  #fighterSprites(at: 0 | 1) {
    return this.fighters[at].sprites;
  }

  // --- the rules

  #fight(now: number, seconds: number, player: Readonly<Wishes> | undefined): void {
    const [kite, anvil] = this.fighters;
    const age = now - this.#phaseAt;
    const isOn = this.#phase === 'fight';
    if (this.#phase === 'call' && age > 1.5) this.#go('fight', undefined);
    if (this.#phase === 'over' && age > 3.4) {
      this.start(winnerOf(this.#wins) === undefined ? this.#round + 1 : 0);
      return;
    }
    const own = player ?? this.#pilots[0].steer(now, kite, anvil, this.storm);
    const theirs = this.#pilots[1].steer(now, anvil, kite, this.storm);
    kite.update(now, seconds, isOn ? own : NO_WISHES, anvil.x, this.storm);
    anvil.update(now, seconds, isOn ? theirs : NO_WISHES, kite.x, this.storm);
    this.#keepApart(kite, anvil);
    if (isOn) {
      this.#judge(kite, anvil);
      this.#judge(anvil, kite);
    }
    for (const fighter of this.fighters) {
      if (!fighter.isLost) continue;
      if (isOn) fighter.health = Math.max(0, fighter.health - 22);
      if (fighter.health > 0) fighter.comeBack(now);
      else fighter.speedX = fighter.speedY = 0;
      this.#tell();
    }
    if (isOn && (kite.health <= 0 || anvil.health <= 0)) this.#end(kite.health > 0 ? 0 : 1);
    if (this.#phase === 'over' && age > 0.9) {
      const winner = this.fighters[kite.health > 0 ? 0 : 1];
      if (winner.isFree) winner.win(now);
    }
  }

  /** A strike counts while its longest frame is on screen, and the gust it rides on counts with it. */
  #judge(self: Fighter, foe: Fighter): void {
    const now = this.#now;
    const strike = self.strikeAt(now);
    if (strike === undefined || !foe.canBeHit(now)) return;
    const ahead = (foe.x - self.x) * self.facing;
    const reach = self.reachAt(now);
    if (ahead < -0.1 || ahead > reach + 0.3 || Math.abs(foe.y - self.y) > 1.25) return;
    self.hasStruck = true;

    const force = forceOf(this.storm.pushAt(self.x, 0) * self.facing);
    foe.hurt(now, strike, self.facing, force, self.traits.power);
    const {freeze} = BLOWS[strike];
    this.#freeze = freeze * (0.6 + 0.6 * force);
    if (!this.isCalm) this.#shake = Math.max(this.#shake, 0.035 * force * (freeze / 0.07));
    const x = self.x + self.facing * Math.min(reach, ahead + 0.05);
    const y = self.y + (strike === 'uppercut' ? 1.6 : strike === 'kick' ? 1.45 : strike === 'airkick' ? 0.95 : 1.4);
    this.#blows.fire(force >= FELLING ? 'galeStar' : 'star', x, y);
    this.#blows.fire('sparks', x, y);
    this.#blows.fire('ink', x, y, 0.1);
    if (force >= 1.25) {
      this.#gale = force;
      this.#galeAt = now;
    }
    this.onBlow?.(force, strike);
    this.#tell();
  }

  /** Two bodies take two places. */
  #keepApart(a: Fighter, b: Fighter): void {
    if (Math.abs(a.y - b.y) > 0.9 || a.isDown || b.isDown) return;
    const apart = b.x - a.x;
    const over = 0.72 - Math.abs(apart);
    if (over <= 0) return;
    const way = apart >= 0 ? 1 : -1;
    a.x -= (way * over) / 2;
    b.x += (way * over) / 2;
  }

  #end(winner: 0 | 1): void {
    this.#wins[winner]++;
    const {name} = this.fighters[winner].traits;
    const isMatch = winnerOf(this.#wins) !== undefined;
    const [most, least] = [Math.max(...this.#wins), Math.min(...this.#wins)];
    this.#go(
      'over',
      isMatch
        ? {big: `${name} wins`, small: `the roof, ${most} rounds to ${least}`}
        : {big: 'K.O.', small: `${name} takes the ${ROUNDS[this.#round]?.name}`},
    );
  }

  #go(phase: Phase, call: Report['call']): void {
    this.#phase = phase;
    this.#phaseAt = this.#now;
    this.#call = call;
    this.#tell();
  }

  #tell(): void {
    const [kite, anvil] = this.fighters;
    this.onReport?.({
      health: [(kite.health / HEALTH) * 100, (anvil.health / HEALTH) * 100],
      wins: this.#wins,
      round: this.#round,
      call: this.#call,
      gale: this.#gale,
    });
  }

  // --- the picture

  /** Ties the scarf and the coat to where the sheet of the frame on screen says, and lets the wind at them. */
  #dress(seconds: number): void {
    const now = this.#now;
    const [kite, anvil] = this.fighters;
    const at = this.#at;
    const to = this.#to;
    kite.tie(0, now, at);
    this.#scarf.cloth.hold(at.x, at.y, -0.02, at.x, at.y, -0.02);
    anvil.tie(0, now, at);
    anvil.tie(1, now, to);
    this.#coat.cloth.hold(at.x - 0.05 * anvil.facing, at.y + 0.07, -0.05, to.x, to.y + 0.05, -0.05);
    this.#flap.cloth.hold(
      at.x - 0.03 * anvil.facing,
      at.y + 0.06,
      0.03,
      at.x + (to.x - at.x) * 0.4,
      at.y + (to.y - at.y) * 0.4 + 0.06,
      0.05,
    );
    if (seconds === 0) return;
    this.#scarf.update(seconds);
    this.#coat.update(seconds);
    this.#flap.update(seconds);
    for (const banner of this.#banners) banner.update(seconds);
  }

  /** The camera keeps both in the picture, and rises over the roofs for the chart. */
  #frame(seconds: number): void {
    const [kite, anvil] = this.fighters;
    this.#charted = approach(this.#charted, this.isCharted ? 1 : 0, seconds * 1.8);
    const chart = this.#charted * this.#charted * (3 - 2 * this.#charted);
    this.light.chart.value = chart;

    const apart = Math.abs(anvil.x - kite.x);
    const {position, look} = this.#pose;
    const ease = seconds === 0 ? 1 : 1 - Math.exp(-seconds * 4.5);
    const high = Math.max(0, Math.max(kite.y, anvil.y) - 0.8);
    const wantedDistance = Math.min(15, Math.max(8.4, 5 + apart * 1.15));
    const wantedX = (kite.x + anvil.x) / 2;
    const wantedY = EYE + high * 0.35 + (wantedDistance - DISTANCE) * 0.12;
    const mix = (from: number, to: number) => from + (to - from) * chart;
    position[0] += (wantedX - position[0]) * ease;
    position[1] += (mix(wantedY, CHART.y) - position[1]) * ease;
    position[2] += (mix(wantedDistance, CHART.distance) - position[2]) * ease;
    look.pitch = CHART.pitch * chart;
    this.#rig.jump(this.#pose);
    this.#rig.step(seconds);
  }
}
