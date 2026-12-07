import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export interface DiskCache {
  read(filePath: string, version: string, name: string): Promise<Buffer | undefined>;
  /** Never throws. Also removes this source's files from older versions. */
  write(filePath: string, version: string, name: string, data: Buffer | string): Promise<void>;
}

const noCache: DiskCache = {
  read: async () => undefined,
  write: async () => {},
};

/**
 * Files live at `<dir>/<hash of source path>/<version>-<name>`.
 * Failures are treated as misses: the first write failure is logged and disables writes.
 */
export function createDiskCache(dir: string | null): DiskCache {
  if (dir === null) return noCache;

  let writable = true;
  const sourceDir = (filePath: string) =>
    path.join(dir, createHash("sha256").update(filePath).digest("hex").slice(0, 16));

  return {
    async read(filePath, version, name) {
      try {
        return await fs.readFile(path.join(sourceDir(filePath), `${version}-${name}`));
      } catch {
        return undefined;
      }
    },

    async write(filePath, version, name, data) {
      if (!writable) return;
      const target = sourceDir(filePath);
      const file = path.join(target, `${version}-${name}`);
      const temp = `${file}.${randomUUID()}.tmp`;
      try {
        await fs.mkdir(target, { recursive: true });
        await fs.writeFile(temp, data);
        await fs.rename(temp, file);
      } catch (error) {
        writable = false;
        await fs.rm(temp, { force: true }).catch(() => {});
        console.warn(
          `next-thumbnail: can't write to the disk cache at ${dir}, so it's disabled until restart. Set cacheDir to a writable directory, or to false.`,
          error,
        );
        return;
      }

      try {
        for (const entry of await fs.readdir(target)) {
          if (!entry.startsWith(`${version}-`)) {
            await fs.rm(path.join(target, entry), { force: true });
          }
        }
      } catch {
        // Stale files are only wasted space.
      }
    },
  };
}
