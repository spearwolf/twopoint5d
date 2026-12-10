import {on} from '@spearwolf/eventize';
import {
  BoxGeometry,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  Object3D,
  OrthographicCamera,
  PerspectiveCamera,
  Texture,
  Vector3,
} from 'three/webgpu';
import {beforeEach, describe, expect, test, vi} from 'vitest';
import {OnPickTargetsChanged} from '../events.js';
import {FeatureSprites} from '../sprites/FeatureSprites/FeatureSprites.js';
import {TexturedSpriteKind} from '../sprites/presets.js';
import {SpritePicker} from '../sprites/SpritePicker.js';
import {StageDirector} from '../stage/StageDirector.js';
import {StageMask} from '../stage/StageMask.js';
import {plainStage} from '../testing/stageFixtures.js';
import {PickRegistry, type PickStage} from './PickRegistry.js';

// an orthographic camera of 800 × 600 units on a view of 800 × 600 CSS px: one unit is one pixel,
// the origin in the middle of the view, y up
const view = {width: 800, height: 600};
const at = (x: number, y: number) => ({x: x + 400, y: 300 - y});

function orthoCamera(): OrthographicCamera {
  const camera = new OrthographicCamera(-400, 400, 300, -300, 0.1, 1000);
  camera.position.set(0, 0, 100);
  camera.updateMatrixWorld();
  return camera;
}

const stageWith = (camera: PerspectiveCamera | OrthographicCamera | undefined = orthoCamera()): {camera: typeof camera} => ({
  camera,
});

function box(size: number, x = 0, y = 0, z = 0): Mesh {
  const mesh = new Mesh(new BoxGeometry(size, size, size), new MeshBasicNodeMaterial());
  mesh.position.set(x, y, z);
  return mesh;
}

function anchorAt(x: number, y: number, z = 0): Object3D {
  const anchor = new Object3D();
  anchor.position.set(x, y, z);
  return anchor;
}

// a wall 1 unit thick in front of the targets at z = 0, covering the x range given
function wall(fromX: number, toX: number, z = 10): Mesh {
  const mesh = new Mesh(new BoxGeometry(toX - fromX, 600, 1), new MeshBasicNodeMaterial());
  mesh.position.set((fromX + toX) / 2, 0, z);
  return mesh;
}

// what `fn` throws, `undefined` for nothing
function thrownBy(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return undefined;
}

// an occluder group behind the anchors at z = 0, with a box at its origin
function occluderGroup(): Group {
  const group = new Group();
  group.position.z = -10;
  group.add(box(10));
  return group;
}

describe('PickRegistry', () => {
  let picks: PickRegistry;
  let stage: PickStage;

  beforeEach(() => {
    picks = new PickRegistry();
    stage = stageWith();
  });

  describe('the ray', () => {
    test('picks the hit box under the point, where it was met', () => {
      picks.register({id: 'box', stage, anchor: anchorAt(0, 0), hitObjects: [box(10)]});
      const hit = picks.pick(stage, at(2, 3), view);
      expect(hit?.target.id).toBe('box');
      expect(hit?.via).toBe('ray');
      expect(hit?.point.x).toBeCloseTo(2);
      expect(hit?.point.y).toBeCloseTo(3);
      expect(hit?.point.z).toBeCloseTo(5);
    });

    test('picks the nearer of two hit boxes', () => {
      picks.register({id: 'far', stage, anchor: anchorAt(0, 0), hitObjects: [box(10)]});
      picks.register({id: 'near', stage, anchor: anchorAt(0, 0, 20), hitObjects: [box(10, 0, 0, 20)]});
      expect(picks.pick(stage, at(0, 0), view)?.target.id).toBe('near');
    });

    test('tests a hit box that is not visible', () => {
      const hitBox = box(10);
      hitBox.visible = false;
      picks.register({id: 'box', stage, anchor: anchorAt(0, 0), hitObjects: [hitBox]});
      expect(picks.pick(stage, at(0, 0), view)?.via).toBe('ray');
    });

    test('an occluder in front hides a hit box, also from the tolerance', () => {
      picks.register({id: 'box', stage, anchor: anchorAt(0, 0), hitObjects: [box(10)]});
      picks.registerOccluders(stage, [wall(-100, 100)]);
      expect(picks.pick(stage, at(0, 0), view)).toBeUndefined();
    });

    test('an occluder behind a hit box hides nothing', () => {
      picks.register({id: 'box', stage, anchor: anchorAt(0, 0), hitObjects: [box(10)]});
      picks.registerOccluders(stage, [wall(-100, 100, -20)]);
      expect(picks.pick(stage, at(0, 0), view)?.via).toBe('ray');
    });

    test('a tap on the visible mesh that holds the anchor picks the target', () => {
      const scenery = new Group();
      const drawer = box(30, 100, 0);
      const anchor = anchorAt(0, 0);
      drawer.add(anchor);
      scenery.add(drawer, wall(-300, 50));
      picks.registerOccluders(stage, [scenery]);
      picks.register({id: 'drawer', stage, anchor});
      const hit = picks.pick(stage, at(110, 10), view);
      expect(hit?.target.id).toBe('drawer');
      expect(hit?.via).toBe('ray');
    });

    test('a disabled target is not picked', () => {
      picks.register({id: 'box', stage, anchor: anchorAt(0, 0), hitObjects: [box(10)], enabled: () => false});
      expect(picks.pick(stage, at(0, 0), view)).toBeUndefined();
    });

    test('picks under a perspective camera', () => {
      const camera = new PerspectiveCamera(60, 800 / 600, 0.1, 1000);
      camera.position.set(0, 0, 50);
      const persp = stageWith(camera);
      picks.register({id: 'box', stage: persp, anchor: anchorAt(0, 0), hitObjects: [box(10)]});
      expect(picks.pick(persp, {x: 400, y: 300}, view)?.via).toBe('ray');
    });

    test('a stage without a camera picks nothing', () => {
      const none: PickStage = {camera: undefined};
      picks.register({id: 'box', stage: none, anchor: anchorAt(0, 0), hitObjects: [box(10)]});
      expect(picks.pick(none, {x: 400, y: 300}, view)).toBeUndefined();
    });

    test('a point outside the view picks nothing', () => {
      picks.register({id: 'box', stage, anchor: anchorAt(0, 0), hitObjects: [box(1000)]});
      expect(picks.pick(stage, {x: -1, y: 300}, view)).toBeUndefined();
      expect(picks.pick(stage, {x: 400, y: 601}, view)).toBeUndefined();
    });
  });

  describe('the tolerance', () => {
    test('a tap 20 px beside a small target hits it, 30 px beside it does not', () => {
      picks.register({id: 'key', stage, anchor: anchorAt(0, 0), hitObjects: [box(4)]});
      const hit = picks.pick(stage, at(20, -20), view);
      expect(hit?.target.id).toBe('key');
      expect(hit?.via).toBe('tolerance');
      expect(hit?.point.toArray()).toEqual([0, 0, 0]);
      expect(picks.pick(stage, at(30, 0), view)).toBeUndefined();
    });

    test('the nearest anchor wins', () => {
      picks.register({id: 'right', stage, anchor: anchorAt(15, 0)});
      picks.register({id: 'left', stage, anchor: anchorAt(-12, 0)});
      expect(picks.pick(stage, at(0, 0), view)?.target.id).toBe('left');
    });

    test('an anchor behind a wall is passed over for the next one', () => {
      picks.register({id: 'hidden', stage, anchor: anchorAt(10, 0)});
      picks.register({id: 'seen', stage, anchor: anchorAt(-15, 0)});
      picks.registerOccluders(stage, [wall(5, 50)]);
      expect(picks.pick(stage, at(0, 0), view)?.target.id).toBe('seen');
    });

    test('hidden and see-through occluders hide nothing', () => {
      picks.register({id: 'key', stage, anchor: anchorAt(10, 0)});
      const hidden = wall(5, 50);
      hidden.visible = false;
      const underHidden = new Group();
      underHidden.visible = false;
      underHidden.add(wall(5, 50));
      const glass = wall(5, 50);
      glass.userData['seeThrough'] = true;
      const behindGlass = new Group();
      behindGlass.userData['seeThrough'] = true;
      behindGlass.add(wall(5, 50));
      picks.registerOccluders(stage, [hidden, underHidden, glass, behindGlass]);
      expect(picks.pick(stage, at(0, 0), view)?.target.id).toBe('key');
    });

    test('the hit boxes of other targets hide nothing', () => {
      const scenery = new Group();
      const bigHitBox = wall(-50, 50);
      scenery.add(bigHitBox);
      picks.registerOccluders(stage, [scenery]);
      picks.register({id: 'big', stage, anchor: anchorAt(300, 0), hitObjects: [bigHitBox], enabled: () => false});
      picks.register({id: 'key', stage, anchor: anchorAt(10, 0)});
      expect(picks.pick(stage, at(0, 0), view)?.target.id).toBe('key');
    });

    test('an anchor behind the camera is not picked', () => {
      const camera = new PerspectiveCamera(60, 800 / 600, 0.1, 1000);
      camera.position.set(0, 0, 50);
      const persp = stageWith(camera);
      picks.register({id: 'behind', stage: persp, anchor: anchorAt(0, 0, 60)});
      expect(picks.pick(persp, {x: 400, y: 300}, view)).toBeUndefined();
    });

    test('pick() brings the world matrices of the occluders up to date once, whatever the number of candidates', () => {
      picks.register({id: 'a', stage, anchor: anchorAt(5, 0)});
      picks.register({id: 'b', stage, anchor: anchorAt(-10, 5)});
      picks.register({id: 'c', stage, anchor: anchorAt(15, -15)});
      const group = occluderGroup();
      picks.registerOccluders(stage, [group]);
      const spy = vi.spyOn(group, 'updateWorldMatrix');
      expect(picks.pick(stage, at(0, 0), view)?.via).toBe('tolerance');
      expect(spy).toHaveBeenCalledTimes(1);
    });

    test('tolerancePx sets the size of the square', () => {
      const wide = new PickRegistry({tolerancePx: 100});
      wide.register({id: 'key', stage, anchor: anchorAt(0, 0)});
      expect(wide.tolerancePx).toBe(100);
      expect(wide.pick(stage, at(45, 45), view)?.target.id).toBe('key');
      expect(wide.pick(stage, at(55, 0), view)).toBeUndefined();
      expect(picks.tolerancePx).toBe(44);
    });
  });

  describe('through a StageDirector', () => {
    let director: StageDirector;
    let game: ReturnType<typeof layer>;
    let menu: ReturnType<typeof layer>;
    const layer = (name: string) => ({...plainStage(name), camera: orthoCamera()});

    beforeEach(() => {
      director = new StageDirector();
      director.resize(800, 600);
      game = layer('game');
      menu = layer('menu');
      director.show(game);
      director.show(menu);
      picks.register({id: 'door', stage: game, anchor: anchorAt(0, 0), hitObjects: [box(20)]});
    });

    test('a top layer without targets is passed over', () => {
      expect(picks.pick(director, at(0, 0), view)?.target.id).toBe('door');
    });

    test('a top layer with targets and without a mask ends the walk', () => {
      picks.register({id: 'resume', stage: menu, anchor: anchorAt(300, 200), hitObjects: [box(20, 300, 200)]});
      expect(picks.pick(director, at(0, 0), view)).toBeUndefined();
      expect(picks.pick(director, at(300, 200), view)?.target.id).toBe('resume');
    });

    test('a top layer whose targets are disabled is passed over', () => {
      picks.register({id: 'resume', stage: menu, anchor: anchorAt(300, 200), enabled: () => false});
      expect(picks.pick(director, at(0, 0), view)?.target.id).toBe('door');
    });

    test('a frozen layer is passed over', () => {
      picks.register({id: 'resume', stage: menu, anchor: anchorAt(300, 200)});
      director.freeze(menu);
      expect(picks.pick(director, at(0, 0), view)?.target.id).toBe('door');
    });

    test('a layer a running transition brings is passed over', () => {
      const dialog = layer('dialog');
      picks.register({id: 'ok', stage: dialog, anchor: anchorAt(300, 200)});
      director.show(dialog, {duration: 1});
      picks.register({id: 'resume', stage: menu, anchor: anchorAt(-300, 200)});
      expect(picks.pick(director, at(-300, 200), view)?.target.id).toBe('resume');
    });

    test('a masked layer without a hit lets the walk go on', () => {
      picks.register({id: 'resume', stage: menu, anchor: anchorAt(300, 200)});
      director.setMask(menu, new StageMask(plainStage('shape')));
      expect(picks.pick(director, at(0, 0), view)?.target.id).toBe('door');
    });

    test('pickAsync() walks the same way', async () => {
      picks.register({id: 'resume', stage: menu, anchor: anchorAt(300, 200)});
      expect(await picks.pickAsync(director, at(0, 0), view)).toBeUndefined();
      director.freeze(menu);
      expect((await picks.pickAsync(director, at(0, 0), view))?.target.id).toBe('door');
    });
  });

  describe('project()', () => {
    test('answers the visible enabled targets in focus order, in CSS px', () => {
      picks.register({id: 'b', stage, anchor: anchorAt(100, 50), order: 2});
      picks.register({id: 'a', stage, anchor: anchorAt(-100, -50), order: 1});
      picks.register({id: 'off', stage, anchor: anchorAt(0, 0), enabled: () => false});
      picks.register({id: 'hidden', stage, anchor: anchorAt(200, 0)});
      picks.register({id: 'outside', stage, anchor: anchorAt(1000, 0)});
      picks.registerOccluders(stage, [wall(150, 250)]);
      const projected = picks.project(stage, view);
      expect(projected.map((p) => [p.target.id, Math.round(p.x * 1e6) / 1e6, Math.round(p.y * 1e6) / 1e6])).toEqual([
        ['a', 300, 350],
        ['b', 500, 250],
      ]);
    });

    test('answers the same array while nothing changed', () => {
      picks.register({id: 'a', stage, anchor: anchorAt(0, 0)});
      const first = picks.project(stage, view);
      const entry = first[0];
      const second = picks.project(stage, view);
      expect(second).toBe(first);
      expect(second[0]).toBe(entry);
    });

    test('follows the camera, the view, the enabled set and the anchors', () => {
      let enabled = true;
      const anchor = anchorAt(0, 0);
      picks.register({id: 'a', stage, anchor, enabled: () => enabled});
      expect(picks.project(stage, view)[0]?.x).toBe(400);

      stage.camera!.position.x = 100;
      expect(picks.project(stage, view)[0]?.x).toBe(300);

      expect(picks.project(stage, {width: 400, height: 300})[0]?.x).toBe(150);

      anchor.position.x = 100;
      expect(picks.project(stage, view)[0]?.x).toBe(400);

      enabled = false;
      expect(picks.project(stage, view)).toHaveLength(0);
    });

    test('sees occluders that moved only after invalidate()', () => {
      picks.register({id: 'a', stage, anchor: anchorAt(0, 0)});
      const w = wall(-50, 50, -10);
      picks.registerOccluders(stage, [w]);
      expect(picks.project(stage, view)).toHaveLength(1);
      w.position.z = 10;
      expect(picks.project(stage, view)).toHaveLength(1);
      picks.invalidate();
      expect(picks.project(stage, view)).toHaveLength(0);
    });

    test('brings the world matrices of the occluders up to date once per call, whatever the number of targets', () => {
      picks.register({id: 'a', stage, anchor: anchorAt(-100, 0)});
      picks.register({id: 'b', stage, anchor: anchorAt(0, 0)});
      picks.register({id: 'c', stage, anchor: anchorAt(100, 0)});
      const group = occluderGroup();
      picks.registerOccluders(stage, [group]);
      const spy = vi.spyOn(group, 'updateWorldMatrix');
      // a camera that moved, so that the call computes
      stage.camera!.position.x = 1;
      stage.camera!.updateMatrixWorld();
      expect(picks.project(stage, view)).toHaveLength(3);
      expect(spy).toHaveBeenCalledTimes(1);
    });

    test('a view without an area projects nothing', () => {
      picks.register({id: 'a', stage, anchor: anchorAt(0, 0)});
      expect(picks.project(stage, {width: 0, height: 0})).toHaveLength(0);
      expect(picks.pick(stage, {x: 0, y: 0}, {width: 0, height: 0})).toBeUndefined();
    });
  });

  describe('screenBounds(), stagePoint(), focusOrder()', () => {
    test('screenBounds() answers the box of the hit objects on the screen', () => {
      picks.register({id: 'box', stage, anchor: anchorAt(0, 0), hitObjects: [box(10, 100, 0)]});
      expect(picks.screenBounds('box', view)).toEqual({left: 495, top: 295, width: 10, height: 10});
    });

    test('screenBounds() answers the square of the tolerance around an anchor without hit objects', () => {
      picks.register({id: 'key', stage, anchor: anchorAt(0, 0)});
      const out = {left: 0, top: 0, width: 0, height: 0};
      expect(picks.screenBounds('key', view, out)).toBe(out);
      expect(out).toEqual({left: 378, top: 278, width: 44, height: 44});
      expect(picks.screenBounds('nobody', view)).toBeUndefined();
    });

    test('stagePoint() answers the pointer on the plane of the anchor, under a tilted camera', () => {
      const camera = new PerspectiveCamera(60, 800 / 600, 0.1, 1000);
      camera.position.set(30, 40, 50);
      camera.lookAt(0, 0, 0);
      const tilted = stageWith(camera);
      const anchor = anchorAt(5, -3, -8);
      picks.register({id: 'dial', stage: tilted, anchor});
      const point = picks.stagePoint('dial', {x: 520, y: 180}, view)!;
      camera.updateMatrixWorld();
      const forward = camera.getWorldDirection(new Vector3());
      expect(point.clone().sub(anchor.position).dot(forward)).toBeCloseTo(0, 6);
      const back = point.clone().project(camera);
      expect((back.x + 1) * 400).toBeCloseTo(520, 6);
      expect((1 - back.y) * 300).toBeCloseTo(180, 6);
      const out = new Vector3();
      expect(picks.stagePoint('dial', {x: 520, y: 180}, view, out)).toBe(out);
    });

    test('focusOrder() answers the enabled targets by order, ties by registration; targets() all of them', () => {
      picks.register({id: 'c', stage, anchor: anchorAt(0, 0), order: 1});
      picks.register({id: 'a', stage, anchor: anchorAt(0, 0), order: 0});
      picks.register({id: 'off', stage, anchor: anchorAt(0, 0), order: 0, enabled: () => false});
      picks.register({id: 'd', stage, anchor: anchorAt(0, 0), order: 1});
      expect(picks.focusOrder(stage).map((t) => t.id)).toEqual(['a', 'c', 'd']);
      expect(picks.targets(stage).map((t) => t.id)).toEqual(['a', 'off', 'c', 'd']);
      expect(picks.focusOrder(stageWith())).toEqual([]);
    });
  });

  describe('targets', () => {
    test('fills the defaults', () => {
      const anchor = anchorAt(0, 0);
      picks.register({id: 'a', stage, anchor});
      const target = picks.get('a')!;
      expect(target).toMatchObject({
        id: 'a',
        label: 'a',
        order: 0,
        stage,
        anchor,
        hitObjects: [],
        sprites: undefined,
        sprite: undefined,
      });
      expect(target.enabled()).toBe(true);
      expect(target.draggable()).toBe(false);
    });

    test('the function register() gives back unregisters, once', () => {
      const off = picks.register({id: 'a', stage, anchor: anchorAt(0, 0)});
      off();
      expect(picks.get('a')).toBeUndefined();
      picks.register({id: 'a', stage, anchor: anchorAt(0, 0)});
      off();
      expect(picks.get('a')).toBeDefined();
      expect(picks.unregister('a')).toBe(true);
      expect(picks.unregister('a')).toBe(false);
    });

    test('announces every change of targets and occluders', () => {
      const changed = vi.fn();
      on(picks, OnPickTargetsChanged, changed);
      const off = picks.register({id: 'a', stage, anchor: anchorAt(0, 0)});
      const offOccluders = picks.registerOccluders(stage, [wall(0, 1)]);
      offOccluders();
      off();
      expect(changed).toHaveBeenCalledTimes(4);
      expect(changed).toHaveBeenCalledWith(picks);
    });

    test('a sprite target needs a registry with a picker', () => {
      const sprites = new FeatureSprites(TexturedSpriteKind, {capacity: 1, textures: {colorMap: new Texture()}});
      expect(() => picks.register({id: 's', stage, anchor: anchorAt(0, 0), sprites})).toThrow(
        'PickRegistry#register(): a target with sprites needs a registry built with a picker',
      );
      const withPicker = new PickRegistry({picker: Object.create(SpritePicker.prototype) as SpritePicker});
      withPicker.register({id: 's', stage, anchor: anchorAt(0, 0), sprites});
      expect(withPicker.get('s')?.sprites).toBe(sprites);
    });

    test('a registration a listener throws at is taken back: the target is gone, its id is free, and the listeners hear it go', () => {
      const registered: boolean[] = [];
      let calls = 0;
      on(picks, OnPickTargetsChanged, () => {
        registered.push(picks.get('a') !== undefined);
        if (calls++ === 0) throw new Error('boom');
      });
      expect(() => picks.register({id: 'a', stage, anchor: anchorAt(0, 0)})).toThrow('boom');
      expect(picks.get('a')).toBeUndefined();
      expect(picks.targets(stage)).toEqual([]);
      expect(registered).toEqual([true, false]);
      picks.register({id: 'a', stage, anchor: anchorAt(0, 0)});
      expect(picks.get('a')).toBeDefined();
    });

    test('occluders a listener throws at are taken back and hide nothing', () => {
      picks.register({id: 'door', stage, anchor: anchorAt(0, 0), hitObjects: [box(20)]});
      let calls = 0;
      on(picks, OnPickTargetsChanged, () => {
        if (calls++ === 0) throw new Error('boom');
      });
      expect(() => picks.registerOccluders(stage, [wall(-50, 50)])).toThrow('boom');
      expect(picks.pick(stage, at(0, 0), view)?.target.id).toBe('door');
    });

    test('a listener that throws at every change: the error of the registration first, the one of the way back after it', () => {
      const errors: Error[] = [];
      on(picks, OnPickTargetsChanged, () => {
        const error = new Error(`change ${errors.length + 1}`);
        errors.push(error);
        throw error;
      });
      const error = thrownBy(() => picks.register({id: 'a', stage, anchor: anchorAt(0, 0)}));
      expect(error).toBeInstanceOf(AggregateError);
      expect(errors).toHaveLength(2);
      expect((error as AggregateError).errors).toEqual(errors);
      expect(picks.get('a')).toBeUndefined();
    });

    test('a listener that disposes the registry and throws: its error reaches the caller as it is', () => {
      const boom = new Error('boom');
      on(picks, OnPickTargetsChanged, () => {
        picks.dispose();
        throw boom;
      });
      expect(thrownBy(() => picks.register({id: 'a', stage, anchor: anchorAt(0, 0)}))).toBe(boom);
      expect(picks.isDisposed).toBe(true);
    });

    test('takes an anchor, hit objects and occluders of another copy of three, known by isObject3D', () => {
      // an object of a second copy of three, known by its flag alone: registered here, never picked with
      const foreign = {isObject3D: true} as never;
      expect(() => picks.register({id: 'a', stage, anchor: foreign, hitObjects: [foreign]})).not.toThrow();
      expect(() => picks.registerOccluders(stage, [foreign])).not.toThrow();
      expect(picks.get('a')?.anchor).toBe(foreign);
    });
  });

  describe('letting go', () => {
    // a WeakRef keeps its target alive until the job it was made in has ended
    const collect = async () => {
      const gc = (globalThis as {gc?: () => void}).gc;
      expect(gc, 'the workers run with --expose-gc').toBeTypeOf('function');
      await new Promise((resolve) => setTimeout(resolve, 0));
      gc!();
    };

    test('a stage whose last target goes is let go of', async () => {
      // built and let go in a scope of its own, so that nothing in this test holds it
      const ref = ((): WeakRef<PickStage> => {
        const own = stageWith();
        picks.register({id: 'a', stage: own, anchor: anchorAt(0, 0)});
        expect(picks.project(own, view)).toHaveLength(1);
        picks.unregister('a');
        return new WeakRef(own);
      })();
      await collect();
      expect(ref.deref(), 'the stage').toBeUndefined();
    });

    test('the camera of a stage is let go of once the stage is, also after pick(), project() and stagePoint() aimed through it', async () => {
      const ref = ((): WeakRef<OrthographicCamera> => {
        const camera = orthoCamera();
        const own = stageWith(camera);
        picks.register({id: 'a', stage: own, anchor: anchorAt(0, 0), hitObjects: [box(10)]});
        expect(picks.pick(own, at(2, 3), view)?.via).toBe('ray');
        expect(picks.project(own, view)).toHaveLength(1);
        expect(picks.stagePoint('a', at(5, 5), view)).toBeDefined();
        picks.unregister('a');
        return new WeakRef(camera);
      })();
      await collect();
      expect(ref.deref(), 'the camera').toBeUndefined();
    });

    test('a camera a stage gave up is let go of after the call that aimed through it, while the stage stays registered', async () => {
      const own = stageWith();
      picks.register({id: 'a', stage: own, anchor: anchorAt(0, 0), hitObjects: [box(10)]});
      const ref = ((): WeakRef<OrthographicCamera> => {
        const camera = orthoCamera();
        own.camera = camera;
        expect(picks.pick(own, at(2, 3), view)?.via).toBe('ray');
        own.camera = orthoCamera();
        return new WeakRef(camera);
      })();
      await collect();
      expect(ref.deref(), 'the camera the stage gave up').toBeUndefined();
      expect(picks.targets(own)).toHaveLength(1);
    });

    test('a camera a stage gave up is let go of after project() computed through it, while the stage stays registered', async () => {
      const own = stageWith();
      picks.register({id: 'a', stage: own, anchor: anchorAt(0, 0)});
      const ref = ((): WeakRef<OrthographicCamera> => {
        const camera = orthoCamera();
        own.camera = camera;
        expect(picks.project(own, view)).toHaveLength(1);
        own.camera = orthoCamera();
        return new WeakRef(camera);
      })();
      await collect();
      expect(ref.deref(), 'the camera the stage gave up').toBeUndefined();
      // the key of the cache names no camera any more: the call computes under the one the stage has now
      expect(picks.project(own, view)).toHaveLength(1);
    });

    test('a camera a stage gave up is let go of after stagePoint() threw past its aim, while the stage stays registered', async () => {
      const own = stageWith();
      const anchor = anchorAt(0, 0);
      picks.register({id: 'a', stage: own, anchor});
      const boom = new Error('boom');
      const ref = ((): WeakRef<OrthographicCamera> => {
        const camera = orthoCamera();
        own.camera = camera;
        // the anchor throws after stagePoint() aimed through the camera
        vi.spyOn(anchor, 'updateWorldMatrix').mockImplementationOnce(() => {
          throw boom;
        });
        expect(thrownBy(() => picks.stagePoint('a', at(5, 5), view))).toBe(boom);
        own.camera = orthoCamera();
        return new WeakRef(camera);
      })();
      await collect();
      expect(ref.deref(), 'the camera the stage gave up').toBeUndefined();
      expect(picks.targets(own)).toHaveLength(1);
    });

    test('a stage whose occluders are taken out, and that has no target, is let go of', async () => {
      const ref = ((): WeakRef<PickStage> => {
        const own = stageWith();
        picks.registerOccluders(own, [wall(0, 1)])();
        return new WeakRef(own);
      })();
      await collect();
      expect(ref.deref(), 'the stage').toBeUndefined();
    });

    test('a target project() placed is let go of once it is unregistered and project() has computed anew', async () => {
      picks.register({id: 'a', stage, anchor: anchorAt(-100, 0)});
      const ref = ((): WeakRef<Object3D> => {
        const anchor = anchorAt(100, 0);
        picks.register({id: 'b', stage, anchor});
        expect(picks.project(stage, view)).toHaveLength(2);
        picks.unregister('b');
        return new WeakRef(anchor);
      })();
      expect(picks.project(stage, view)).toHaveLength(1);
      await collect();
      expect(ref.deref(), 'the anchor of the target').toBeUndefined();
    });
  });

  describe('refusals', () => {
    test('of the options of the registry', () => {
      expect(() => new PickRegistry({tolerancePx: 0})).toThrow(
        'new PickRegistry(): tolerancePx must be a finite number above 0, got 0',
      );
      expect(() => new PickRegistry({picker: {} as SpritePicker})).toThrow('new PickRegistry(): picker must be a SpritePicker');
    });

    test('of a target', () => {
      const anchor = anchorAt(0, 0);
      const refused = (options: unknown) => () => picks.register(options as never);
      expect(refused(null)).toThrow('PickRegistry#register(): the options must be an object');
      expect(refused({id: '', stage, anchor})).toThrow('PickRegistry#register(): id must be a non-empty string, got ""');
      expect(refused({id: 'a', stage: null, anchor})).toThrow('PickRegistry#register(): stage must be an object, got null');
      expect(refused({id: 'a', stage, anchor: {}})).toThrow('PickRegistry#register(): anchor must be an Object3D');
      expect(refused({id: 'a', stage, anchor, hitObjects: [{}]})).toThrow(
        'PickRegistry#register(): hitObjects must be an array of Object3D',
      );
      expect(refused({id: 'a', stage, anchor, sprites: {}})).toThrow('PickRegistry#register(): sprites must be a FeatureSprites');
      expect(refused({id: 'a', stage, anchor, sprite: {}})).toThrow('PickRegistry#register(): sprite needs sprites');
      expect(refused({id: 'a', stage, anchor, label: 3})).toThrow('PickRegistry#register(): label must be a string, got 3');
      expect(refused({id: 'a', stage, anchor, order: Number.NaN})).toThrow(
        'PickRegistry#register(): order must be a finite number, got NaN',
      );
      expect(refused({id: 'a', stage, anchor, enabled: true})).toThrow('PickRegistry#register(): enabled must be a function');
      expect(refused({id: 'a', stage, anchor, draggable: 1})).toThrow('PickRegistry#register(): draggable must be a function');
      picks.register({id: 'a', stage, anchor});
      expect(refused({id: 'a', stage, anchor})).toThrow('PickRegistry#register(): a target "a" is registered already');
      expect(picks.targets(stage)).toHaveLength(1);
    });

    test('of occluders, points and views', async () => {
      expect(() => picks.registerOccluders(null as never, [])).toThrow(
        'PickRegistry#registerOccluders(): stage must be an object, got null',
      );
      expect(() => picks.registerOccluders(stage, [{}] as never)).toThrow(
        'PickRegistry#registerOccluders(): objects must be an array of Object3D',
      );
      expect(() => picks.pick(stage, {x: Number.NaN, y: 0}, view)).toThrow(
        'PickRegistry#pick(): point.x must be a finite number, got NaN',
      );
      expect(() => picks.project(stage, {width: -1, height: 1})).toThrow(
        'PickRegistry#project(): view.width must be a finite number of 0 or more, got -1',
      );
      await expect(picks.pickAsync(stage, {x: 0, y: Number.POSITIVE_INFINITY}, view)).rejects.toThrow(
        'PickRegistry#pickAsync(): point.y must be a finite number, got Infinity',
      );
    });
  });

  describe('found in review', () => {
    test('an anchor that is the visible mesh itself is picked by the ray, the tolerance and project()', () => {
      const scenery = new Group();
      const drawer = box(30, 100, 0);
      scenery.add(drawer, wall(-300, 50));
      picks.registerOccluders(stage, [scenery]);
      picks.register({id: 'drawer', stage, anchor: drawer});
      expect(picks.pick(stage, at(110, 10), view)?.via).toBe('ray');
      expect(picks.pick(stage, at(100, 20), view)?.via).toBe('tolerance');
      expect(picks.project(stage, view).map((p) => p.target.id)).toEqual(['drawer']);
    });

    test('pickAsync() takes the ray after the GPU has answered', async () => {
      const picker = Object.create(SpritePicker.prototype) as SpritePicker;
      const withPicker = new PickRegistry({picker});
      const sprites = new FeatureSprites(TexturedSpriteKind, {capacity: 1, textures: {colorMap: new Texture()}});
      withPicker.register({id: 'coin', stage, anchor: anchorAt(300, 200), sprites});
      withPicker.register({id: 'box', stage, anchor: anchorAt(0, 0), hitObjects: [box(10)]});
      Object.defineProperty(picker, 'pick', {
        value: async () => {
          withPicker.unregister('box');
          return undefined;
        },
      });
      expect(await withPicker.pickAsync(stage, at(0, 0), view)).toBeUndefined();
    });

    test('pickAsync() answers undefined where the stage was let go of while the GPU answered', async () => {
      const picker = Object.create(SpritePicker.prototype) as SpritePicker;
      const withPicker = new PickRegistry({picker});
      const sprites = new FeatureSprites(TexturedSpriteKind, {capacity: 1, textures: {colorMap: new Texture()}});
      const sprite = sprites.createSprite()!;
      withPicker.register({id: 'coin', stage, anchor: anchorAt(300, 200), sprites});
      Object.defineProperty(picker, 'pick', {
        value: async () => {
          // the last target of the stage goes: the registry lets go of the stage
          withPicker.unregister('coin');
          return {sprites, sprite, index: 0};
        },
      });
      expect(await withPicker.pickAsync(stage, at(0, 0), view)).toBeUndefined();
    });

    test('screenBounds() answers where project() places a target under an orthographic camera whose near is below 0', () => {
      const camera = new OrthographicCamera(-400, 400, 300, -300, -100, 100);
      const flat = stageWith(camera);
      picks.register({id: 'key', stage: flat, anchor: anchorAt(0, 0, 0)});
      picks.register({id: 'box', stage: flat, anchor: anchorAt(0, 0, 0), hitObjects: [box(10)]});
      expect(picks.project(flat, view)).toHaveLength(2);
      expect(picks.screenBounds('key', view)).toEqual({left: 378, top: 278, width: 44, height: 44});
      expect(picks.screenBounds('box', view)).toEqual({left: 395, top: 295, width: 10, height: 10});
    });

    test('stagePoint() follows a drag beyond the edge of the view', () => {
      picks.register({id: 'dial', stage, anchor: anchorAt(0, 0)});
      expect(picks.stagePoint('dial', {x: -50, y: 300}, view)?.x).toBeCloseTo(-450);
    });

    test('a throwing enabled() leaves no cache that holds', () => {
      let fail = false;
      picks.register({
        id: 'a',
        stage,
        anchor: anchorAt(0, 0),
        enabled: () =>
          fail
            ? (() => {
                throw new Error('enabled');
              })()
            : true,
      });
      expect(picks.project(stage, view)[0]?.x).toBe(400);
      stage.camera!.position.x = 100;
      fail = true;
      expect(() => picks.project(stage, view)).toThrow('enabled');
      fail = false;
      expect(picks.project(stage, view)[0]?.x).toBe(300);
    });

    test('under a perspective camera nothing between the camera and its near plane occludes', () => {
      const camera = new PerspectiveCamera(60, 800 / 600, 5, 1000);
      camera.position.set(0, 0, 50);
      const persp = stageWith(camera);
      picks.register({id: 'key', stage: persp, anchor: anchorAt(0, 0)});
      picks.registerOccluders(persp, [wall(-100, 100, 47)]);
      expect(picks.pick(persp, {x: 400, y: 300}, view)?.target.id).toBe('key');
    });
  });

  describe('dispose()', () => {
    test('forgets everything and answers nothing afterwards', async () => {
      const off = picks.register({id: 'a', stage, anchor: anchorAt(0, 0), hitObjects: [box(10)]});
      picks.dispose();
      expect(picks.isDisposed).toBe(true);
      expect(picks.get('a')).toBeUndefined();
      expect(picks.pick(stage, at(0, 0), view)).toBeUndefined();
      expect(await picks.pickAsync(stage, at(0, 0), view)).toBeUndefined();
      expect(picks.project(stage, view)).toEqual([]);
      expect(picks.focusOrder(stage)).toEqual([]);
      expect(picks.stagePoint('a', at(0, 0), view)).toBeUndefined();
      expect(picks.screenBounds('a', view)).toBeUndefined();
      off();
      expect(() => picks.register({id: 'b', stage, anchor: anchorAt(0, 0)})).toThrow(
        'PickRegistry#register(): the registry has been disposed',
      );
      expect(() => picks.registerOccluders(stage, [])).toThrow(
        'PickRegistry#registerOccluders(): the registry has been disposed',
      );
    });
  });
});
