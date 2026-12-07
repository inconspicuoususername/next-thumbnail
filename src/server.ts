import type { ThumbnailConfig } from "./shared/config";
import { resolveConfig } from "./server/config";
import { createDiskCache } from "./server/disk-cache";
import { createHandler, type ThumbnailHandler } from "./server/route";
import { createUrlBuilder } from "./server/url";
import { createVersionStore } from "./server/version";
import type { ThumbnailUrlBuilder } from "./shared/url";

export interface ThumbnailsServer {
  /** Mount as the GET handler of the route at `routePath`. */
  handler: ThumbnailHandler;
  /** Server-only. Builds a versioned URL for an allowlisted image. */
  url: ThumbnailUrlBuilder;
}

export function createThumbnails(config: ThumbnailConfig): ThumbnailsServer {
  const resolved = resolveConfig(config);
  const versions = createVersionStore();
  return {
    handler: createHandler(resolved, versions, createDiskCache(resolved.cacheDir)),
    url: createUrlBuilder(resolved, versions),
  };
}

export type { ThumbnailHandler } from "./server/route";
