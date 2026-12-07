import { resolveUrlConfig, type ThumbnailUrlConfig } from "./config";
import { resolveParams } from "./params";
import { createThumbnailUrl, normalizePath } from "./url";

/** Same shape as `ImageLoader` from `next/image`. */
export type ThumbnailLoader = (props: {
  src: string;
  width: number;
  quality?: number;
}) => string;

/**
 * Loader for `next/image`. `src` is either a URL from `url()` (keeps its route, `v` and `f`)
 * or a plain image path like "/portfolio/a.jpg" (unversioned, uses `config.routePath`).
 */
export function createThumbnailLoader(
  config: ThumbnailUrlConfig = {},
): ThumbnailLoader {
  const resolved = resolveUrlConfig(config);

  return ({ src, width, quality }) => {
    const queryStart = src.indexOf("?");
    const params = new URLSearchParams(
      queryStart === -1 ? "" : src.slice(queryStart + 1),
    );
    const thumbSrc = params.get("src");

    if (thumbSrc === null) {
      return createThumbnailUrl({
        routePath: resolved.routePath,
        src: normalizePath(src),
        ...resolveParams(resolved, { width, quality }),
      });
    }

    const srcQuality = Number(params.get("q"));
    return createThumbnailUrl({
      routePath: src.slice(0, queryStart),
      src: normalizePath(thumbSrc),
      ...resolveParams(resolved, {
        width,
        quality: quality ?? (srcQuality > 0 ? srcQuality : undefined),
        format: params.get("f") ?? undefined,
      }),
      version: params.get("v") ?? undefined,
    });
  };
}
