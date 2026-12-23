import { assert } from 'vitest';

/** Gives back what must be there. Fails the test when it is not. */
export function need<T>(x: T, why = 'nothing found'): NonNullable<T> {
  assert(x != null, why);
  return x;
}
/** The entry with this id. Fails the test when there is none. */
export const found = <T extends { id: string }>(list: T[], id: string): T =>
  need(
    list.find((x) => x.id === id),
    `no entry ${id}`,
  );
