import {readFileSync} from 'node:fs';
import {describe, expect, expectTypeOf, test} from 'vitest';

import {
  type AsepriteFrameData,
  AsepriteJson,
  type AsepriteJsonData,
  type AsepriteJsonFrameData,
  asepriteMetaOf,
  isAsepriteFrameData,
} from './AsepriteJson.js';
import {asepriteAtlasAdapter, texturePackerAtlasAdapter} from './atlasAdapters.js';
import {TextureAtlas} from './TextureAtlas.js';
import {TextureCoords} from './TextureCoords.js';
import {TexturePackerJson} from './TexturePackerJson.js';

const fixture = (name: string): AsepriteJsonData =>
  JSON.parse(readFileSync(new URL(`./fixtures/aseprite/${name}`, import.meta.url), 'utf8')) as AsepriteJsonData;

const frameName = (index: number) => `fighter ${index}.aseprite`;

// a sheet of `count` frames of 4 × 4 in a row, every frame `ms` long unless `durations` says otherwise
const sheet = (
  count: number,
  meta: Partial<AsepriteJsonData['meta']> = {},
  durations: number[] = Array.from({length: count}, () => 100),
): AsepriteJsonData => ({
  frames: Object.fromEntries(
    Array.from({length: count}, (_, i) => [
      `f${i}`,
      {
        frame: {x: i * 4, y: 0, w: 4, h: 4},
        rotated: false,
        trimmed: false,
        spriteSourceSize: {x: 0, y: 0, w: 4, h: 4},
        sourceSize: {w: 4, h: 4},
        duration: durations[i]!,
      },
    ]),
  ),
  meta: {app: 'https://www.aseprite.org/', version: '1.3.10-x64', image: 's.png', size: {w: count * 4, h: 4}, ...meta},
});

// the frame names an animation runs through, read back out of its bake
const framesOf = (data: AsepriteJsonData, tag: string, options?: Parameters<typeof AsepriteJson.parse>[1]): string[] => {
  const [atlas, , animations] = AsepriteJson.parse(data, options);
  const info = animations.animation(tag);
  const buffer = animations.bakeDataTexture().image.data as Float32Array;
  const header = buffer.subarray(info.id * 4, info.id * 4 + 4);
  const names = atlas.frameNames() as string[];
  return Array.from({length: info.frameCount}, (_, i) => {
    const texel = (header[2]! + i * header[3]!) * 4;
    const [s, t] = [buffer[texel]!, buffer[texel + 1]!];
    return names.find((name) => {
      const coords = atlas.frame(name)!.coords.getTexCoords();
      return Math.fround(coords[0]!) === s && Math.fround(coords[1]!) === t;
    })!;
  });
};

describe('AsepriteJson', () => {
  describe('the fixtures', () => {
    test.each(['fighter-hash.json', 'fighter-array.json'])('%s: every frame by its name, in the order of the sheet', (name) => {
      const [atlas, meta] = AsepriteJson.parse(fixture(name));

      expect(atlas.size).toBe(16);
      expect(atlas.frameNames()).toEqual(Array.from({length: 16}, (_, i) => frameName(i)));
      expect(atlas.frame(frameName(5))!.coords.x).toBe(16);
      expect(atlas.frame(frameName(5))!.coords.y).toBe(16);
      expect(meta.app).toBe('https://www.aseprite.org/');
    });

    test('the frames of the trimmed array carry their margins in their data, untouched', () => {
      const [atlas] = AsepriteJson.parse(fixture('fighter-array.json'));

      const data = atlas.frame(frameName(0))!.data!;
      expect([data.trimmed, data.spriteSourceSize, data.sourceSize]).toEqual([true, {x: 2, y: 2, w: 12, h: 14}, {w: 16, h: 16}]);
    });

    test('one animation per tag, in the order of the tags', () => {
      const [, , animations] = AsepriteJson.parse(fixture('fighter-hash.json'));

      expect(['idle', 'walk', 'kick', 'block', 'spin'].map((tag) => animations.animId(tag))).toEqual([0, 1, 2, 3, 4]);
    });

    test('the tags of the fixture: playback, frames and durations', () => {
      const [, , animations] = AsepriteJson.parse(fixture('fighter-hash.json'));
      const summary = (tag: string) => {
        const {playback, frameCount, duration, durations} = animations.animation(tag);
        return {
          playback,
          frameCount,
          duration: Math.round(duration * 1000),
          durations: durations?.map((d) => Math.round(d * 1000)),
        };
      };

      expect(summary('idle')).toEqual({playback: 'pingpong', frameCount: 4, duration: 400, durations: undefined});
      expect(summary('walk')).toEqual({playback: 'loop', frameCount: 4, duration: 400, durations: undefined});
      expect(summary('kick')).toEqual({playback: 'once', frameCount: 3, duration: 400, durations: [80, 80, 240]});
      expect(summary('block')).toEqual({playback: 'loop', frameCount: 2, duration: 240, durations: undefined});
      expect(summary('spin')).toEqual({playback: 'pingpong', frameCount: 3, duration: 240, durations: [120, 60, 60]});
    });

    test('a reversed tag runs its frames backwards', () => {
      expect(framesOf(fixture('fighter-hash.json'), 'block')).toEqual([frameName(12), frameName(11)]);
      expect(framesOf(fixture('fighter-hash.json'), 'spin')).toEqual([frameName(15), frameName(14), frameName(13)]);
    });

    test('the frames of the trimmed array bring their margins into the animsMap', () => {
      const [, , animations] = AsepriteJson.parse(fixture('fighter-array.json'));

      const buffer = animations.bakeDataTexture().image.data as Float32Array;

      expect(buffer[3], 'three texels per frame').toBe(3);
      expect(Array.from(buffer.subarray(5 * 4 + 8, 5 * 4 + 12)).map((v) => Math.round(v * 16))).toEqual([2, 2, 2, 0]);
    });

    test('every frame carries its index and the slices in force at it', () => {
      const [atlas] = AsepriteJson.parse(fixture('fighter-hash.json'));

      expect(atlas.frame(frameName(3))!.data!.index).toBe(3);
      expect(atlas.frame(frameName(7))!.data!.slices).toEqual({
        hitbox: {bounds: {x: 4, y: 2, w: 8, h: 14}, pivot: {x: 4, y: 14}},
        panel: {bounds: {x: 0, y: 0, w: 16, h: 16}, center: {x: 4, y: 4, w: 8, h: 8}},
      });
      expect(atlas.frame(frameName(8))!.data!.slices['hitbox']).toEqual({
        bounds: {x: 2, y: 2, w: 13, h: 14},
        pivot: {x: 6, y: 14},
      });
      expect(atlas.frame(frameName(15))!.data!.slices['hitbox']!.pivot).toEqual({x: 6, y: 14});
    });

    test('the slices of a frame are frozen copies of their key, one object for every frame the key is in force at', () => {
      // a spec module runs in strict mode: a write to a frozen object throws
      const data = fixture('fighter-hash.json');
      const before = JSON.stringify(data);
      const [hitboxKey, laterHitboxKey] = data.meta.slices![0]!.keys;
      const [panelKey] = data.meta.slices![1]!.keys;

      const [atlas] = AsepriteJson.parse(data);

      const hitbox = atlas.frame(frameName(3))!.data!.slices['hitbox']!;
      const panel = atlas.frame(frameName(3))!.data!.slices['panel']!;
      expect(hitbox.bounds).not.toBe(hitboxKey!.bounds);
      expect(hitbox.pivot).not.toBe(hitboxKey!.pivot);
      expect(panel.bounds).not.toBe(panelKey!.bounds);
      expect(panel.center).not.toBe(panelKey!.center);
      expect([hitbox, hitbox.bounds, hitbox.pivot, panel, panel.bounds, panel.center].every(Object.isFrozen)).toBe(true);

      expect(atlas.frame(frameName(0))!.data!.slices['hitbox']).toBe(hitbox);
      expect(atlas.frame(frameName(7))!.data!.slices['hitbox']).toBe(hitbox);
      expect(atlas.frame(frameName(15))!.data!.slices['panel']).toBe(panel);
      expect(atlas.frame(frameName(8))!.data!.slices['hitbox']).not.toBe(hitbox);
      expect(atlas.frame(frameName(8))!.data!.slices['hitbox']!.bounds).not.toBe(laterHitboxKey!.bounds);

      expect(() => {
        (hitbox.bounds as {x: number}).x = 99;
      }).toThrow(TypeError);
      expect(hitbox.bounds.x).toBe(4);
      expect(JSON.stringify(data)).toBe(before);
    });

    test('keeps a frame named __proto__, in the layout "Hash" and in the layout "Array"', () => {
      // JSON.parse() makes __proto__ an own key of the frames, as a sheet read from a file has it
      const hash = JSON.parse(JSON.stringify(sheet(2)).replace('"f1"', '"__proto__"')) as AsepriteJsonData;
      const array = {
        ...hash,
        frames: Object.entries(hash.frames as Record<string, object>).map(([filename, entry]) => ({...entry, filename})),
      } as unknown as AsepriteJsonData;

      for (const data of [hash, array]) {
        const [atlas] = AsepriteJson.parse(data);
        expect(atlas.frameNames()).toEqual(['f0', '__proto__']);
        expect(atlas.frameId('__proto__')).toBeDefined();
        expect(atlas.frame('__proto__')!.data!.index).toBe(1);
        expect(atlas.frame('__proto__')!.coords.x).toBe(4);
      }
    });

    test('keeps a slice named __proto__ in the slices of a frame', () => {
      const data = sheet(1, {
        slices: [{name: '__proto__', color: '#0000ffff', keys: [{frame: 0, bounds: {x: 0, y: 0, w: 2, h: 2}}]}],
      } as never);

      const [atlas] = AsepriteJson.parse(data);

      const {slices} = atlas.frame('f0')!.data!;
      expect(Object.hasOwn(slices, '__proto__')).toBe(true);
      expect(Object.getOwnPropertyDescriptor(slices, '__proto__')?.value).toEqual({bounds: {x: 0, y: 0, w: 2, h: 2}});
      expect(Object.getPrototypeOf(slices)).toBe(Object.prototype);
    });

    test('the json handed in is left as it was', () => {
      const data = fixture('fighter-hash.json');
      const before = JSON.stringify(data);

      AsepriteJson.parse(data);

      expect(JSON.stringify(data)).toBe(before);
    });
  });

  describe('frame tags', () => {
    test('a pingpong tag of uneven durations keeps them per frame', () => {
      const data = sheet(3, {frameTags: [{name: 'a', from: 0, to: 2, direction: 'pingpong'}]}, [50, 100, 150]);

      const [, , animations] = AsepriteJson.parse(data);

      expect(animations.animation('a').durations).toEqual([0.05, 0.1, 0.15]);
      expect(animations.animation('a').playback).toBe('pingpong');
    });

    test('a forward tag with a repeat of 3 is a one-shot over its frames three times', () => {
      const data = sheet(2, {frameTags: [{name: 'a', from: 0, to: 1, direction: 'forward', repeat: '3'}]});

      expect(framesOf(data, 'a')).toEqual(['f0', 'f1', 'f0', 'f1', 'f0', 'f1']);
      expect(AsepriteJson.parse(data)[2].animation('a').playback).toBe('once');
    });

    test('a reverse tag with a repeat of 2 runs backwards twice', () => {
      const data = sheet(3, {frameTags: [{name: 'a', from: 0, to: 2, direction: 'reverse', repeat: 2}]});

      expect(framesOf(data, 'a')).toEqual(['f2', 'f1', 'f0', 'f2', 'f1', 'f0']);
    });

    test('a pingpong tag with a repeat counts each direction as one pass and shows a turning frame once', () => {
      const data = sheet(4, {frameTags: [{name: 'a', from: 0, to: 3, direction: 'pingpong', repeat: '3'}]});

      expect(framesOf(data, 'a')).toEqual(['f0', 'f1', 'f2', 'f3', 'f2', 'f1', 'f0', 'f1', 'f2', 'f3']);
    });

    test('a pingpong_reverse tag with a repeat of 2 goes down and up again', () => {
      const data = sheet(3, {frameTags: [{name: 'a', from: 0, to: 2, direction: 'pingpong_reverse', repeat: '2'}]});

      expect(framesOf(data, 'a')).toEqual(['f2', 'f1', 'f0', 'f1', 'f2']);
    });

    test('a ping-pong over one frame plays that frame once whatever its repeat', () => {
      const data = sheet(2, {frameTags: [{name: 'a', from: 1, to: 1, direction: 'pingpong', repeat: '1000000000'}]});

      const {frameCount, playback} = AsepriteJson.parse(data)[2].animation('a');

      expect({frameCount, playback}).toEqual({frameCount: 1, playback: 'once'});
    });

    test('a playback of its own leaves the repeat of a tag out, however high it is', () => {
      const data = sheet(2, {frameTags: [{name: 't', from: 0, to: 1, direction: 'forward', repeat: '1000000000'}]});

      const {frameCount, playback} = AsepriteJson.parse(data, {playback: {t: 'loop'}})[2].animation('t');

      expect({frameCount, playback}).toEqual({frameCount: 2, playback: 'loop'});
    });

    test('a repeat of 0 plays forever', () => {
      const data = sheet(2, {frameTags: [{name: 'a', from: 0, to: 1, direction: 'forward', repeat: '0'}]});

      expect(AsepriteJson.parse(data)[2].animation('a').playback).toBe('loop');
    });

    test('the durations of a repeated tag repeat with its frames', () => {
      const data = sheet(2, {frameTags: [{name: 'a', from: 0, to: 1, direction: 'forward', repeat: '2'}]}, [100, 300]);

      expect(AsepriteJson.parse(data)[2].animation('a').durations).toEqual([0.1, 0.3, 0.1, 0.3]);
    });

    test('options.playback names the playback of a tag outright: the frames follow the direction, repeat is left out', () => {
      const data = sheet(3, {
        frameTags: [
          {name: 'kick', from: 0, to: 2, direction: 'reverse', repeat: '2'},
          {name: 'walk', from: 0, to: 2, direction: 'forward'},
        ],
      });

      const [, , animations] = AsepriteJson.parse(data, {playback: {kick: 'once', walk: 'pingpong'}});

      expect([animations.animation('kick').playback, animations.animation('walk').playback]).toEqual(['once', 'pingpong']);
      expect(framesOf(data, 'kick', {playback: {kick: 'once'}})).toEqual(['f2', 'f1', 'f0']);
    });

    test('a tag named constructor takes the playback of its direction when options.playback names other tags', () => {
      const data = sheet(2, {frameTags: [{name: 'constructor', from: 0, to: 1, direction: 'forward'}]});

      const [, , animations] = AsepriteJson.parse(data, {playback: {}});

      expect(animations.animation('constructor').playback).toBe('loop');
    });

    test('a sheet without tags answers an empty set of animations', () => {
      const [, , animations] = AsepriteJson.parse(sheet(2));

      expect(animations.hasAnimation('anim_0')).toBe(false);
      expect(() => animations.animation(0)).toThrow();
    });

    test('answers an atlas of AsepriteFrameData', () => {
      expectTypeOf(AsepriteJson.parse(sheet(1))[0]).toEqualTypeOf<TextureAtlas<AsepriteFrameData>>();
    });

    test('takes the parent coords and the target atlas it is handed', () => {
      const target = new TextureAtlas<never>();
      const parent = new TextureCoords(0, 0, 64, 64);

      const [atlas] = AsepriteJson.parse(sheet(1), {parentCoords: parent, target: target as never});

      expect(atlas).toBe(target);
      expect(atlas.frame('f0')!.coords.parent).toBe(parent);
    });
  });

  describe('refusals', () => {
    test.each([
      [
        {name: 'a', from: 0, to: 5, direction: 'forward'},
        'the tag "a" runs from frame 0 to frame 5, outside the 2 frames of the sheet',
      ],
      [
        {name: 'a', from: -1, to: 1, direction: 'forward'},
        'the tag "a" runs from frame -1 to frame 1, outside the 2 frames of the sheet',
      ],
      [
        {name: 'a', from: 0.5, to: 1, direction: 'forward'},
        'the tag "a" runs from frame 0.5 to frame 1, outside the 2 frames of the sheet',
      ],
      [
        {name: 'a', from: 1, to: 0, direction: 'forward'},
        'the tag "a" runs from frame 1 back to frame 0 — export the sheet again from Aseprite',
      ],
      [
        {name: 'a', from: 0, to: 1, direction: 'sideways'},
        'the tag "a" has the direction "sideways" — Aseprite\'s directions are forward, reverse, pingpong and pingpong_reverse',
      ],
      [
        {name: 'a', from: 0, to: 1, direction: 'forward', repeat: '-1'},
        'the tag "a" has a repeat of "-1" — a repeat is a whole number of 0 or more',
      ],
      [
        {name: 'a', from: 0, to: 1, direction: 'forward', repeat: 'x'},
        'the tag "a" has a repeat of "x" — a repeat is a whole number of 0 or more',
      ],
    ])('refuses the tag %j', (tag, message) => {
      expect(() => AsepriteJson.parse(sheet(2, {frameTags: [tag as never]}))).toThrow(`AsepriteJson: ${message}`);
    });

    test('refuses a tag whose direction is a BigInt, showing it with its n', () => {
      const tag = {name: 'a', from: 0, to: 1, direction: 1n};

      expect(() => AsepriteJson.parse(sheet(2, {frameTags: [tag as never]}))).toThrow(
        'AsepriteJson: the tag "a" has the direction 1n — Aseprite\'s directions are forward, reverse, pingpong and pingpong_reverse',
      );
    });

    test('refuses two tags of one name', () => {
      const tags = [
        {name: 'a', from: 0, to: 0, direction: 'forward' as const},
        {name: 'a', from: 1, to: 1, direction: 'forward' as const},
      ];

      expect(() => AsepriteJson.parse(sheet(2, {frameTags: tags}))).toThrow(
        'AsepriteJson: two tags are named "a" — rename one of them in Aseprite',
      );
    });

    test('refuses a frame of a tag without a duration above 0', () => {
      const data = sheet(2, {frameTags: [{name: 'a', from: 0, to: 1, direction: 'forward'}]}, [100, 0]);

      expect(() => AsepriteJson.parse(data)).toThrow(
        new RangeError('AsepriteJson: the duration of the frame "f1" must be a finite number above 0, got 0'),
      );
    });

    test('refuses a frame outside every tag without a duration above 0, with a RangeError naming it, before the first frame reaches options.target', () => {
      const target = new TextureAtlas<never>();
      const data = sheet(3, {frameTags: [{name: 'a', from: 0, to: 0, direction: 'forward'}]}, [100, 100, NaN]);

      expect(() => AsepriteJson.parse(data, {target: target as never})).toThrow(
        new RangeError('AsepriteJson: the duration of the frame "f2" must be a finite number above 0, got NaN'),
      );
      expect(target.size).toBe(0);
    });

    test('refuses a sheet with a frame without its area and leaves options.target as it was', () => {
      const target = new TextureAtlas<never>();
      const data = sheet(2);
      delete (data.frames as Record<string, {frame?: unknown}>)['f1']!.frame;

      expect(() => AsepriteJson.parse(data, {target: target as never})).toThrow(
        new TypeError(
          'TexturePackerJson: the frame "f1" has a frame of undefined — its area in the image is an object {x, y, w, h}',
        ),
      );
      expect(target.size).toBe(0);
    });

    test('refuses a frame that is no object, by its name or by its index', () => {
      const hash = sheet(2);
      (hash.frames as Record<string, unknown>)['f1'] = null;
      const array = {...sheet(1), frames: [7]};

      expect(() => AsepriteJson.parse(hash)).toThrow(
        new TypeError('AsepriteJson: the frame "f1" is null — a frame of the json is an object'),
      );
      expect(() => AsepriteJson.parse(array as never)).toThrow(
        new TypeError('AsepriteJson: the frame 0 of the "Array" frames is 7 — a frame of the json is an object'),
      );
    });

    test('refuses meta.frameTags that is no list, and a frame tag that is no object', () => {
      expect(() => AsepriteJson.parse(sheet(2, {frameTags: {name: 'a'} as never}))).toThrow(
        new TypeError('AsepriteJson: meta.frameTags is {name: "a"} — Aseprite writes the frame tags as a list'),
      );
      expect(() => AsepriteJson.parse(sheet(2, {frameTags: [null as never]}))).toThrow(
        new TypeError('AsepriteJson: the frame tag 0 is null — a frame tag is an object'),
      );
    });

    test('asepriteAtlasAdapter refuses a json whose frames carry no duration', () => {
      const json = {
        frames: {a: {frame: {x: 0, y: 0, w: 4, h: 4}}},
        meta: {app: 'https://www.aseprite.org/', image: 's.png', size: {w: 4, h: 4}},
      };

      expect(() => asepriteAtlasAdapter(json, new TextureCoords(0, 0, 4, 4))).toThrow(
        new RangeError('AsepriteJson: the duration of the frame "a" must be a finite number above 0, got undefined'),
      );
    });

    test('refuses a playback for a tag the sheet does not carry, naming its tags', () => {
      const data = sheet(2, {frameTags: [{name: 'idle', from: 0, to: 1, direction: 'forward'}]});

      expect(() => AsepriteJson.parse(data, {playback: {kick: 'once'}})).toThrow(
        'AsepriteJson: parse() got a playback for the tag "kick", which the sheet does not carry — its tags are: "idle"',
      );
    });

    test.each([
      ['bounce', '"bounce"'],
      [null, 'null'],
      [1, '1'],
    ])('refuses a playback of %s, naming the tag, and leaves the target atlas as it was', (value, shown) => {
      const target = new TextureAtlas<never>();
      const data = sheet(2, {frameTags: [{name: 'walk', from: 0, to: 1, direction: 'forward'}]});

      expect(() => AsepriteJson.parse(data, {target: target as never, playback: {walk: value as never}})).toThrow(
        `AsepriteJson: parse() got a playback of ${shown} for the tag "walk" — a playback is 'loop', 'once' or 'pingpong'`,
      );
      expect(target.size).toBe(0);
    });

    test('refuses a frame name twice in the layout "Array", naming the fix', () => {
      const data = sheet(2);
      const entries = Object.values(data.frames as Record<string, object>).map((entry) => ({
        ...entry,
        filename: 'fighter.aseprite',
      }));

      expect(() => AsepriteJson.parse({...data, frames: entries} as never)).toThrow(
        'AsepriteJson: the frame name "fighter.aseprite" appears twice — export with a filename format that contains {frame}',
      );
    });

    test('refuses a tag whose repeat plays more frames with their own durations than an animation holds', () => {
      // 8192 frames: as many as a data texture holds, one more than per-frame durations take
      const data = sheet(2, {frameTags: [{name: 'a', from: 0, to: 1, direction: 'forward', repeat: '4096'}]}, [50, 100]);

      expect(() => AsepriteJson.parse(data)).toThrow(
        'AsepriteJson: the tag "a" plays 8192 frames with their own durations — an animation with per-frame durations holds at most 8191 frames; lower its repeat',
      );
    });

    test.each([
      ['without a repeat', {}, undefined],
      ['with a repeat of 1', {repeat: '1'}, undefined],
      ['with a repeat of 2', {repeat: '2'}, undefined],
      ['with a playback of its own', {}, {playback: {a: 'loop' as const}}],
    ])(
      'refuses a tag that spans more frames than a data texture holds, whatever its repeat, and advises to split it (%s)',
      (_, repeat, options) => {
        const target = new TextureAtlas<never>();
        const data = sheet(8193, {frameTags: [{name: 'a', from: 0, to: 8192, direction: 'forward', ...repeat}]});

        expect(() => AsepriteJson.parse(data, {...options, target: target as never})).toThrow(
          new RangeError(
            'AsepriteJson: the tag "a" spans 8193 frames — an animation holds at most 8192 frames, more fit into no data texture; split it into shorter tags',
          ),
        );
        expect(target.size).toBe(0);
      },
    );

    test('refuses a tag that spans more frames with their own durations than an animation holds, and advises one duration or a split', () => {
      const data = sheet(
        8192,
        {frameTags: [{name: 'a', from: 0, to: 8191, direction: 'forward'}]},
        Array.from({length: 8192}, (_, i) => (i % 2 ? 100 : 50)),
      );

      expect(() => AsepriteJson.parse(data)).toThrow(
        new RangeError(
          'AsepriteJson: the tag "a" spans 8192 frames with their own durations — an animation with per-frame durations holds at most 8191 frames; give its frames one duration or split it into shorter tags',
        ),
      );
    });

    test('takes a repeat that plays 8191 frames with their own durations', () => {
      // a ping-pong over three frames: 3 + 4094 · 2 = 8191
      const data = sheet(3, {frameTags: [{name: 'a', from: 0, to: 2, direction: 'pingpong', repeat: '4095'}]}, [50, 100, 50]);

      expect(AsepriteJson.parse(data)[2].animation('a').frameCount).toBe(8191);
    });

    test('refuses a repeat over 8192 frames with their own durations for the data texture first', () => {
      const data = sheet(2, {frameTags: [{name: 'a', from: 0, to: 1, direction: 'forward', repeat: '4097'}]}, [50, 100]);

      expect(() => AsepriteJson.parse(data)).toThrow(
        new RangeError(
          'AsepriteJson: the tag "a" plays 8194 frames with a repeat of "4097" — an animation holds at most 8192 frames, more fit into no data texture; lower its repeat',
        ),
      );
    });

    test('a tag refused for its repeat leaves the target atlas as it was', () => {
      const target = new TextureAtlas<never>();
      const data = sheet(2, {frameTags: [{name: 'a', from: 0, to: 1, direction: 'forward', repeat: '4096'}]}, [50, 100]);

      expect(() => AsepriteJson.parse(data, {target: target as never})).toThrow();
      expect(target.size).toBe(0);
    });

    test('a repeat of even durations holds as many frames as a data texture takes', () => {
      const data = sheet(2, {frameTags: [{name: 'a', from: 0, to: 1, direction: 'forward', repeat: '4096'}]});

      expect(AsepriteJson.parse(data)[2].animation('a').frameCount).toBe(8192);
    });

    test('refuses a tag whose repeat plays more frames than a data texture holds', () => {
      const data = sheet(2, {frameTags: [{name: 'a', from: 0, to: 1, direction: 'forward', repeat: '5000'}]});

      expect(() => AsepriteJson.parse(data)).toThrow(
        new RangeError(
          'AsepriteJson: the tag "a" plays 10000 frames with a repeat of "5000" — an animation holds at most 8192 frames, more fit into no data texture; lower its repeat',
        ),
      );
    });

    test('a ping-pong repeat counts the frame it turns on once against the frames a data texture holds', () => {
      const tag = (repeat: string) => sheet(3, {frameTags: [{name: 'a', from: 0, to: 2, direction: 'pingpong', repeat}]});

      expect(() => AsepriteJson.parse(tag('4096'))).toThrow(
        'AsepriteJson: the tag "a" plays 8193 frames with a repeat of "4096" — an animation holds at most 8192 frames, more fit into no data texture; lower its repeat',
      );
      expect(AsepriteJson.parse(tag('4095'))[2].animation('a').frameCount).toBe(8191);
    });

    test('a tag refused for playing more frames than a data texture holds leaves the target atlas as it was', () => {
      const target = new TextureAtlas<never>();
      const data = sheet(2, {frameTags: [{name: 'a', from: 0, to: 1, direction: 'forward', repeat: 5000}]});

      expect(() => AsepriteJson.parse(data, {target: target as never})).toThrow(
        'AsepriteJson: the tag "a" plays 10000 frames with a repeat of 5000 —',
      );
      expect(target.size).toBe(0);
    });

    describe('the shape of the json', () => {
      const target = () => new TextureAtlas<AsepriteFrameData>();

      test.each([undefined, null, 'x', 3])('refuses a json that is %j', (data) => {
        const t = target();
        expect(() => AsepriteJson.parse(data as never, {target: t})).toThrow(
          new TypeError(
            `AsepriteJson: the json is ${data === undefined ? 'undefined' : JSON.stringify(data)} — Aseprite writes an object {frames, meta}`,
          ),
        );
        expect(t.size).toBe(0);
      });

      test.each([undefined, null, 'x', 3])('refuses frames that are %j', (frames) => {
        const data = {...sheet(1), frames} as never;
        expect(() => AsepriteJson.parse(data)).toThrow(
          new TypeError(
            `AsepriteJson: the json has frames of ${frames === undefined ? 'undefined' : JSON.stringify(frames)} — Aseprite writes the frames as an object ("Hash") or a list ("Array")`,
          ),
        );
      });

      test.each([undefined, null, 'x'])('refuses a meta that is %j, with parentCoords as well', (meta) => {
        const data = {...sheet(1), meta} as never;
        const message = `AsepriteJson: the json has a meta of ${meta === undefined ? 'undefined' : JSON.stringify(meta)} — Aseprite writes meta as an object`;
        expect(() => AsepriteJson.parse(data)).toThrow(TypeError);
        expect(() => AsepriteJson.parse(data)).toThrow(message);
        expect(() => AsepriteJson.parse(data, {parentCoords: new TextureCoords(0, 0, 4, 4)})).toThrow(message);
      });

      test('refuses a frame of the layout "Array" without a string filename, before the duplicate and duration checks', () => {
        const entry = {frame: {x: 0, y: 0, w: 4, h: 4}, duration: 100};
        const t = target();
        const data = {frames: [entry, {...entry, filename: 7}], meta: sheet(1).meta} as never;
        expect(() => AsepriteJson.parse(data, {target: t})).toThrow(
          new TypeError(
            'AsepriteJson: the frame 0 of the "Array" frames has a filename of undefined — a frame of that layout is named by its filename, a string',
          ),
        );
        expect(t.size).toBe(0);
      });

      test.each([undefined, null, 3])('refuses a frame tag with a name of %j', (name) => {
        const data = sheet(2, {frameTags: [{name, from: 0, to: 1, direction: 'forward'} as never]});
        expect(() => AsepriteJson.parse(data)).toThrow(
          new TypeError(
            `AsepriteJson: the frame tag 0 has a name of ${name === undefined ? 'undefined' : JSON.stringify(name)} — a frame tag is named by a string`,
          ),
        );
      });

      test('takes a frame tag named by the empty string; the animation gets a name of the counter', () => {
        const data = sheet(2, {frameTags: [{name: '', from: 0, to: 1, direction: 'forward'}]});
        expect(AsepriteJson.parse(data)[2].animation('anim_0').frameCount).toBe(2);
      });
    });

    describe('meta.slices', () => {
      const rect = {x: 0, y: 0, w: 2, h: 2};
      const slice = (over: Record<string, unknown> = {}, key: Record<string, unknown> = {}) =>
        ({name: 's', keys: [{frame: 0, bounds: rect, ...key}], ...over}) as never;
      const slicesOf = (...slices: unknown[]) => sheet(2, {slices: slices as never});

      test('takes a sheet whose slices have no keys, no center and no pivot, and a key past the frames', () => {
        const [atlas] = AsepriteJson.parse(
          slicesOf(slice({keys: undefined}), slice({name: 't', keys: null}), slice({name: 'u'}, {frame: 9}), {
            name: 'v',
            keys: [{frame: 0, bounds: rect, center: null, pivot: undefined}],
          }),
        );
        expect(Object.keys(atlas.frame('f0')!.data!.slices)).toEqual(['v']);
      });

      test('takes a pivot outside the bounds and a bounds of x, y below 0', () => {
        expect(() =>
          AsepriteJson.parse(slicesOf(slice({}, {bounds: {x: -3, y: -3, w: 0, h: 0}, pivot: {x: -9, y: 99}}))),
        ).not.toThrow();
      });

      test('escapes a quote in the name two slices share', () => {
        expect(() => AsepriteJson.parse(slicesOf(slice({name: 'a"b'}), slice({name: 'a"b'})))).toThrow(
          'two slices are named "a\\"b" — rename one of them in Aseprite',
        );
      });

      test.each([
        [
          'meta.slices that is no list',
          {...sheet(1), meta: {...sheet(1).meta, slices: 'x'}},
          TypeError,
          'meta.slices is "x" — Aseprite writes the slices as a list',
        ],
        ['a slice that is no object', slicesOf(3), TypeError, 'the slice 0 is 3 — a slice is an object'],
        [
          'a slice without a name',
          slicesOf(slice({name: undefined})),
          TypeError,
          'the slice 0 has a name of undefined — a slice is named by a string',
        ],
        [
          'two slices of one name',
          slicesOf(slice(), slice()),
          Error,
          'two slices are named "s" — rename one of them in Aseprite',
        ],
        [
          'keys that are no list',
          slicesOf(slice({keys: 'x'})),
          TypeError,
          'the slice "s" has keys of "x" — Aseprite writes the keys of a slice as a list',
        ],
        [
          'a key that is no object',
          slicesOf(slice({keys: [4]})),
          TypeError,
          'the key 0 of the slice "s" is 4 — a key of a slice is an object',
        ],
        [
          'a key frame of 1.5',
          slicesOf(slice({}, {frame: 1.5})),
          RangeError,
          'the frame of the key 0 of the slice "s" must be a whole number of 0 or more, got 1.5',
        ],
        [
          'a key frame below 0',
          slicesOf(slice({}, {frame: -1})),
          RangeError,
          'the frame of the key 0 of the slice "s" must be a whole number of 0 or more, got -1',
        ],
        [
          'a key without a frame',
          slicesOf(slice({}, {frame: undefined})),
          RangeError,
          'the frame of the key 0 of the slice "s" must be a whole number of 0 or more, got undefined',
        ],
        [
          'bounds that are missing',
          slicesOf(slice({}, {bounds: undefined})),
          TypeError,
          'the bounds of the key 0 of the slice "s" are undefined — a rectangle of a slice is an object {x, y, w, h}',
        ],
        [
          'a center that is no object',
          slicesOf(slice({}, {center: 5})),
          TypeError,
          'the center of the key 0 of the slice "s" is 5 — a rectangle of a slice is an object {x, y, w, h}',
        ],
        [
          'an x of NaN in the bounds',
          slicesOf(slice({}, {bounds: {...rect, x: NaN}})),
          RangeError,
          'the x of the bounds of the key 0 of the slice "s" must be a finite number, got NaN',
        ],
        [
          'a y of "1" in the center',
          slicesOf(slice({}, {center: {...rect, y: '1'}})),
          RangeError,
          'the y of the center of the key 0 of the slice "s" must be a finite number, got "1"',
        ],
        [
          'a w of -1 in the bounds',
          slicesOf(slice({}, {bounds: {...rect, w: -1}})),
          RangeError,
          'the w of the bounds of the key 0 of the slice "s" must be a finite number of 0 or more, got -1',
        ],
        [
          'an h of Infinity in the center',
          slicesOf(slice({}, {center: {...rect, h: Infinity}})),
          RangeError,
          'the h of the center of the key 0 of the slice "s" must be a finite number of 0 or more, got Infinity',
        ],
        [
          'a pivot that is no object',
          slicesOf(slice({}, {pivot: 'x'})),
          TypeError,
          'the pivot of the key 0 of the slice "s" is "x" — a pivot is an object {x, y}',
        ],
        [
          'a pivot x of NaN',
          slicesOf(slice({}, {pivot: {x: NaN, y: 0}})),
          RangeError,
          'the x of the pivot of the key 0 of the slice "s" must be a finite number, got NaN',
        ],
      ])('refuses %s', (_, data, errorClass, message) => {
        const t = new TextureAtlas<AsepriteFrameData>();
        expect(() => AsepriteJson.parse(data as AsepriteJsonData, {target: t})).toThrow(
          new errorClass(`AsepriteJson: ${message}`),
        );
        expect(t.size).toBe(0);
      });
    });

    test('a refused sheet leaves the target atlas as it was', () => {
      const target = new TextureAtlas<never>();

      expect(() =>
        AsepriteJson.parse(sheet(2, {frameTags: [{name: 'a', from: 0, to: 9, direction: 'forward'}]}), {target: target as never}),
      ).toThrow();
      expect(target.size).toBe(0);
    });
  });

  describe('asepriteMetaOf()', () => {
    test('answers the meta of the json for the atlas parse() builds', () => {
      const data = fixture('fighter-array.json');

      const [atlas, meta] = AsepriteJson.parse(data);

      expect(asepriteMetaOf(atlas)).toBe(meta);
      expect(asepriteMetaOf(atlas)?.layers).toEqual([{name: 'Layer 1', opacity: 255, blendMode: 'normal'}]);
    });

    test('answers the meta for the atlas of the store adapter "aseprite"', () => {
      const data = fixture('fighter-hash.json');

      const {atlas} = asepriteAtlasAdapter(data, new TextureCoords(0, 0, 64, 64));

      expect(asepriteMetaOf(atlas)).toEqual(data.meta);
      expect(asepriteMetaOf(atlas)?.frameTags?.map(({name}) => name)).toEqual(['idle', 'walk', 'kick', 'block', 'spin']);
    });

    test('answers the meta for a target atlas parse() added the frames to', () => {
      const target = new TextureAtlas<AsepriteFrameData>();

      const [, meta] = AsepriteJson.parse(sheet(2), {target});

      expect(asepriteMetaOf(target)).toBe(meta);
    });

    test('answers the meta of a split-layer sheet, its groups and user data included', () => {
      const data = JSON.parse(
        readFileSync(new URL('../stage-art/fixtures/kitchen-aseprite.json', import.meta.url), 'utf8'),
      ) as AsepriteJsonData;

      const [atlas] = AsepriteJson.parse(data);

      // six layers of four frames, the empty cel of the ladle at frame 3 left out by --ignore-empty
      expect(atlas.size).toBe(23);
      expect(atlas.frameNames().slice(0, 5)).toEqual(['wall#0', 'wall#1', 'wall#2', 'wall#3', 'window#0']);
      expect(asepriteMetaOf(atlas)?.layers?.slice(0, 3)).toEqual([
        {name: 'backdrop', color: '#d95763ff', data: 'depth=600'},
        {name: 'wall', group: 'backdrop', opacity: 255, blendMode: 'normal'},
        {name: 'window', group: 'backdrop', opacity: 255, blendMode: 'normal', color: '#5fcde4ff', data: 'depth=600'},
      ]);
    });

    test('answers undefined for an atlas of a TexturePacker json, a new atlas and one a refused sheet was to fill', () => {
      const {atlas} = texturePackerAtlasAdapter(
        {frames: {a: {frame: {x: 0, y: 0, w: 4, h: 4}}}, meta: {image: 'a.png', size: {w: 4, h: 4}}},
        new TextureCoords(0, 0, 4, 4),
      );
      const refused = new TextureAtlas<AsepriteFrameData>();
      expect(() =>
        AsepriteJson.parse(sheet(2, {frameTags: [{name: 'a', from: 0, to: 9, direction: 'forward'}]}), {target: refused}),
      ).toThrow();

      expect(asepriteMetaOf(atlas)).toBeUndefined();
      expect(asepriteMetaOf(new TextureAtlas())).toBeUndefined();
      expect(asepriteMetaOf(refused)).toBeUndefined();
    });
  });

  describe('isAsepriteFrameData()', () => {
    test('every frame of a parsed sheet passes, and the guard narrows its data', () => {
      const [atlas] = AsepriteJson.parse(fixture('fighter-hash.json'));
      // the store hands its atlas out typed with TexturePacker data
      const frames = (atlas as unknown as TextureAtlas).frameNames().map((name) => atlas.frame(name)!);

      expect(frames.every(({data}) => isAsepriteFrameData(data))).toBe(true);

      const data: unknown = frames[7]!.data;
      if (!isAsepriteFrameData(data)) throw new Error('no Aseprite frame');
      expectTypeOf(data).toEqualTypeOf<AsepriteFrameData>();
      expect(data.slices['hitbox']!.pivot).toEqual({x: 4, y: 14});
    });

    test('the data of a TexturePacker frame fails, and so does none', () => {
      const [atlas] = TexturePackerJson.parse({
        frames: {a: {frame: {x: 0, y: 0, w: 4, h: 4}}},
        meta: {image: 'a.png', size: {w: 4, h: 4}},
      });

      expect(isAsepriteFrameData(atlas.frame('a')!.data)).toBe(false);
      expect(isAsepriteFrameData(undefined)).toBe(false);
      expect(isAsepriteFrameData(null)).toBe(false);
      expect(isAsepriteFrameData('f0')).toBe(false);
    });

    const valid = {frame: {x: 0, y: 0, w: 4, h: 4}, duration: 100, index: 0, slices: {}};

    test.each([
      ['no frame', {...valid, frame: undefined}],
      ['a frame that is no object', {...valid, frame: 5}],
      ['no duration', {...valid, duration: undefined}],
      ['a duration of 0', {...valid, duration: 0}],
      ['a duration of NaN', {...valid, duration: NaN}],
      ['a duration that is a string', {...valid, duration: '100'}],
      ['no index', {...valid, index: undefined}],
      ['an index of -1', {...valid, index: -1}],
      ['an index of 1.5', {...valid, index: 1.5}],
      ['no slices', {...valid, slices: undefined}],
      ['slices that are an array', {...valid, slices: []}],
      ['slices of null', {...valid, slices: null}],
    ])('fails for %s', (_, data) => {
      expect(isAsepriteFrameData(data)).toBe(false);
    });

    test('passes for the fields alone', () => {
      expect(isAsepriteFrameData(valid)).toBe(true);
    });
  });

  describe('the rectangles of a frame', () => {
    // two frames, the first trimmed: its sprite is 4 × 4, of which 3 × 3 lie in the sheet
    const trimmedSheet = (): AsepriteJsonData => {
      const data = sheet(2);
      const frames = data.frames as Record<string, AsepriteJsonFrameData>;
      frames['f0'] = {
        ...frames['f0']!,
        frame: {x: 0, y: 0, w: 3, h: 3},
        trimmed: true,
        spriteSourceSize: {x: 1, y: 1, w: 3, h: 3},
        sourceSize: {w: 4, h: 4},
      };
      return data;
    };

    test('the data of a frame shares no rectangle with the json: a change to the json after parse() reaches no atlas', () => {
      const json = trimmedSheet();
      const [atlas] = AsepriteJson.parse(json);

      const entry = (json.frames as Record<string, AsepriteJsonFrameData>)['f0']!;
      entry.frame.x = 99;
      entry.spriteSourceSize!.x = 99;
      entry.sourceSize!.w = 99;

      const data = atlas.frame('f0')!.data!;
      expect(data.frame.x).toBe(0);
      expect(data.spriteSourceSize!.x).toBe(1);
      expect(data.sourceSize!.w).toBe(4);
    });

    test('two atlases parsed from one json share no rectangle', () => {
      const json = trimmedSheet();
      const [first] = AsepriteJson.parse(json);
      const [second] = AsepriteJson.parse(json);

      const a = first.frame('f0')!.data!;
      const b = second.frame('f0')!.data!;
      expect(a.frame).not.toBe(b.frame);
      expect(a.spriteSourceSize).not.toBe(b.spriteSourceSize);
      expect(a.sourceSize).not.toBe(b.sourceSize);
    });
  });

  describe('the class of a refusal', () => {
    const withTag = (tag: object, count = 2, durations?: number[]) =>
      sheet(count, {frameTags: [tag as never]}, durations ?? Array.from({length: count}, () => 100));

    test.each<[string, () => unknown]>([
      [
        'a direction that is none of the four',
        () => AsepriteJson.parse(withTag({name: 'a', from: 0, to: 1, direction: 'sideways'})),
      ],
      [
        'a playback that is none of the three',
        () => AsepriteJson.parse(withTag({name: 'a', from: 0, to: 1, direction: 'forward'}), {playback: {a: 'bounce' as never}}),
      ],
    ])('%s is a TypeError', (_, call) => {
      expect(call).toThrow(TypeError);
    });

    test.each<[string, () => unknown]>([
      [
        'a repeat that is no whole number of 0 or more',
        () => AsepriteJson.parse(withTag({name: 'a', from: 0, to: 1, direction: 'forward', repeat: 'x'})),
      ],
      ['a range outside the frames', () => AsepriteJson.parse(withTag({name: 'a', from: 0, to: 5, direction: 'forward'}))],
      ['a range running backwards', () => AsepriteJson.parse(withTag({name: 'a', from: 1, to: 0, direction: 'forward'}))],
      [
        'a repeat that plays more frames than a data texture holds',
        () => AsepriteJson.parse(withTag({name: 'a', from: 0, to: 1, direction: 'forward', repeat: '5000'})),
      ],
      [
        'a repeat that plays more frames with their own durations than an animation holds',
        () => AsepriteJson.parse(withTag({name: 'a', from: 0, to: 1, direction: 'forward', repeat: '4096'}, 2, [50, 100])),
      ],
    ])('%s is a RangeError', (_, call) => {
      expect(call).toThrow(RangeError);
    });

    test.each<[string, () => unknown]>([
      [
        'two tags of one name',
        () =>
          AsepriteJson.parse(
            sheet(2, {
              frameTags: [
                {name: 'a', from: 0, to: 0, direction: 'forward'},
                {name: 'a', from: 1, to: 1, direction: 'forward'},
              ],
            }),
          ),
      ],
      [
        'a playback for a tag the sheet does not carry',
        () => AsepriteJson.parse(withTag({name: 'a', from: 0, to: 1, direction: 'forward'}), {playback: {kick: 'once'}}),
      ],
    ])('%s is an Error, neither a TypeError nor a RangeError', (_, call) => {
      let refusal: unknown;
      try {
        call();
      } catch (error) {
        refusal = error;
      }
      expect(refusal).toBeInstanceOf(Error);
      expect(refusal).not.toBeInstanceOf(TypeError);
      expect(refusal).not.toBeInstanceOf(RangeError);
    });
  });
});
