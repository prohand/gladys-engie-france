// -----------------------------------------------------------------------------
// State kept between two runs of the container, in /data (the only writable
// volume: the rootfs is read-only).
//
//   - the Engie session (access and refresh tokens), so the verification code
//     is not asked again at every restart;
//   - what the scene triggers already announced (last invoice, last day), so a
//     restart does not fire them again.
//
// The file is written with owner-only permissions and replaced atomically.
// -----------------------------------------------------------------------------

import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const DEFAULT_DATA_DIR = '/data';
const FILE_NAME = 'engie-state.json';

export class Store {
  /** @param {string} [dir] defaults to $DATA_DIR, else /data */
  constructor(dir = process.env.DATA_DIR || DEFAULT_DATA_DIR) {
    this.dir = dir;
    this.path = join(dir, FILE_NAME);
    this.state = null;
  }

  async load() {
    if (this.state) {
      return this.state;
    }
    try {
      const parsed = JSON.parse(await readFile(this.path, 'utf8'));
      this.state = parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      // No file yet (first start) or a damaged one: start afresh.
      this.state = {};
    }
    return this.state;
  }

  async get(key) {
    return (await this.load())[key];
  }

  async set(key, value) {
    const state = await this.load();
    if (value === undefined) {
      delete state[key];
    } else {
      state[key] = value;
    }
    await this.save();
  }

  async save() {
    await mkdir(this.dir, { recursive: true });
    const tmp = `${this.path}.tmp`;
    await writeFile(tmp, JSON.stringify(this.state ?? {}), { mode: 0o600 });
    await rename(tmp, this.path);
  }

  async clear() {
    this.state = {};
    await rm(this.path, { force: true });
  }
}
