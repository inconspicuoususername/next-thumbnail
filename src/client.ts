import {
  DEFAULT_ROUTE,
  type OutputFormat,
  type ThumbnailConfigResolved,
} from "./shared/config";
import { snapNearest, snapUp } from "./shared/params";
import {
  createThumbnailUrl,
  normalizePath,
  type ThumbnailUrlBuilderSync,
} from "./shared/url";

export function unversionedUrl(
  src: string,
  cfg: {
    routePath?: string;
    width?: number;
    quality?: number;
  } = {},
): string {
  const { routePath = DEFAULT_ROUTE, width, quality } = cfg;
  const key = normalizePath(src);
  return createThumbnailUrl({
    routePath,
    src: key,
    width,
    quality,
  });
}

export function createClientUrlBuilder(
  opts: ThumbnailConfigResolved,
): ThumbnailUrlBuilderSync {
  return (
    src: string,
    o: { width?: number; quality?: number; format?: OutputFormat } = {},
  ) =>
    createThumbnailUrl({
      routePath: opts.routePath ?? DEFAULT_ROUTE,
      src: normalizePath(src),
      width: o.width === undefined ? undefined : snapUp(o.width, opts.widths),
      quality:
        o.quality === undefined
          ? undefined
          : snapNearest(o.quality, opts.qualities),
      format: o.format,
    });
}
