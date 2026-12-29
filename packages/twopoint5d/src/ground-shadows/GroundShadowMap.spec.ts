import {vec2, vec3} from 'three/tsl';
import {
  BatchedMesh,
  BoxGeometry,
  SphereGeometry,
  Color,
  Frustum,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Node,
  PerspectiveCamera,
  RenderTarget,
  SkinnedMesh,
  type Sphere,
  Vector2,
  Vector3,
} from 'three/webgpu';
import {describe, expect, it, vi} from 'vitest';
import {type RecordedDraw, recordingRenderer} from '../testing/recordingRenderer.js';
import {graphSignature, nodesOf, textureNodesOf} from '../testing/spriteGraph.js';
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

    it('a heightAt that is no function', () => {
      expect(() => make({heightAt: 20 as unknown as () => number})).toThrow(
        new TypeError('new GroundShadowMap(): heightAt must be a function, got 20'),
      );
    });

    it('a heightAt that answers no finite number; every map stays where it was', () => {
      let height: unknown = 0;
      const {map, camera, renderer} = drawn({heightAt: () => height as number});
      const near = camera.position.clone();
      camera.position.x = 300;
      for (const [answer, told] of [
        [Number.NaN, 'NaN'],
        [undefined, 'undefined'],
        ['12', '"12"'],
      ] as const) {
        height = answer;
        expect(() => map.update(camera, renderer)).toThrow(
          new RangeError(`GroundShadowMap#update(): heightAt must answer a finite number, got ${told}`),
        );
      }
      expect(renderer.halvesDrawn()).toEqual([]);

      height = 0;
      camera.position.copy(near);
      map.update(camera, renderer);
      expect(renderer.halvesDrawn()).toEqual([]);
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

    it('shadeAtPoint of what is no node', () => {
      expect(() => make().shadeAtPoint(new Vector3() as unknown as Node<'vec3'>)).toThrow(
        /^GroundShadowMap#shadeAtPoint\(\): point must be a TSL node, got /,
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

  it.each(['clear', 'render'] as const)('a renderer whose %s() throws gets its state back, and the next update draws', (call) => {
    const map = make();
    const renderer = recordingRenderer();
    const target = new RenderTarget(4, 4);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x336699, 0.25);
    vi.spyOn(renderer, call).mockImplementationOnce(() => {
      throw new Error('not initialized');
    });
    const camera = cameraAt(0, 5, 0);
    expect(() => map.update(camera, renderer)).toThrow('not initialized');
    expect(renderer.getRenderTarget()).toBe(target);
    expect(renderer.getClearColor(new Color() as never).getHex()).toBe(0x336699);
    expect(renderer.getClearAlpha()).toBe(0.25);
    map.update(camera, renderer);
    expect(renderer.halvesDrawn()).toEqual([512, 64, 16]);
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

  it('addMesh casts, a moved mesh and removeMesh redraw the maps that show the shadow', () => {
    const map = make();
    const camera = cameraAt(0, 5, 0);
    const renderer = recordingRenderer();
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
    expect(redrawn()).toEqual([16]);
    expect(new Vector3(0, 2, 0).applyMatrix4(proxy.matrix).toArray()).toEqual(flattened(1.8, 0, 0.6));

    map.addMesh(caster);
    expect(scene.children).toHaveLength(1);
    expect(redrawn()).toEqual([]);

    map.removeMesh(caster);
    expect(redrawn()).toEqual([16]);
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
    expect(renderer.halvesDrawn()).toEqual([16]);
    expect(proxy.geometry).toBe(caster.geometry);
    expect(freed).toHaveBeenCalledTimes(1);
    expect(oldGeometryDispose).not.toHaveBeenCalled();
    renderer.reset();
    map.update(camera, renderer);
    expect(renderer.halvesDrawn()).toEqual([]);
  });

  describe('a mesh draws the maps that show its shadow', () => {
    // the near map is read alone up to 11.2 of its 16, the middle one up to 44.8 of its 64; the shadow of the
    // box reaches 1.5 around its middle
    /** A map that has drawn a box at `x`, and a step that answers the halves drawn by the next update. */
    const withBoxAt = (x: number, height = 5) => {
      const map = make();
      const camera = cameraAt(0, height, 0);
      const renderer = recordingRenderer();
      const caster = box();
      caster.position.x = x;
      map.addMesh(caster);
      const next = () => {
        renderer.reset();
        map.update(camera, renderer);
        return renderer.halvesDrawn();
      };
      next();
      return {map, camera, caster, next};
    };

    it.each([
      ['beside the camera, the near map alone', 0, 1, [16]],
      ['on the rim of the near map, the middle one too', 13, 13.5, [64, 16]],
      ['beyond the near map, the middle map alone', 30, 31, [64]],
      ['on the rim of the middle map, the far one too', 50, 51, [512, 64]],
      ['beyond the middle map, the far map alone', 100, 101, [512]],
      ['from afar to the camera, where it was and where it is', 100, 0, [512, 16]],
    ])('moved %s', (_label, from, to, halves) => {
      const {caster, next} = withBoxAt(from);
      expect(next()).toEqual([]);
      caster.position.x = to;
      expect(next()).toEqual(halves);
      expect(next()).toEqual([]);
    });

    it('added, given another geometry and removed beside the camera, the near map', () => {
      const {map, next} = withBoxAt(100);
      const caster = box();
      map.addMesh(caster);
      expect(next()).toEqual([16]);
      (caster as Mesh).geometry = new SphereGeometry();
      expect(next()).toEqual([16]);
      map.removeMesh(caster);
      expect(next()).toEqual([16]);
      expect(next()).toEqual([]);
    });

    it('a map whose change the next one in covers is drawn once that one moves on', () => {
      const {camera, caster, next} = withBoxAt(0);
      caster.position.x = 1;
      expect(next()).toEqual([16]);
      camera.position.x = 2.1;
      expect(next()).toEqual([64, 16]);
      camera.position.x = 8.1;
      expect(next()).toEqual([512, 64, 16]);
    });

    it('the same way of the camera without a moved mesh draws the maps that move', () => {
      const {camera, next} = withBoxAt(0);
      camera.position.x = 2.1;
      expect(next()).toEqual([16]);
      camera.position.x = 8.1;
      expect(next()).toEqual([64, 16]);
    });

    it('while the near map covers the middle one, it covers the far one too', () => {
      const {camera, caster, next} = withBoxAt(20, 40);
      caster.position.x = 21;
      expect(next()).toEqual([64]);
      camera.position.y = 5;
      expect(next()).toEqual([512, 64, 16]);
    });

    it('one its owner does not have culled draws every map', () => {
      const {map, caster, next} = withBoxAt(0);
      caster.frustumCulled = false;
      caster.position.x = 1;
      expect(next()).toEqual([512, 64, 16]);
      caster.position.x = 2;
      expect(next()).toEqual([512, 64, 16]);
      map.removeMesh(caster);
      expect(next()).toEqual([512, 64, 16]);
    });

    it('a geometry shrunk in place draws the maps that hold its old shadow', () => {
      const {camera, caster, next} = withBoxAt(0);
      caster.geometry.scale(30, 1, 1);
      caster.geometry.computeBoundingSphere();
      next();
      expect(next()).toEqual([]);

      caster.geometry.scale(1 / 30, 1, 1);
      caster.geometry.computeBoundingSphere();
      camera.position.x = 2.1;
      // the middle map holds the wide shadow beyond what the near map hides of it
      expect(next()).toEqual([64, 16]);
      caster.position.x = 1;
      expect(next()).toEqual([16]);
    });

    it('one taken out before it was ever drawn draws none', () => {
      const {map, next} = withBoxAt(0);
      const caster = box();
      map.addMesh(caster);
      map.removeMesh(caster);
      expect(next()).toEqual([]);
    });
  });

  describe('a mesh beyond a map is left out of it', () => {
    const inside = (map: RecordedDraw, proxy: Mesh): boolean => {
      map.camera.updateMatrixWorld();
      const view = new Matrix4().multiplyMatrices(map.camera.projectionMatrix, map.camera.matrixWorldInverse);
      proxy.updateMatrixWorld();
      return new Frustum().setFromProjectionMatrix(view, map.camera.coordinateSystem).intersectsObject(proxy);
    };

    it('drawn where its shadow reaches, near, middle and far', () => {
      const map = make();
      const camera = cameraAt(0, 5, 0);
      const renderer = recordingRenderer();
      const caster = box();
      caster.position.set(100, 0, 0); // beyond the middle map of 64, within the far one of 512
      map.addMesh(caster);
      map.update(camera, renderer);
      const [far, middle, near] = renderer.draws;
      const proxy = far!.scene.children[0] as Mesh;
      expect([far!, middle!, near!].map((draw) => inside(draw, proxy))).toEqual([true, false, false]);

      caster.frustumCulled = false;
      caster.position.x = 101;
      renderer.reset();
      map.update(camera, renderer);
      expect(proxy.frustumCulled).toBe(false);
      expect(renderer.halvesDrawn()).toEqual([512, 64, 16]);
    });

    it('its sphere holds every corner of the shadow, however the mesh is turned and scaled and however low the sun', () => {
      const {map, camera, renderer} = drawn();
      const caster = new Mesh(new BoxGeometry(1, 9, 3).translate(0.5, 4.5, 0), new MeshBasicMaterial());
      map.addMesh(caster);
      const corners = caster.geometry.getAttribute('position');
      for (let i = 0; i < 60; i++) {
        caster.rotation.set(i * 0.7, i * 1.3, i * 2.1);
        caster.scale.set(1 + (i % 3), 1 + (i % 4) * 0.5, 0.4);
        map.setSun(new Vector3(Math.cos(i), 0.08 + (i % 5) * 0.4, Math.sin(i)));
        renderer.reset();
        map.update(camera, renderer);
        const proxy = renderer.draws[0]!.scene.children[0] as Mesh & {boundingSphere: Sphere};
        proxy.updateMatrixWorld();
        const sphere = proxy.boundingSphere.clone().applyMatrix4(proxy.matrixWorld);
        for (let k = 0; k < corners.count; k++) {
          const corner = new Vector3().fromBufferAttribute(corners, k).applyMatrix4(proxy.matrixWorld);
          expect(corner.distanceTo(sphere.center)).toBeLessThanOrEqual(sphere.radius + 1e-6);
        }
      }
    });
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
    const map = make();
    const camera = cameraAt(0, 5, 0);
    const renderer = recordingRenderer();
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
    expect(() => map.shadeAtPoint(vec3(0, 0, 0) as unknown as Node<'vec3'>)).toThrow(
      new Error('GroundShadowMap#shadeAtPoint(): the map is disposed'),
    );
  });

  describe('on hills', () => {
    // 1 unit of height shifts a point 2 along -x and 1 along -z: every centre below is a whole number
    const SUN = new Vector3(2, 1, 1);

    /** The centres of the maps by their halves, after the first update of a map in SUN. */
    const centresOf = (map: GroundShadowMap, camera: PerspectiveCamera, sun = SUN) => {
      const renderer = recordingRenderer();
      map.setSun(sun);
      map.update(camera, renderer);
      const halves = renderer.halvesDrawn();
      return Object.fromEntries(renderer.draws.map(({camera: {position}}, i) => [halves[i], [position.x, position.z]]));
    };

    it('the maps lie around the ground under the camera, laid onto y = 0 along the sun', () => {
      const asked: number[][] = [];
      const map = make({
        endless: true,
        heightAt: (x, z) => {
          asked.push([x, z]);
          return 20;
        },
      });
      expect(centresOf(map, cameraAt(100, 25, 60))).toEqual({512: [60, 40], 64: [60, 40], 16: [60, 40]});
      expect(asked).toEqual([[100, 60]]);
    });

    it('the ground below y = 0 shifts them the other way', () => {
      const map = make({endless: true, heightAt: () => -20});
      expect(centresOf(map, cameraAt(100, -15, 60))).toEqual({512: [140, 80], 64: [140, 80], 16: [140, 80]});
    });

    it('the near map takes the height of the camera above its ground', () => {
      const {map, camera, renderer} = drawn({heightAt: () => 200});
      expect(renderer.halvesDrawn()).toEqual([]);
      camera.position.y = 210;
      map.update(camera, renderer);
      expect(renderer.halvesDrawn()).toEqual([]);
      camera.position.y = 220;
      map.update(camera, renderer);
      expect(renderer.halvesDrawn()).toEqual([32]);
    });

    it('the finite far map lies about the origin, laid onto y = 0 from the height there', () => {
      const map = make({heightAt: (x) => (x === 0 ? 8 : 20)});
      const camera = cameraAt(100, 25, 60);
      expect(centresOf(map, camera)).toEqual({512: [-16, -8], 64: [60, 40], 16: [60, 40]});

      const renderer = recordingRenderer();
      camera.position.x = 1000;
      map.update(camera, renderer);
      expect(renderer.halvesDrawn()).toEqual([64, 16]);
    });

    it('a ground climbed under a camera that stays at its x and z moves the maps', () => {
      let height = 0;
      const {map, camera, renderer} = drawn({heightAt: () => height, endless: true});
      map.setSun(SUN);
      map.update(camera, renderer);
      renderer.reset();
      height = 1;
      map.update(camera, renderer);
      expect(renderer.halvesDrawn()).toEqual([16]);
      height = 5;
      renderer.reset();
      map.update(camera, renderer);
      expect(renderer.halvesDrawn()).toEqual([64, 16]);
    });

    it('a sun at or below the horizon shifts nothing', () => {
      const map = make({heightAt: () => 20, endless: true});
      expect(centresOf(map, cameraAt(100, 25, 60), new Vector3(1, 0, 0))).toEqual({512: [100, 60], 64: [100, 60], 16: [100, 60]});
    });

    it('a roof far from the origin lies in the far map with endless, seen from beside it', () => {
      const sun = new Vector3(-0.4, 1, -0.3);
      const roof = {nearHalf: 12, middleHalf: 24, farHalf: 48, heightAt: () => 64};
      // the middle of the roof at (300, 64, 200) reads y = 0 at (325.6, 219.2)
      const holds = (endless: boolean) => {
        const [x, z] = centresOf(make({...roof, endless}), cameraAt(300, 70, 240), sun)[48]!;
        return Math.max(Math.abs(325.6 - x!), Math.abs(219.2 - z!)) < 0.95 * 48;
      };
      expect(holds(true)).toBe(true);
      expect(holds(false)).toBe(false);
    });

    it('without heightAt the maps lie around the camera, whatever the sun', () => {
      const map = make({endless: true});
      expect(centresOf(map, cameraAt(100, 5, 60))).toEqual({512: [100, 60], 64: [100, 60], 16: [100, 60]});
    });

    it('shadeAtPoint reads the three maps, shifted by the height of the point', () => {
      const map = make({heightAt: () => 0});
      const renderer = recordingRenderer();
      map.update(cameraAt(0, 5, 0), renderer);
      const node = map.shadeAtPoint(vec3(1, 2, 3) as unknown as Node<'vec3'>);
      expect(node.isNode).toBe(true);
      const textures = new Set(textureNodesOf(node).map((texture) => texture.value));
      for (const {target} of renderer.draws) expect(textures).toContain(target!.texture);

      const shiftIn = (root: Node) => {
        const flat = new Set(nodesOf(map.shadeAt(vec2(0, 0) as unknown as Node<'vec2'>)));
        const added = [...nodesOf(root)].filter((it) => !flat.has(it));
        const values = added.map((it) => (it as unknown as {value?: unknown}).value);
        return values.filter((value): value is Vector2 => value instanceof Vector2);
      };
      // of the uniforms, the shift alone is one shadeAt() does not read
      const shifts = () => shiftIn(node).map((shift) => shift.toArray());
      map.setSun(SUN);
      map.update(cameraAt(0, 5, 0), renderer);
      expect(shifts()).toEqual([[expect.closeTo(2, 12), expect.closeTo(1, 12)]]);

      // the readers turn with the maps: a map not drawn yet for the new sun is read by the old one
      map.setSun(new Vector3(1, 1, 0));
      expect(shifts()).toEqual([[expect.closeTo(2, 12), expect.closeTo(1, 12)]]);
      // a camera nowhere moves no map, but the maps are drawn for the new sun
      renderer.reset();
      map.update(cameraAt(Number.NaN, 5, 0), renderer);
      expect(renderer.halvesDrawn()).toEqual([512, 64, 16]);
      expect(shifts()).toEqual([[expect.closeTo(1, 12), 0]]);

      map.setSun(new Vector3(1, -1, 0));
      map.update(cameraAt(0, 5, 0), renderer);
      expect(shifts()).toEqual([[0, 0]]);
    });

    it('an update that throws leaves the readers with the maps', () => {
      let height = 20;
      const map = make({heightAt: () => height});
      const renderer = recordingRenderer();
      const camera = cameraAt(0, 25, 0);
      map.setSun(SUN);
      map.update(camera, renderer);
      const uniforms = () =>
        [...nodesOf(map.shadeAtPoint(vec3(0, 0, 0) as unknown as Node<'vec3'>))]
          .map((node) => (node as unknown as {value?: unknown}).value)
          .filter((value): value is Vector2 => value instanceof Vector2)
          .map((value) => value.toArray());
      const before = uniforms();
      map.setSun(new Vector3(1, 1, 0));
      height = Number.NaN;
      expect(() => map.update(camera, renderer)).toThrow(RangeError);
      expect(uniforms()).toEqual(before);
    });

    it('shadeAt reads as on a flat ground', () => {
      const at = () => vec2(1, 2) as unknown as Node<'vec2'>;
      expect(graphSignature(make({heightAt: () => 20}).shadeAt(at()))).toBe(graphSignature(make().shadeAt(at())));
    });
  });
});

/** The expected point, near enough: the flatten works in floats of the normalized sun. */
function flattened(x: number, y: number, z: number): number[] {
  return [expect.closeTo(x, 12), expect.closeTo(y, 12), expect.closeTo(z, 12)] as unknown as number[];
}
