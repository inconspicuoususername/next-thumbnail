import { resolveUrlConfig, type ThumbnailUrlConfig } from "./shared/config";
import { resolveParams } from "./shared/params";
import {
  createThumbnailUrl,
  normalizePath,
  validateUrlOptions,
  type ThumbnailUrlBuilderSync,
} from "./shared/url";

/**
 * Builds unversioned URLs. Pass the same URL config as the server, so the URLs
 * match what `url()` produces minus `v`.
 */
export function createClientUrlBuilder(
  config: ThumbnailUrlConfig = {},
): ThumbnailUrlBuilderSync {
  const resolved = resolveUrlConfig(config);
  return (src, options = {}) => {
    validateUrlOptions(options);
    return createThumbnailUrl({
      routePath: resolved.routePath,
      src: normalizePath(src),
      ...resolveParams(resolved, options),
    });
  };
}

/** Unversioned URL builder for a server that uses the default URL config. */
export const unversionedUrl: ThumbnailUrlBuilderSync =
  /* @__PURE__ */ createClientUrlBuilder();

export {
  createThumbnailLoader,
  type ThumbnailLoader,
} from "./shared/loader";
export {
  SUPPORTED_FORMATS,
  DEFAULT_WIDTHS,
  DEFAULT_QUALITIES,
} from "./shared/config";
export type { ThumbnailUrlConfig, OutputFormat } from "./shared/config";
export type {
  ThumbnailUrlBuilderSync,
  ThumbnailUrlOptions,
} from "./shared/url";
