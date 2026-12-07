import { createHash } from "node:crypto";
import fs from "node:fs/promises";

export interface VersionedFile {
  version: string;
  /** Set when the file had to be read to compute the version. */
  buffer?: Buffer;
}

export interface VersionStore {
  get(filePath: string): Promise<VersionedFile>;
}

export const VERSION_LENGTH = 12;

/**
 * Content hash per file, cached by mtime and size so unchanged files are hashed once.
 * Content (not mtime) is hashed so versions match across machines and deploys.
 */
export function createVersionStore(): VersionStore {
  const cache = new Map<string, { mtimeMs: number; size: number; version: string }>();

  return {
    async get(filePath) {
      const stat = await fs.stat(filePath);
      const cached = cache.get(filePath);
      if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
        return { version: cached.version };
      }

      const buffer = await fs.readFile(filePath);
      const version = createHash("sha256")
        .update(buffer)
        .digest("hex")
        .slice(0, VERSION_LENGTH);
      cache.set(filePath, { mtimeMs: stat.mtimeMs, size: stat.size, version });
      return { version, buffer };
    },
  };
}
