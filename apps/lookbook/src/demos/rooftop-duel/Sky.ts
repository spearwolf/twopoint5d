import {color, mix, texture, uniform, uv, vec2} from 'three/tsl';
import {Group, Mesh, MeshBasicNodeMaterial, PlaneGeometry, type Texture} from 'three/webgpu';
import {SeededRandom} from '../utils/seededRandom';
import type {Atlas} from './assets';
import type {Light} from './Light';
import {ORDER} from './order';
import {INK, type N, upright} from './print';
import type {Storm} from './Storm';

interface SkyPictures {
  sky: Texture;
  skylineFar: Texture;
  skylineNear: Texture;
  bolts: Atlas;
}

const HAZE = '#1d4557';

/** Clouds, two rows of towers, and the lightning between them. */
export class Sky extends Group {
  readonly #release: {dispose(): void}[] = [];
  readonly #light: Light;
  readonly #random = new SeededRandom(3);
  readonly #bolts: Mesh<PlaneGeometry, MeshBasicNodeMaterial>[] = [];
  #age = 9;
  #next = 2.5;
  #bolt = 0;

  constructor({sky, skylineFar, skylineNear, bolts}: SkyPictures, storm: Storm, light: Light) {
    super();
    this.#light = light;

    const clouds = this.#wall(190, 162, -110, 54.5, ORDER.sky);
    // twice as high as the picture, mirrored at its upper edge: a phone held upright sees far up
    // the clouds drift along, slowly, and never run out: the picture is mirrored at its ends
    const across: N = uv().x.mul(0.8).add(0.1).sub(storm.seconds.mul(0.0012).mod(0.1));
    const painted: N = texture(sky, upright(across, uv().y.mul(2).sub(1).abs().oneMinus())).rgb;
    // a sky that stays behind: its lights are taken back towards the haze
    const calm: N = mix(painted, color('#17394a'), 0.45);
    clouds.material.colorNode = calm.add(painted.mul(light.flash).mul(1.6));

    const far = this.#wall(124, 53, -76, -3.5, ORDER.skylineFar);
    const farther: N = texture(skylineFar, upright(uv().x, uv().y));
    far.material.colorNode = light.lit(mix(farther.rgb, color(HAZE), 0.4));
    far.material.opacityNode = farther.a;

    const near = this.#wall(104, 44.6, -50, -7.4, ORDER.skylineNear);
    const nearer: N = texture(skylineNear, upright(uv().x, uv().y));
    // their feet stand in the haze of the streets
    near.material.colorNode = light.lit(
      mix(nearer.rgb, color(HAZE), uv().y.smoothstep(0.25, 0.75).oneMinus().mul(0.75).add(0.08)),
    );
    near.material.opacityNode = nearer.a;

    for (const [i, height] of [36, 34, 32, 22].entries()) {
      const {coords} = bolts.frames.frame(`bolt-${i}`)!;
      const bolt = this.#wall((height * coords.width) / coords.height, height, -92, 12, ORDER.bolts);
      const strike = uniform(0);
      const s: N = uv().x.mul(coords.u).add(coords.s);
      const t: N = uv().y.oneMinus().mul(coords.v).add(coords.t);
      const drawn: N = texture(bolts.texture, vec2(s, t));
      bolt.material.colorNode = drawn.rgb.mul(1.4).add(color(INK.bone).mul(0.15));
      bolt.material.opacityNode = drawn.a.mul(strike);
      bolt.userData['strike'] = strike;
      bolt.visible = false;
      this.#bolts.push(bolt);
    }
  }

  /** Lightning over the towers: rare in a breeze, close and often in a storm. */
  update(seconds: number, strength: number, isCalm: boolean): void {
    this.#age += seconds;
    this.#next -= seconds * (0.15 + strength * strength);
    if (this.#next < 0) this.#strike(this.#random.range(-34, 34));
    // it burns twice, the second time weaker, as the eye remembers it
    const burns =
      this.#age < 0.07 ? 1 : this.#age < 0.12 ? 0.1 : this.#age < 0.2 ? 0.75 : Math.max(0, 0.6 - (this.#age - 0.2) * 1.6);
    this.#light.flash.value = isCalm ? 0 : burns * 0.85;
    const bolt = this.#bolts[this.#bolt];
    if (bolt == null) return;
    bolt.visible = burns > 0;
    bolt.userData['strike'].value = isCalm ? Math.min(burns, 0.4) : burns;
  }

  #strike(x: number): void {
    for (const bolt of this.#bolts) bolt.visible = false;
    this.#bolt = Math.floor(this.#random.next() * this.#bolts.length);
    const bolt = this.#bolts[this.#bolt];
    if (bolt != null) {
      bolt.position.x = x;
      bolt.scale.x = this.#random.next() < 0.5 ? -1 : 1;
    }
    this.#age = 0;
    this.#next = this.#random.range(1.6, 5);
  }

  override dispose(): void {
    for (const part of this.#release) part.dispose();
    this.removeFromParent();
  }

  #wall(width: number, height: number, z: number, y: number, renderOrder: number): Mesh<PlaneGeometry, MeshBasicNodeMaterial> {
    const mesh = new Mesh(
      new PlaneGeometry(width, height),
      new MeshBasicNodeMaterial({transparent: true, depthWrite: false, side: 2, fog: false}),
    );
    mesh.position.set(0, y, z);
    mesh.renderOrder = renderOrder;
    this.#release.push(mesh.geometry, mesh.material);
    this.add(mesh);
    return mesh;
  }
}
