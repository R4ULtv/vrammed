// Reading the project's own JSON files, from whatever folder a script is started in.
import fs from 'node:fs';

/** A path from the project's root. */
export const at = (path: string) => new URL(`../${path}`, import.meta.url);
/** Reads a JSON file. The caller says what is in it. */
export const read = <T>(path: string): T => JSON.parse(fs.readFileSync(at(path), 'utf8')) as T;
/** The same for a file that may not be there yet. */
export const readOr = <T>(path: string, none: T): T =>
  fs.existsSync(at(path)) ? read<T>(path) : none;
export type Read = typeof read;
export const today = () => new Date().toISOString().slice(0, 10);
export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
