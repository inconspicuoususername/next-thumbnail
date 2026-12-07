import path from "node:path";
import {
  resolveUrlConfig,
  type ResolvedUrlConfig,
  type ThumbnailConfig,
} from "../shared/config";
import { normalizePath } from "../shared/url";

export interface ResolvedConfig extends ResolvedUrlConfig {
  allowlist: Set<string>;
  root: string;
  cacheControl: { versioned: string; unversioned: string };
  cacheDir: string | null;
}

export function resolveConfig(config: ThumbnailConfig): ResolvedConfig {
  return {
    ...resolveUrlConfig(config),
    allowlist: new Set(config.allowlist.map(normalizePath)),
    root: path.resolve(config.root ?? path.join(process.cwd(), "public")),
    cacheControl: {
      versioned:
        config.cacheControl?.versioned ?? "public, max-age=31536000, immutable",
      unversioned:
        config.cacheControl?.unversioned ??
        "public, max-age=3600, stale-while-revalidate=86400",
    },
    cacheDir:
      config.cacheDir === false
        ? null
        : path.resolve(
            config.cacheDir ??
              path.join(process.cwd(), ".next", "cache", "thumbnails"),
          ),
  };
}

/** The allowlist key and file path for `src`, or `undefined` if it isn't allowlisted. */
export function resolveSource(
  config: ResolvedConfig,
  src: string,
): { key: string; filePath: string } | undefined {
  const key = normalizePath(src);
  if (!config.allowlist.has(key)) return undefined;
  return { key, filePath: path.join(config.root, key) };
}
