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
  };
}
