import {getCurrentStack, setCurrentStack, stack} from 'three/tsl';
import {describeValue} from './describeValue.js';

/**
 * Refuses an option that is no function or answers no TSL node, in the name of `subject`; one left out passes. The
 * function is called once with `args`, on a stack of its own as while a shader is built: three.js logs what fails
 * there and draws on without the material, so a mistake has to come to light here.
 */
export function assertAnswersNode(option: unknown, subject: string, name: string, ...args: unknown[]): void {
  if (option === undefined) return;
  if (typeof option !== 'function') {
    throw new TypeError(`${subject}: ${name} must be a function, got ${describeValue(option)}`);
  }
  const before = getCurrentStack();
  setCurrentStack(stack());
  let answer: unknown;
  try {
    answer = option(...args);
  } finally {
    setCurrentStack(before);
  }
  if ((answer as {isNode?: unknown} | null | undefined)?.isNode !== true) {
    throw new TypeError(`${subject}: ${name} must answer a TSL node, got ${describeValue(answer)}`);
  }
}
