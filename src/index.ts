import { resolveConfig, type ThumbnailRouteConfig } from "./config";
import { createHandler, type ThumbnailHandler } from "./route";

export function createThumbnailRoute(config: ThumbnailRouteConfig): ThumbnailHandler {
  return createHandler(resolveConfig(config));
}

export { SUPPORTED_FORMATS, DEFAULT_WIDTHS, DEFAULT_QUALITIES } from "./config";
export type { ThumbnailRouteConfig, OutputFormat } from "./config";
export type { ThumbnailHandler } from "./route";
