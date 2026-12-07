import path from "path";
import {
  DEFAULT_QUALITIES,
  DEFAULT_ROUTE,
  DEFAULT_WIDTHS,
  isOutputFormat,
  SUPPORTED_FORMATS,
  type ThumbnailConfig,
  type ThumbnailServerConfig,
  type ThumbnailConfigResolved,
} from "../shared/config";
import { positiveInteger, sortedIntegers } from "../shared/utils";
import { normalizePath } from "../shared/url";

export interface ThumbnailServerConfigResolved extends ThumbnailConfigResolved {
  allowlist: Set<string>;
  root: string;
  cacheControl: { versioned: string; unversioned: string };
}

export function resolveUrlConfig(
  config: ThumbnailConfig,
): ThumbnailConfigResolved {
  const defaultFormat = config.defaultFormat ?? "webp";
  if (!isOutputFormat(defaultFormat)) {
    throw new Error(
      `defaultFormat must be one of ${SUPPORTED_FORMATS.join(", ")}`,
    );
  }

  const routePath = config.routePath ?? DEFAULT_ROUTE;
  if (!routePath.startsWith("/")) {
    throw new Error(`routePath must start with "/", got ${routePath}`);
  }

  return {
    routePath,
    widths: sortedIntegers("widths", config.widths ?? DEFAULT_WIDTHS, 1, 16383),
    qualities: sortedIntegers(
      "qualities",
      config.qualities ?? DEFAULT_QUALITIES,
      1,
      100,
    ),
    defaultWidth: positiveInteger("defaultWidth", config.defaultWidth ?? 1200),
    defaultQuality: positiveInteger(
      "defaultQuality",
      config.defaultQuality ?? 70,
    ),
    defaultFormat,
  };
}

export function resolveConfig(
  config: ThumbnailServerConfig,
  urlConfig: ThumbnailConfigResolved,
): ThumbnailServerConfigResolved {
  return {
    allowlist: new Set(config.allowlist.map(normalizePath)),
    root: path.resolve(config.root ?? path.join(process.cwd(), "public")),
    cacheControl: {
      versioned:
        config.cacheControl?.versioned ?? "public, max-age=31536000, immutable",
      unversioned:
        config.cacheControl?.unversioned ??
        "public, max-age=3600, stale-while-revalidate=86400",
    },
    ...urlConfig,
  };
}
