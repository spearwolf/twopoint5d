import {Water, Wind} from '@spearwolf/twopoint5d';
import {type PerspectiveCamera, type Scene, Vector3, type WebGPURenderer} from 'three/webgpu';
import {AGES, eyeBetween, levelBetween, SUN, waterBetween, windBetween} from './ages';
import {Autopilot} from './Autopilot';
import type {DistrictArt} from './assets';
import {Bed, bedNode} from './Bed';
import {CityLight} from './CityLight';
import {City} from './City';
import {type Course, drive, headway, TOP_SPEED, type Wish} from './drive';
import {Flotsam} from './Flotsam';
import {Gardens} from './Gardens';
import {Holograms} from './Holograms';
import {Lift} from './Lift';
import {Patrol} from './Patrol';
import {inside, LIFT} from './plan';
import {Skiff} from './Skiff';
import {Sky} from './Sky';
import {Spray} from './Spray';
import {type Caster, SunMap} from './SunMap';
import {TimeSweep} from './TimeSweep';
import {Weather} from './Weather';
import {Wrecks} from './Wrecks';

/** the wake: how many places of it are churned at once, how far apart they lie, and how long one lasts */
const WAKE = {places: 16, apart: 0.09, life: 2.1};

/**
 * One flooded district in three ages. The street has one {@link Water} that lives through all of them: as the front of
 * time runs through the city, `setLook()` and `level` carry it from black flood to sludge to lagoon, without a new
 * shader and without a cut.
 */
export class District {
  readonly water: Water;
  readonly lift: Lift;
  readonly sweep: TimeSweep;
  readonly course: Course = {x: 0, z: 2, yaw: 0, vx: 0, vz: 0, spin: 0};
  readonly skiff: Skiff;

  readonly #wind = new Wind({direction: [0.35, 1], strength: 0.45, size: 26, speed: [3, 9]});
  readonly #light: CityLight;
  readonly #sun = new SunMap();
  readonly #casters: Caster[];
  readonly #city: City;
  readonly #bed: Bed;
  readonly #wrecks: Wrecks;
  readonly #sky: Sky;
  readonly #gardens: Gardens;
  readonly #holograms: Holograms;
  readonly #patrol: Patrol;
  readonly #flotsam: Flotsam;
  readonly #weather: Weather;
  readonly #spray: Spray;
  readonly #autopilot = new Autopilot();
  readonly #scene: Scene;
  /** Whether somebody has asked for less motion. */
  readonly #calm: boolean;
  readonly #wake = Array.from({length: WAKE.places}, () => ({x: 0, z: 0, age: WAKE.life, strength: 0}));
  #dropped = 0;
  #side = 1;
  readonly #towardsLight = new Vector3();
  /** how long the autopilot has stayed on the lift, in seconds */
  #aloft = 0;
  #rested = false;
  #turning = true;

  constructor(scene: Scene, art: DistrictArt, {age, calm}: {age: number; calm: boolean}) {
    this.#scene = scene;
    this.#calm = calm;
    const {pictures, models} = art;
    const now = AGES[age]!;
    this.sweep = new TimeSweep(age);

    this.#light = new CityLight(this.sweep, this.#sun);
    this.water = new Water({
      ...now.water,
      level: now.level,
      ground: {heightNode: bedNode},
      // the towers stand on their heads in it, and in the first age that is the picture: half the pixels of the screen
      // are the least that keeps the signs sharp
      mirror: {scale: 0.5},
      // the rings of the rain, the wake, and what drifts close by
      stirrers: 34,
      // what lies in the light: the sun between the towers, and at night the spot of the searchlight
      sunAt: (position) => this.#light.onWater(position),
    });
    this.#light.shineThrough(this.water);
    this.lift = new Lift(scene, now.water, art.walls, this.sweep, this.#light);

    this.#sky = new Sky(scene, art.skies);
    this.#city = new City(scene, {walls: art.walls, signs: pictures.signs}, this.sweep, this.#light);
    this.#bed = new Bed(scene, pictures, this.sweep, this.#light);
    this.#wrecks = new Wrecks(scene, models.car, this.sweep, this.#light);
    this.#gardens = new Gardens(scene, pictures, this.sweep, this.#light, this.#wind);
    this.#holograms = new Holograms(scene, pictures, this.sweep);
    this.#patrol = new Patrol(scene, models.airship, this.sweep, this.#light);
    this.#flotsam = new Flotsam(scene, {barrel: pictures.barrel, walls: art.walls}, this.sweep, this.#light);
    this.skiff = new Skiff(scene, {hull: models.skiff, pilot: models.pilot}, this.sweep, this.#light);
    // where the first camera looks, before the water has moved for the first time
    this.skiff.y = now.level;
    this.#weather = new Weather(scene, art.particles, calm);
    this.#spray = new Spray(scene, art.splash);
    this.#casters = [...this.#city.casters];
    scene.fogNode = this.#light.haze();
    scene.add(this.water);

    // The mirror draws the scene a second time, so what it could never show stays out of it: the bed and the wrecks lie
    // under the surface, and rain and dust are too fine to be told from the ripples. What is left are the
    // towers, the signs, the sky and what floats, and they are worth it.
    for (const mirror of [this.water, this.lift.water]) {
      for (const hidden of [this.#bed.mesh, this.#wrecks.group, ...this.#weather.emitters]) mirror.unmirrored(hidden);
    }
  }

  /** How high a camera hangs best over the water of now. */
  get eye(): number {
    const {was, is, progress} = this.sweep;
    // over the edge of the lift it looks down on the other water
    return eyeBetween(AGES[was]!, AGES[is]!, progress * progress * (3 - 2 * progress)) + this.lift.progress * 3;
  }

  /** The age it is, or is about to be. */
  get age(): number {
    return this.sweep.is;
  }

  /** Sends the front of time out from the boat. */
  travel(age: number): boolean {
    return this.sweep.travel(age, this.course.x, this.course.z);
  }

  /**
   * How far the water has turned, 0 to 1. It is one body: while the front runs out from the boat it turns as a whole, and
   * is done by the time the front has left the street that is in sight.
   */
  get #turned(): number {
    const t = Math.min(1, this.sweep.progress * 1.7);
    return t * t * (3 - 2 * t);
  }

  /** What the water is told now, for the panel: the same words that `new Water()` and `setLook()` take. */
  describe(): string {
    const {was, is} = this.sweep;
    const {absorption, reflectivity, swell, ripples, foam} = waterBetween(AGES[was]!, AGES[is]!, this.#turned);
    const line = (name: string, ...values: number[]) => `${name} ${values.map((value) => value.toFixed(2)).join(' ')}`;
    return [
      line('level', this.water.level),
      line('absorption', ...absorption),
      line('reflectivity', reflectivity),
      line('swell', swell),
      line('ripples', ripples),
      line('foam', foam),
    ].join('\n');
  }

  /** Whether the boat lies where the lift could take it. */
  get onLift(): boolean {
    return inside(LIFT, this.course.x, this.course.z, 1.2);
  }

  /** The water under a place, for whatever floats there. */
  heightAt = (x: number, z: number): number =>
    this.lift.carries && inside(LIFT, x, z) ? this.lift.water.height(x, z) : this.water.height(x, z);

  /** What the autopilot asks for: once around the block, and up on the lift on the way. */
  pilot(seconds: number): Wish {
    const {x, z} = this.course;
    const middle = (LIFT.z0 + LIFT.z1) / 2;
    if (!this.onLift || Math.abs(x) > 3) {
      if (!this.lift.carries) this.#rested = this.#rested && z < LIFT.z1 + 8 && z > LIFT.z0 - 8;
    } else if (!this.#rested && (z < middle + 1.5 || this.lift.carries)) {
      // it stops, goes up, looks down the avenue, and comes down again
      if (!this.lift.raised && this.#aloft === 0) this.lift.toggle();
      if (this.lift.progress === 1) this.#aloft += seconds;
      if (this.lift.raised && this.#aloft > 5) this.lift.toggle();
      if (this.#aloft > 0 && this.lift.progress === 0) {
        this.#rested = true;
        this.#aloft = 0;
      }
      return {gas: headway(this.course) > 0.4 ? -0.6 : 0, turn: 0};
    }
    if (this.lift.carries) return {gas: 0, turn: 0};
    return this.#autopilot.steer(this.course, 0.62);
  }

  /** One step of everything but the picture. */
  update(wish: Wish, seconds: number, now: number, calm: boolean): void {
    const {sweep, course, water, lift} = this;
    sweep.update(seconds);
    const [was, is] = [AGES[sweep.was]!, AGES[sweep.is]!];

    if (sweep.travels || this.#turning) {
      const t = this.#turned;
      const look = waterBetween(was, is, t);
      water.setLook(look);
      lift.water.setLook({...look, foam: 0});
      water.level = levelBetween(was, is, t);
      this.#wind.strength = windBetween(was, is, t);
      this.#sun.touch();
      // once more in the frame after the last step, for the city as it stands then
      this.#turning = sweep.travels;
    }
    this.#light.level.value = water.level;
    this.#wind.update(seconds);
    water.setWind(this.#wind.x, this.#wind.z, this.#wind.strength);

    // on the lift it has the trough to itself, and no beach to run aground on
    if (lift.carries && this.onLift) drive(course, wish, Number.POSITIVE_INFINITY, seconds, this.#held);
    else drive(course, wish, water.level, seconds);
    lift.update(water.level, seconds);

    const speed = Math.max(0, headway(course)) / TOP_SPEED;
    this.#churn(speed, seconds);
    this.#flotsam.shove(course.x, course.z, course.vx, course.vz);
    for (const {x, z, vx, vz} of this.#flotsam.things) {
      if ((x - course.x) ** 2 + (z - course.z) ** 2 < 300) water.stir(x, z, 0.12 + Math.min(0.5, Math.hypot(vx, vz) * 0.15));
    }
    this.#city.update(now, calm);
    this.#gardens.update(sweep, now);
    this.#holograms.update(sweep, now, calm);
  }

  /** After the camera of the frame stands, before it is drawn. */
  draw(camera: PerspectiveCamera, renderer: WebGPURenderer, seconds: number, now: number): void {
    const {sweep, water} = this;
    this.#patrol.update(sweep, this.course, water.level, camera.position, seconds, now);
    // at night the glitter on the water comes from the searchlight, by day from the sun
    const night = sweep.is === 0 ? sweep.progress : sweep.was === 0 ? 1 - sweep.progress : 0;
    this.#towardsLight
      .subVectors(this.#light.lamp.value, this.#light.spot.value)
      .normalize()
      .lerp(SUN, 1 - night);
    water.setSun(this.#towardsLight);
    this.lift.water.setSun(this.#towardsLight);
    const share = this.lift.carries ? 0 : this.#calm ? 0.4 : 1;
    this.#sky.update(camera.position, sweep);
    this.#weather.update(sweep, camera, water, seconds);
    this.#sun.update(renderer, this.#casters);
    water.update(camera, seconds);
    this.lift.draw(camera, seconds);
    // what floats asks for the water once it has moved on, or it would ride the waves of the last frame
    this.skiff.update(this.course, this.heightAt, seconds, now);
    this.#flotsam.update(sweep, (x, z) => water.height(x, z), seconds, now);
    this.#spray.update(this.course, sweep.around, this.heightAt, this.skiff.neon, share, camera.position, seconds);
  }

  dispose(): void {
    this.#scene.fogNode = null;
    for (const part of [
      this.#weather,
      this.#spray,
      this.skiff,
      this.#flotsam,
      this.#patrol,
      this.#holograms,
      this.#gardens,
      this.#wrecks,
      this.#bed,
      this.#city,
      this.#sky,
      this.lift,
      this.water,
      this.#sun,
      this.#wind,
    ]) {
      part.dispose();
    }
  }

  readonly #held = (x: number, z: number): [number, number] => {
    const {x0, x1, z0, z1} = LIFT;
    return [Math.min(x1 - 2, Math.max(x0 + 2, x)), Math.min(z1 - 4, Math.max(z0 + 4, z))];
  };

  /** Tells the water of the wake: what the stern has churned up, place after place, until it has calmed down. */
  #churn(speed: number, seconds: number): void {
    const {course, water, lift} = this;
    const [sin, cos] = [Math.sin(course.yaw), Math.cos(course.yaw)];
    if (lift.carries && this.onLift) return;
    this.#dropped += seconds;
    if (this.#dropped > WAKE.apart && speed > 0.04) {
      this.#dropped = 0;
      const oldest = this.#wake.reduce((a, b) => (a.age > b.age ? a : b));
      // by turns behind the one turbine and the other: two lines of foam that run into one
      this.#side = -this.#side;
      const aside = 1.25 * this.#side;
      const [x, z] = [course.x + sin * 3 + cos * aside, course.z + cos * 3 - sin * aside];
      Object.assign(oldest, {x, z, age: 0, strength: Math.min(1.5, 0.35 + speed * 1.9)});
    }
    for (const place of this.#wake) {
      place.age += seconds;
      if (place.age < WAKE.life) water.stir(place.x, place.z, place.strength * (1 - place.age / WAKE.life));
    }
    // the bow cuts it on both sides
    for (const side of [-1, 1]) {
      water.stir(course.x - sin * 1.6 + cos * 1.1 * side, course.z - cos * 1.6 - sin * 1.1 * side, 0.1 + speed * 0.7);
    }
  }
}
