import type { ThumbnailConfig, ThumbnailUrlConfig } from "./shared/config";
import { resolveConfig } from "./server/config";
import { createHandler, type ThumbnailHandler } from "./server/route";
import { createUrlBuilder } from "./server/url";
import { createVersionStore } from "./server/version";
import type { ThumbnailUrlBuilder } from "./shared/url";

export interface ThumbnailsServer {
  /** Mount as the GET handler of the route at `routePath`. */
  handler: ThumbnailHandler;
  /** Server-only. Builds a versioned URL for an allowlisted image. */
  url: ThumbnailUrlBuilder;
  /** The resolved URL config, for `ThumbnailImage` and the client builders. */
  urlConfig: ThumbnailUrlConfig;
}

export function createThumbnails(config: ThumbnailConfig): ThumbnailsServer {
  const resolved = resolveConfig(config);
  const versions = createVersionStore();
  return {
    handler: createHandler(resolved, versions),
    url: createUrlBuilder(resolved, versions),
    urlConfig: {
      routePath: resolved.routePath,
      widths: resolved.widths,
      qualities: resolved.qualities,
      defaultWidth: resolved.defaultWidth,
      defaultQuality: resolved.defaultQuality,
      defaultFormat: resolved.defaultFormat,
    },
  };
}

export type { ThumbnailHandler } from "./server/route";
