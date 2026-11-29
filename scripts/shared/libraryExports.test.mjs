import assert from 'node:assert/strict';
import {describe, it} from 'node:test';
import {libraryExports} from './libraryExports.mjs';

const exported = libraryExports();

describe('libraryExports()', () => {
  it('lists Display under display and OnDisplayResize under events', () => {
    assert.ok(exported.some((item) => item.name === 'Display' && item.module === 'display'));
    assert.ok(exported.some((item) => item.name === 'OnDisplayResize' && item.module === 'events'));
  });

  it('lists each name once, sorted', () => {
    const names = exported.map(({name}) => name);
    assert.deepEqual(names, [...new Set(names)].sort());
  });

  it('counts type-only exports such as VO', () => {
    assert.ok(exported.some((item) => item.name === 'VO'));
  });
});
