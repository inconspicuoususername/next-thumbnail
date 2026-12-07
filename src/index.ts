import {
  type ThumbnailConfig,
  type ThumbnailConfigResolved,
  type ThumbnailServerConfig,
} from "./shared/config";
import { resolveConfig, resolveUrlConfig } from "./server/config";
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

function createThumbnails(
  config: ThumbnailConfig & ThumbnailServerConfig,
): ThumbnailsServer;

function createThumbnails(
  config: ThumbnailServerConfig,
  clientConfig: ThumbnailConfigResolved,
): ThumbnailsServer;

function createThumbnails(
  cfg: ThumbnailConfig & ThumbnailServerConfig,
  clientConfig?: ThumbnailConfigResolved,
): ThumbnailsServer {
  if (!clientConfig) clientConfig = resolveUrlConfig(cfg as ThumbnailConfig);
  const resolved = resolveConfig(cfg, clientConfig);
  const versions = createVersionStore();
  return {
    handler: createHandler(resolved, versions),
    url: createUrlBuilder(resolved, versions),
  };
}

export { createThumbnails };

export {
  SUPPORTED_FORMATS,
  DEFAULT_WIDTHS,
  DEFAULT_QUALITIES,
} from "./shared/config";
export type { ThumbnailConfig, OutputFormat } from "./shared/config";
export type { ThumbnailUrlBuilder, ThumbnailUrlOptions } from "./shared/url";
export type { ThumbnailHandler } from "./server/route";
