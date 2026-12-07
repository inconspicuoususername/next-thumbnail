import { resolveConfig, type ThumbnailConfig } from "./config";
import { createHandler, type ThumbnailHandler } from "./route";
import { createUrlBuilder, type ThumbnailUrlBuilder } from "./url";
import { createVersionStore } from "./version";

export interface Thumbnails {
  /** Mount as the GET handler of the route at `routePath`. */
  handler: ThumbnailHandler;
  /** Server-only. Builds a versioned URL for an allowlisted image. */
  url: ThumbnailUrlBuilder;
}

export function createThumbnails(config: ThumbnailConfig): Thumbnails {
  const resolved = resolveConfig(config);
  const versions = createVersionStore();
  return {
    handler: createHandler(resolved, versions),
    url: createUrlBuilder(resolved, versions),
  };
}

export { SUPPORTED_FORMATS, DEFAULT_WIDTHS, DEFAULT_QUALITIES } from "./config";
export type { ThumbnailConfig, OutputFormat } from "./config";
export type { ThumbnailHandler } from "./route";
export type { ThumbnailUrlBuilder, ThumbnailUrlOptions } from "./url";
