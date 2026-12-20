import {vec2} from 'three/tsl';
import {
  BatchedMesh,
  BoxGeometry,
  SphereGeometry,
  Color,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  type Node,
  PerspectiveCamera,
  RenderTarget,
  SkinnedMesh,
  Vector3,
} from 'three/webgpu';
import {describe, expect, it, vi} from 'vitest';
import {recordingRenderer} from '../testing/recordingRenderer.js';
import {textureNodesOf} from '../testing/spriteGraph.js';
import {GroundShadowMap, type GroundShadowMapOptions} from './GroundShadowMap.js';

const HALVES = {mapSize: 256, nearHalf: 16, middleHalf: 64, farHalf: 512};

const make = (options: Partial<GroundShadowMapOptions> = {}) => new GroundShadowMap({...HALVES, ...options});

const cameraAt = (x: number, y: number, z: number) => {
  const camera = new PerspectiveCamera();
  camera.position.set(x, y, z);
  return camera;
};

/** A map, a camera at (0, 5, 0) and a renderer, after the first update. */
const drawn = (options: Partial<GroundShadowMapOptions> = {}) => {
  const map = make(options);
  const camera = cameraAt(0, 5, 0);
  const renderer = recordingRenderer();
  map.update(camera, renderer);
  renderer.reset();
  return {map, camera, renderer};
};

const box = () => new Mesh(new BoxGeometry(), new MeshBasicMaterial());

describe('GroundShadowMap', () => {
  describe('refusals', () => {
    it('options that are no object', () => {
      expect(() => new GroundShadowMap(3 as unknown as GroundShadowMapOptions)).toThrow(
        new TypeError('new GroundShadowMap(): the options must be an object {nearHalf, middleHalf, farHalf}, got 3'),
      );
    });

    it('a mapSize that is no power of two from 256 to 8192', () => {
      for (const mapSize of [1000, 128, 16384]) {
        expect(() => make({mapSize})).toThrow(
          new RangeError(`new GroundShadowMap(): mapSize must be a power of two from 256 to 8192, got ${mapSize}`),
        );
      }
    });

    it('halves that are no finite number above 0', () => {
      expect(() => make({nearHalf: 0})).toThrow(
        new RangeError('new GroundShadowMap(): nearHalf must be a finite number above 0, got 0'),
      );
      expect(() => make({middleHalf: Infinity})).toThrow(
        new RangeError('new GroundShadowMap(): middleHalf must be a finite number above 0, got Infinity'),
      );
      expect(() => make({farHalf: NaN})).toThrow(
        new RangeError('new GroundShadowMap(): farHalf must be a finite number above 0, got NaN'),
      );
    });

    it('a nearHalf larger than middleHalf', () => {
      expect(() => make({nearHalf: 64, middleHalf: 32})).toThrow(
        new RangeError('new GroundShadowMap(): nearHalf must not be larger than middleHalf, got 64 and 32'),
      );
    });

    it('a middleHalf larger than farHalf', () => {
      expect(() => make({middleHalf: 600, farHalf: 512})).toThrow(
        new RangeError('new GroundShadowMap(): middleHalf must not be larger than farHalf, got 600 and 512'),
      );
    });

    it('an endless that is no boolean', () => {
      expect(() => make({endless: 'yes' as unknown as boolean})).toThrow(
        new TypeError('new GroundShadowMap(): endless must be true or false, got "yes"'),
      );
    });

    it('addMesh of what is no Mesh', () => {
      const map = make();
      expect(() => map.addMesh({} as Mesh)).toThrow(
        new TypeError('GroundShadowMap#addMesh(): the mesh must be a three.js Mesh, got {}'),
      );
      expect(() => map.addMesh(new Group() as unknown as Mesh)).toThrow(
        new TypeError('GroundShadowMap#addMesh(): the mesh must be a three.js Mesh, got Group'),
      );
    });

    it('addMesh of an instanced or a skinned mesh', () => {
      const map = make();
      const geometry = new BoxGeometry();
      const material = new MeshBasicMaterial();
      for (const [mesh, type] of [
        [new InstancedMesh(geometry, material, 2), 'InstancedMesh'],
        [new SkinnedMesh(geometry, material), 'SkinnedMesh'],
        [new BatchedMesh(1, 24, 36, material), 'BatchedMesh'],
      ] as const) {
        expect(() => map.addMesh(mesh as unknown as Mesh)).toThrow(
          new TypeError(
            `GroundShadowMap#addMesh(): takes a plain Mesh, got ${type} — the map flattens one geometry at its world matrix, not instances, batches or bones`,
          ),
        );
      }
    });

    it('setSun of what is no Vector3, holds a number that is not finite or has no length; the sun stays', () => {
      const map = make();
      const camera = cameraAt(0, 5, 0);
      const renderer = recordingRenderer();
      map.addMesh(box());
      map.update(camera, renderer);
      const proxy = renderer.draws[0]!.scene.children[0]!;
      renderer.reset();

      expect(() => map.setSun({x: 0, y: 1, z: 0} as Vector3)).toThrow(
        new TypeError('GroundShadowMap#setSun(): towardsSun must be a three.js Vector3, got {x: 0, y: 1, z: 0}'),
      );
      expect(() => map.setSun(new Vector3(0, 0, 0))).toThrow(
        new RangeError('GroundShadowMap#setSun(): towardsSun must hold finite numbers and have a length above 0, got [0, 0, 0]'),
      );
      expect(() => map.setSun(new Vector3(NaN, 1, 0))).toThrow(
        new RangeError(
          'GroundShadowMap#setSun(): towardsSun must hold finite numbers and have a length above 0, got [NaN, 1, 0]',
        ),
      );

      map.update(camera, renderer);
      expect(renderer.halvesDrawn()).toEqual([]);
      expect(new Vector3(0, 2, 0).applyMatrix4(proxy.matrix).toArray()).toEqual(flattened(0.8, 0, 0.6));
    });

    it('update with what is no camera or no renderer', () => {
      const map = make();
      const renderer = recordingRenderer();
      expect(() => map.update({} as PerspectiveCamera, renderer)).toThrow(
        new TypeError('GroundShadowMap#update(): the camera is no three.js Camera, got {}'),
      );
      expect(() => map.update(cameraAt(0, 5, 0), undefined as unknown as typeof renderer)).toThrow(
        new TypeError('GroundShadowMap#update(): the renderer must be a three.js WebGPURenderer, got undefined'),
      );
      expect(renderer.draws).toEqual([]);
    });

    it('shadeAt of what is no node', () => {
      expect(() => make().shadeAt(3 as unknown as Node<'vec2'>)).toThrow(
        new TypeError('GroundShadowMap#shadeAt(): xz must be a TSL node, got 3'),
      );
    });
  });

  it('the first update draws the far, the middle and the near map', () => {
    const map = make();
    const renderer = recordingRenderer();
    const clear = vi.spyOn(renderer, 'clear');
    const render = vi.spyOn(renderer, 'render');
    map.update(cameraAt(0, 5, 0), renderer);

    expect(renderer.halvesDrawn()).toEqual([512, 64, 16]);
    const targets = renderer.draws.map((draw) => draw.target);
    expect(new Set(targets).size).toBe(3);
    for (const target of targets) expect(target).toBeInstanceOf(RenderTarget);
    expect(clear).toHaveBeenCalledTimes(3);
    for (let i = 0; i < 3; i++) {
      expect(clear.mock.invocationCallOrder[i]!).toBeLessThan(render.mock.invocationCallOrder[i]!);
      if (i > 0) expect(clear.mock.invocationCallOrder[i]!).toBeGreaterThan(render.mock.invocationCallOrder[i - 1]!);
    }
  });

  it('a still frame draws nothing', () => {
    const {map, camera, renderer} = drawn();
    map.update(camera, renderer);
    expect(renderer.halvesDrawn()).toEqual([]);
  });

  it('the near map follows after an eighth of its half, the middle map after a sixteenth of its side', () => {
    const {map, camera, renderer} = drawn();
    const step = (x: number) => {
      camera.position.x = x;
      renderer.reset();
      map.update(camera, renderer);
      return renderer.halvesDrawn();
    };
    expect(step(1.9)).toEqual([]);
    expect(step(2.1)).toEqual([16]);
    expect(step(8.1)).toEqual([64, 16]);
  });

  it('the maps follow the camera on their texel grid', () => {
    const map = make();
    const renderer = recordingRenderer();
    map.update(cameraAt(10.3, 5, -7.7), renderer);
    const [, middle, near] = renderer.draws;
    expect([near!.camera.position.x, near!.camera.position.z]).toEqual([10.25, -7.75]);
    expect([middle!.camera.position.x, middle!.camera.position.z]).toEqual([10.5, -7.5]);
  });

  it('a rising camera widens the near map and leaves the middle one', () => {
    const {map, camera, renderer} = drawn();
    camera.position.y = 40;
    map.update(camera, renderer);
    expect(renderer.halvesDrawn()).toEqual([64]);

    renderer.reset();
    camera.position.y = 5;
    map.update(camera, renderer);
    expect(renderer.halvesDrawn()).toEqual([64, 16]);
  });

  it('a camera hovering at a step draws the near map once', () => {
    const {map, camera, renderer} = drawn();
    camera.position.y = 33;
    map.update(camera, renderer);
    expect(renderer.halvesDrawn()).toEqual([64]);
    for (const y of [30, 31, 29]) {
      renderer.reset();
      camera.position.y = y;
      map.update(camera, renderer);
      expect(renderer.halvesDrawn()).toEqual([]);
    }
  });

  it('a camera at a position that is not finite moves no map', () => {
    const map = make();
    const camera = cameraAt(0, 5, 0);
    const renderer = recordingRenderer();
    map.update(camera, renderer);
    const near = renderer.draws[2]!.camera;
    for (const [x, y] of [
      [Number.NaN, 5],
      [0, Number.POSITIVE_INFINITY],
    ] as const) {
      renderer.reset();
      camera.position.set(x, y, 0);
      map.update(camera, renderer);
      expect(renderer.halvesDrawn()).toEqual([]);
      expect(near.position.toArray()).toEqual([0, 100, 0]);
      expect(near.right).toBe(16);
    }
  });

  it('the finite far map stays about the origin', () => {
    const map = make();
    const renderer = recordingRenderer();
    const camera = cameraAt(0, 5, 0);
    map.update(camera, renderer);
    const far = renderer.draws[0]!.camera;
    renderer.reset();
    camera.position.x = 300;
    map.update(camera, renderer);
    expect(renderer.halvesDrawn()).not.toContain(512);
    expect(far.position.toArray()).toEqual([0, 100, 0]);
  });

  it('the far map of an endless map follows the camera', () => {
    const {map, camera, renderer} = drawn({endless: true});
    camera.position.x = 63.9;
    map.update(camera, renderer);
    expect(renderer.halvesDrawn()).not.toContain(512);

    renderer.reset();
    camera.position.x = 64.1;
    map.update(camera, renderer);
    expect(renderer.halvesDrawn()[0]).toBe(512);
    expect(renderer.draws[0]!.camera.position.x).toBe(64);
  });

  it('the near map is never wider than the far one', () => {
    const {map, camera, renderer} = drawn();
    camera.position.y = 5000;
    map.update(camera, renderer);
    expect(renderer.halvesDrawn()).toEqual([512]);
  });

  it('setSun redraws every map', () => {
    const {map, camera, renderer} = drawn();
    map.setSun(new Vector3(1, 1, 0));
    map.update(camera, renderer);
    expect(renderer.halvesDrawn()).toEqual([512, 64, 16]);
  });

  it('addMesh casts, a moved mesh and removeMesh redraw every map', () => {
    const {map, camera, renderer} = drawn();
    const caster = box();
    const redrawn = () => {
      renderer.reset();
      map.update(camera, renderer);
      return renderer.halvesDrawn();
    };

    map.addMesh(caster);
    expect(redrawn()).toEqual([512, 64, 16]);
    const scene = renderer.draws[0]!.scene;
    expect(scene.children).toHaveLength(1);
    const proxy = scene.children[0] as Mesh;
    expect(proxy.geometry).toBe(caster.geometry);
    // the near camera sees layer 1, the middle and the far camera layer 2: a proxy lies on both
    expect(renderer.draws.map(({camera}) => camera.layers.mask)).toEqual([1 << 2, 1 << 2, 1 << 1]);
    for (const {camera} of renderer.draws) expect(proxy.layers.test(camera.layers)).toBe(true);
    // the default sun, normalize(−0.4, 1, −0.3), lays a point 2 above the ground 0.8 along x and 0.6 along z
    expect(new Vector3(0, 2, 0).applyMatrix4(proxy.matrix).toArray()).toEqual(flattened(0.8, 0, 0.6));
    expect(redrawn()).toEqual([]);

    caster.position.x = 1;
    expect(redrawn()).toEqual([512, 64, 16]);
    expect(new Vector3(0, 2, 0).applyMatrix4(proxy.matrix).toArray()).toEqual(flattened(1.8, 0, 0.6));

    map.addMesh(caster);
    expect(scene.children).toHaveLength(1);
    expect(redrawn()).toEqual([]);

    map.removeMesh(caster);
    expect(redrawn()).toEqual([512, 64, 16]);
    expect(scene.children).toHaveLength(0);
    map.removeMesh(caster);
    expect(redrawn()).toEqual([]);
  });

  it('removeMesh lets the renderer free the proxy once, and keeps the mesh, its geometry and material', () => {
    const {map, camera, renderer} = drawn();
    const caster = box();
    map.addMesh(caster);
    map.update(camera, renderer);
    const proxy = renderer.draws[0]!.scene.children[0] as Mesh;
    const freed = vi.fn();
    proxy.addEventListener('dispose', freed);
    const geometryDispose = vi.spyOn(caster.geometry, 'dispose');
    const materialDispose = vi.spyOn(caster.material, 'dispose');
    map.removeMesh(caster);
    map.removeMesh(caster);
    expect(freed).toHaveBeenCalledTimes(1);
    expect(geometryDispose).not.toHaveBeenCalled();
    expect(materialDispose).not.toHaveBeenCalled();
  });

  it('a mesh given another geometry casts the new one', () => {
    const {map, camera, renderer} = drawn();
    const caster = box();
    map.addMesh(caster);
    map.update(camera, renderer);
    const proxy = renderer.draws[0]!.scene.children[0] as Mesh;
    const freed = vi.fn();
    proxy.addEventListener('dispose', freed);
    const oldGeometryDispose = vi.spyOn(caster.geometry, 'dispose');

    (caster as Mesh).geometry = new SphereGeometry();
    renderer.reset();
    map.update(camera, renderer);
    expect(renderer.halvesDrawn()).toEqual([512, 64, 16]);
    expect(proxy.geometry).toBe(caster.geometry);
    expect(freed).toHaveBeenCalledTimes(1);
    expect(oldGeometryDispose).not.toHaveBeenCalled();
    renderer.reset();
    map.update(camera, renderer);
    expect(renderer.halvesDrawn()).toEqual([]);
  });

  it('a mesh casts whatever its visible', () => {
    const {map, camera, renderer} = drawn();
    const caster = box();
    caster.visible = false;
    map.addMesh(caster);
    map.update(camera, renderer);
    expect((renderer.draws[0]!.scene.children[0] as Mesh).visible).toBe(true);
  });

  it('a sun at or below the horizon hides the mesh proxies', () => {
    const {map, camera, renderer} = drawn();
    const caster = box();
    map.addMesh(caster);
    map.update(camera, renderer);
    const proxy = renderer.draws[0]!.scene.children[0] as Mesh;
    renderer.reset();

    map.setSun(new Vector3(1, -0.1, 0));
    map.update(camera, renderer);
    expect(proxy.visible).toBe(false);
    expect(renderer.halvesDrawn()).toEqual([512, 64, 16]);

    renderer.reset();
    caster.position.x = 3;
    map.update(camera, renderer);
    expect(renderer.halvesDrawn()).toEqual([]);

    map.setSun(new Vector3(0, 1, 0));
    map.update(camera, renderer);
    expect(proxy.visible).toBe(true);
  });

  it('update leaves the renderer as it found it', () => {
    const map = make();
    const renderer = recordingRenderer();
    const own = new RenderTarget(4, 4);
    renderer.setRenderTarget(own);
    renderer.setClearColor(0x336699, 0.5);
    const clears: [number, number][] = [];
    vi.spyOn(renderer, 'clear').mockImplementation(() => {
      clears.push([renderer.getClearColor(new Color()).getHex(), renderer.getClearAlpha()]);
    });

    map.update(cameraAt(0, 5, 0), renderer);

    expect(clears).toEqual([
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
    expect(renderer.getRenderTarget()).toBe(own);
    expect(renderer.getClearColor(new Color()).getHex()).toBe(0x336699);
    expect(renderer.getClearAlpha()).toBe(0.5);
  });

  it('shadeAt answers a node', () => {
    const map = make();
    const renderer = recordingRenderer();
    map.update(cameraAt(0, 5, 0), renderer);
    const node = map.shadeAt(vec2(1, 2) as unknown as Node<'vec2'>);
    expect(node.isNode).toBe(true);
    const textures = new Set(textureNodesOf(node).map((texture) => texture.value));
    expect(renderer.draws).toHaveLength(3);
    for (const {target} of renderer.draws) expect(textures).toContain(target!.texture);
  });

  it('dispose releases the targets and the proxy material, never the mesh', () => {
    const {map, camera, renderer} = drawn();
    const caster = box();
    map.addMesh(caster);
    map.update(camera, renderer);
    const targets = renderer.draws.map((draw) => draw.target!);
    const proxy = renderer.draws[0]!.scene.children[0] as Mesh;
    const spies = [...targets, proxy.material as MeshBasicMaterial].map((owned) => vi.spyOn(owned, 'dispose'));
    const geometryDispose = vi.spyOn(caster.geometry, 'dispose');
    const materialDispose = vi.spyOn(caster.material, 'dispose');

    map.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
    expect(geometryDispose).not.toHaveBeenCalled();
    expect(materialDispose).not.toHaveBeenCalled();

    renderer.reset();
    camera.position.x = 100;
    map.update(camera, renderer);
    expect(renderer.draws).toEqual([]);
    map.dispose();
    for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
    expect(() => map.addMesh(box())).toThrow(new Error('GroundShadowMap#addMesh(): the map is disposed'));
    expect(() => map.setSun(new Vector3(1, 1, 0))).not.toThrow();
    expect(() => map.remove({} as never)).not.toThrow();
    expect(() => map.removeMesh(caster)).not.toThrow();
    expect(() => map.shadeAt(vec2(0, 0) as unknown as Node<'vec2'>)).toThrow(
      new Error('GroundShadowMap#shadeAt(): the map is disposed'),
    );
  });
});

/** The expected point, near enough: the flatten works in floats of the normalized sun. */
function flattened(x: number, y: number, z: number): number[] {
  return [expect.closeTo(x, 12), expect.closeTo(y, 12), expect.closeTo(z, 12)] as unknown as number[];
}
