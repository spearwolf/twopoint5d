import type {VO} from '../vertex-objects/types.js';

/** What a handle class forwards to; the field implements it. */
export interface HandleHost<Api extends object> {
  /** The sprite a read goes to. Never throws: a freed handle gets a sprite that holds its last values. */
  spriteOf(handle: FieldHandle<Api>): Api & VO;
  /** The sprite a setter or a method writes to; the host throws here for a freed handle. */
  spriteToWrite(handle: FieldHandle<Api>): Api & VO;
  /** Called after a write went through the handle. */
  written(handle: FieldHandle<Api>): void;
}

export type FieldHandle<Api extends object> = Api & {readonly alive: boolean};

// biome-ignore lint/suspicious/noExplicitAny: the shape of every method a sprite kind has, whatever its parameters
type Fn = (this: any, ...args: any[]) => unknown;
type Host = HandleHost<never>;

// one forwarder per number of declared parameters, so a call with separate values allocates
// nothing: a rest parameter builds an array on every call, `arguments` an object
const FORWARDERS: readonly ((fn: Fn, host: Host) => Fn)[] = [
  (fn, host) =>
    function (this: FieldHandle<never>) {
      const result = fn.call(host.spriteToWrite(this));
      host.written(this);
      return result;
    },
  (fn, host) =>
    function (this: FieldHandle<never>, a0?: unknown) {
      const result = fn.call(host.spriteToWrite(this), a0);
      host.written(this);
      return result;
    },
  (fn, host) =>
    function (this: FieldHandle<never>, a0?: unknown, a1?: unknown) {
      const result = fn.call(host.spriteToWrite(this), a0, a1);
      host.written(this);
      return result;
    },
  (fn, host) =>
    function (this: FieldHandle<never>, a0?: unknown, a1?: unknown, a2?: unknown) {
      const result = fn.call(host.spriteToWrite(this), a0, a1, a2);
      host.written(this);
      return result;
    },
  (fn, host) =>
    function (this: FieldHandle<never>, a0?: unknown, a1?: unknown, a2?: unknown, a3?: unknown) {
      const result = fn.call(host.spriteToWrite(this), a0, a1, a2, a3);
      host.written(this);
      return result;
    },
  (fn, host) =>
    function (this: FieldHandle<never>, a0?: unknown, a1?: unknown, a2?: unknown, a3?: unknown, a4?: unknown) {
      const result = fn.call(host.spriteToWrite(this), a0, a1, a2, a3, a4);
      host.written(this);
      return result;
    },
  (fn, host) =>
    function (this: FieldHandle<never>, a0?: unknown, a1?: unknown, a2?: unknown, a3?: unknown, a4?: unknown, a5?: unknown) {
      const result = fn.call(host.spriteToWrite(this), a0, a1, a2, a3, a4, a5);
      host.written(this);
      return result;
    },
  (fn, host) =>
    function (
      this: FieldHandle<never>,
      a0?: unknown,
      a1?: unknown,
      a2?: unknown,
      a3?: unknown,
      a4?: unknown,
      a5?: unknown,
      a6?: unknown,
    ) {
      const result = fn.call(host.spriteToWrite(this), a0, a1, a2, a3, a4, a5, a6);
      host.written(this);
      return result;
    },
  (fn, host) =>
    function (
      this: FieldHandle<never>,
      a0?: unknown,
      a1?: unknown,
      a2?: unknown,
      a3?: unknown,
      a4?: unknown,
      a5?: unknown,
      a6?: unknown,
      a7?: unknown,
    ) {
      const result = fn.call(host.spriteToWrite(this), a0, a1, a2, a3, a4, a5, a6, a7);
      host.written(this);
      return result;
    },
  (fn, host) =>
    function (
      this: FieldHandle<never>,
      a0?: unknown,
      a1?: unknown,
      a2?: unknown,
      a3?: unknown,
      a4?: unknown,
      a5?: unknown,
      a6?: unknown,
      a7?: unknown,
      a8?: unknown,
    ) {
      const result = fn.call(host.spriteToWrite(this), a0, a1, a2, a3, a4, a5, a6, a7, a8);
      host.written(this);
      return result;
    },
  (fn, host) =>
    function (
      this: FieldHandle<never>,
      a0?: unknown,
      a1?: unknown,
      a2?: unknown,
      a3?: unknown,
      a4?: unknown,
      a5?: unknown,
      a6?: unknown,
      a7?: unknown,
      a8?: unknown,
      a9?: unknown,
    ) {
      const result = fn.call(host.spriteToWrite(this), a0, a1, a2, a3, a4, a5, a6, a7, a8, a9);
      host.written(this);
      return result;
    },
  (fn, host) =>
    function (
      this: FieldHandle<never>,
      a0?: unknown,
      a1?: unknown,
      a2?: unknown,
      a3?: unknown,
      a4?: unknown,
      a5?: unknown,
      a6?: unknown,
      a7?: unknown,
      a8?: unknown,
      a9?: unknown,
      a10?: unknown,
    ) {
      const result = fn.call(host.spriteToWrite(this), a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10);
      host.written(this);
      return result;
    },
  (fn, host) =>
    function (
      this: FieldHandle<never>,
      a0?: unknown,
      a1?: unknown,
      a2?: unknown,
      a3?: unknown,
      a4?: unknown,
      a5?: unknown,
      a6?: unknown,
      a7?: unknown,
      a8?: unknown,
      a9?: unknown,
      a10?: unknown,
      a11?: unknown,
    ) {
      const result = fn.call(host.spriteToWrite(this), a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11);
      host.written(this);
      return result;
    },
  (fn, host) =>
    function (
      this: FieldHandle<never>,
      a0?: unknown,
      a1?: unknown,
      a2?: unknown,
      a3?: unknown,
      a4?: unknown,
      a5?: unknown,
      a6?: unknown,
      a7?: unknown,
      a8?: unknown,
      a9?: unknown,
      a10?: unknown,
      a11?: unknown,
      a12?: unknown,
    ) {
      const result = fn.call(host.spriteToWrite(this), a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12);
      host.written(this);
      return result;
    },
  (fn, host) =>
    function (
      this: FieldHandle<never>,
      a0?: unknown,
      a1?: unknown,
      a2?: unknown,
      a3?: unknown,
      a4?: unknown,
      a5?: unknown,
      a6?: unknown,
      a7?: unknown,
      a8?: unknown,
      a9?: unknown,
      a10?: unknown,
      a11?: unknown,
      a12?: unknown,
      a13?: unknown,
    ) {
      const result = fn.call(host.spriteToWrite(this), a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13);
      host.written(this);
      return result;
    },
  (fn, host) =>
    function (
      this: FieldHandle<never>,
      a0?: unknown,
      a1?: unknown,
      a2?: unknown,
      a3?: unknown,
      a4?: unknown,
      a5?: unknown,
      a6?: unknown,
      a7?: unknown,
      a8?: unknown,
      a9?: unknown,
      a10?: unknown,
      a11?: unknown,
      a12?: unknown,
      a13?: unknown,
      a14?: unknown,
    ) {
      const result = fn.call(host.spriteToWrite(this), a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14);
      host.written(this);
      return result;
    },
  (fn, host) =>
    function (
      this: FieldHandle<never>,
      a0?: unknown,
      a1?: unknown,
      a2?: unknown,
      a3?: unknown,
      a4?: unknown,
      a5?: unknown,
      a6?: unknown,
      a7?: unknown,
      a8?: unknown,
      a9?: unknown,
      a10?: unknown,
      a11?: unknown,
      a12?: unknown,
      a13?: unknown,
      a14?: unknown,
      a15?: unknown,
    ) {
      const result = fn.call(host.spriteToWrite(this), a0, a1, a2, a3, a4, a5, a6, a7, a8, a9, a10, a11, a12, a13, a14, a15);
      host.written(this);
      return result;
    },
];

// whether the parameter list of `fn` holds a default or a rest parameter, read from its source:
// `fn.length` stops at the first default and leaves a rest parameter out
function hasDefaultOrRest(fn: Fn): boolean {
  const source = Function.prototype.toString.call(fn);
  const open = source.indexOf('(');
  if (open < 0) return false;
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    const c = source[i];
    if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return /=|\.\.\./.test(source.slice(open, i));
  }
  return false;
}

function forwarderOf(fn: Fn, host: Host): Fn {
  // a false positive of hasDefaultOrRest() only costs an allocation per call, never a wrong value
  const make = hasDefaultOrRest(fn) ? undefined : FORWARDERS[fn.length];
  if (make !== undefined) return make(fn, host);
  // a rest parameter rather than `arguments`, which allocates as well: a handle class built over the
  // prototype of this one reads it from the source and forwards every argument in turn
  return function (this: FieldHandle<never>, ...args: unknown[]) {
    const result = Reflect.apply(fn, host.spriteToWrite(this), args);
    host.written(this);
    return result;
  };
}

/**
 * A class whose instances forward the API of a sprite kind — every accessor and method on
 * `voPrototype` and its chain below `Object.prototype`, the nearest definition of a name winning —
 * to the sprite `host` answers for them. Reads ask `host.spriteOf()`, writes `host.spriteToWrite()`
 * and then tell `host.written()`. A method gets one parameter per parameter of its source, so a
 * missing argument arrives as `undefined`, as it does on the sprite itself.
 */
export function createHandleClass<Api extends object>(
  voPrototype: object,
  host: HandleHost<Api>,
): new () => FieldHandle<Api> & {alive: boolean} {
  class Handle {
    alive = true;
  }
  const seen = new Set<string>(['constructor']);
  for (
    let proto: object | null = voPrototype;
    proto != null && proto !== Object.prototype;
    proto = Object.getPrototypeOf(proto)
  ) {
    for (const name of Object.getOwnPropertyNames(proto)) {
      if (seen.has(name)) continue;
      seen.add(name);
      const {get, set, value} = Object.getOwnPropertyDescriptor(proto, name)!;
      if (get != null) {
        Object.defineProperty(Handle.prototype, name, {
          enumerable: true,
          get(this: FieldHandle<Api>) {
            return (host.spriteOf(this) as Record<string, unknown>)[name];
          },
          set:
            set == null
              ? undefined
              : function (this: FieldHandle<Api>, v: unknown) {
                  set.call(host.spriteToWrite(this), v);
                  host.written(this);
                },
        });
      } else if (typeof value === 'function') {
        Object.defineProperty(Handle.prototype, name, {value: forwarderOf(value as Fn, host as Host)});
      }
    }
  }
  return Handle as unknown as new () => FieldHandle<Api> & {alive: boolean};
}
