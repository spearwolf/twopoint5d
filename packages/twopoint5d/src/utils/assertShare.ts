import {describeValue} from './describeValue.js';

/** Answers `value` if it is a number from 0 to 1, and throws a `RangeError` naming subject, property and value otherwise. */
export function assertShare(value: unknown, subject: string, name: string): number {
  if (typeof value !== 'number' || !(value >= 0 && value <= 1)) {
    throw new RangeError(`${subject}: ${name} must be a finite number from 0 to 1, got ${describeValue(value)}`);
  }
  return value;
}

/** {@link assertShare} for a share that must not be 0. */
export function assertPositiveShare(value: unknown, subject: string, name: string): number {
  if (typeof value !== 'number' || !(value > 0 && value <= 1)) {
    throw new RangeError(`${subject}: ${name} must be a finite number above 0 and of 1 or less, got ${describeValue(value)}`);
  }
  return value;
}
