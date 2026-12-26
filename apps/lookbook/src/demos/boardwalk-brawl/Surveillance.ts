import {OrthographicProjection} from '@spearwolf/twopoint5d';
import {
  BufferAttribute,
  BufferGeometry,
  type Camera,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshBasicNodeMaterial,
  OrthographicCamera,
  PlaneGeometry,
  RenderTarget,
  Scene,
  type WebGPURenderer,
} from 'three/webgpu';
import {sin, texture, uniform, uv, vec2, vec3, vec4} from 'three/tsl';
import type {PierLevel} from './PierLevel';

/** what the camera of the police sees of the pier, in units */
const SEES = 1900;
/** the picture of the monitor, in pixels: an old tube */
const WIDTH = 288;
const HEIGHT = 216;
/** it refreshes like one, too */
const PICTURES_PER_SECOND = 12;

const PHOSPHOR = new Color('#2f9c74');
const MOST_OFFICERS = 24;

export interface Blip {
  readonly x: number;
  readonly y: number;
}

/**
 * The CCTV of the harbour police, on the monitors along the pier: a scene of its own — the outline of
 * the deck, the boxer as a square, every officer as a bar, those who still wait for her included —,
 * drawn into a render target whose picture every monitor shows. It gives away where the next squad stands.
 */
export class Surveillance {
  /** the glowing screens in the world, one per monitor */
  readonly screens = new Group();

  readonly #scene = new Scene();
  readonly #camera = new OrthographicCamera();
  readonly #projection = new OrthographicProjection('xy|bottom-left', {fit: 'contain', width: SEES});
  readonly #target = new RenderTarget(WIDTH, HEIGHT, {depthBuffer: false});
  readonly #time = uniform(0);

  readonly #plane = new PlaneGeometry(1, 1);
  readonly #outline: BufferGeometry;
  readonly #boxerMaterial = new MeshBasicMaterial({color: '#ffffff', depthTest: false});
  readonly #officerMaterial = new MeshBasicMaterial({color: '#ff5a4a', depthTest: false});
  readonly #deckMaterial = new MeshBasicMaterial({color: PHOSPHOR, depthTest: false});
  readonly #screenMaterial = new MeshBasicNodeMaterial({transparent: true, depthWrite: false});
  readonly #boxer: Mesh;
  readonly #officers: Mesh[];

  #nextPicture = 0;

  constructor(level: PierLevel, renderOrder: number) {
    this.#scene.background = new Color('#04150f');
    this.#outline = outlineOf(level);
    this.#scene.add(new Mesh(this.#outline, this.#deckMaterial));

    this.#officers = Array.from({length: MOST_OFFICERS}, () => {
      const officer = new Mesh(this.#plane, this.#officerMaterial);
      officer.scale.set(56, 230, 1);
      officer.renderOrder = 1;
      this.#scene.add(officer);
      return officer;
    });
    this.#boxer = new Mesh(this.#plane, this.#boxerMaterial);
    this.#boxer.scale.set(110, 230, 1);
    this.#boxer.renderOrder = 2;
    this.#scene.add(this.#boxer);

    // the camera of a scene that no stage draws: its projection is driven by hand, once, since the size
    // of the target never changes
    this.#projection.updateViewRect(WIDTH, HEIGHT, 1);
    this.#projection.updateCamera(this.#camera);

    const lines = sin(uv().y.mul(HEIGHT * 1.6))
      .mul(0.13)
      .add(0.87);
    const roll = sin(uv().y.mul(5).add(this.#time.mul(2.3)))
      .mul(0.1)
      .add(1.15);
    const edge = uv().sub(0.5).length().mul(0.9).oneMinus();
    // the first row of a render target is its top, the v of a plane counts from the bottom
    const picture = texture(this.#target.texture, vec2(uv().x, uv().y.oneMinus())).rgb.add(vec3(0.01, 0.05, 0.035));
    this.#screenMaterial.colorNode = vec4(picture.mul(lines).mul(roll).mul(edge), 1);
    this.#screenMaterial.fog = false;
    this.screens.renderOrder = renderOrder;
  }

  /** Puts a monitor's screen into the world, its middle at (x, y). */
  addScreen(x: number, y: number, z: number, width: number, height: number, renderOrder: number): void {
    const screen = new Mesh(this.#plane, this.#screenMaterial);
    screen.position.set(x, y, z);
    screen.scale.set(width, height, 1);
    screen.renderOrder = renderOrder;
    this.screens.add(screen);
  }

  /** Takes a new picture when one is due, and puts the render target back that it found. */
  draw(renderer: WebGPURenderer, now: number, boxer: Blip, officers: readonly Blip[]): void {
    this.#time.value = now;
    if (now < this.#nextPicture) return;
    this.#nextPicture = now + 1 / PICTURES_PER_SECOND;

    this.#boxer.position.set(boxer.x, boxer.y + 115, 0);
    this.#officers.forEach((mesh, i) => {
      const officer = officers[i];
      mesh.visible = officer != null;
      if (officer != null) mesh.position.set(officer.x, officer.y + 115, 0);
    });
    this.#camera.position.x = boxer.x + SEES * 0.24;
    this.#camera.position.y = boxer.y + 90;

    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(this.#target);
    renderer.render(this.#scene, this.#camera as Camera);
    renderer.setRenderTarget(before);
  }

  dispose(): void {
    this.screens.removeFromParent();
    this.#target.dispose();
    this.#plane.dispose();
    this.#outline.dispose();
    this.#boxerMaterial.dispose();
    this.#officerMaterial.dispose();
    this.#deckMaterial.dispose();
    this.#screenMaterial.dispose();
  }
}

/** The slats of a scanned picture: this much of the deck, then this much of nothing. */
const SLAT = 22;
const SLIT = 10;

/** The deck in slats, front to back, where it has planks: a gap in the pier is one on the monitor as well. */
function outlineOf(level: PierLevel): BufferGeometry {
  const corners: number[] = [];
  for (let along = 0; along < level.length; along += level.tile) {
    for (let deep = 0; deep < level.depth; deep += SLAT + SLIT) {
      const deck = level.deckAt(along, deep);
      if (deck === undefined) continue;
      const left = level.xOf(along, deep);
      const right = left + level.tile;
      const bottom = deck + deep;
      const top = bottom + SLAT;
      corners.push(left, bottom, 0, right, bottom, 0, right, top, 0, left, bottom, 0, right, top, 0, left, top, 0);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(corners), 3));
  return geometry;
}
