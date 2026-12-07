import { integerInRange, sortedIntegers } from "./utils";

export const SUPPORTED_FORMATS = ["webp", "jpeg"] as const;
export type OutputFormat = (typeof SUPPORTED_FORMATS)[number];

/** Settings that shape thumbnail URLs. Safe to use on the client. */
export interface ThumbnailUrlConfig {
  /** Path the route handler is mounted at. Default: "/api/thumb". */
  routePath?: string;
  /** Allowed output widths. A requested width is rounded up to the next one, or the largest. */
  widths?: readonly number[];
  /** Allowed quality values. A requested quality is rounded to the nearest one. */
  qualities?: readonly number[];
  defaultWidth?: number;
  defaultQuality?: number;
  defaultFormat?: OutputFormat;
}

/** Settings only the route handler and `url()` need. */
export interface ThumbnailServerConfig {
  /** Paths relative to `root` that may be served, e.g. "/portfolio/cover.jpg". */
  allowlist: readonly string[];
  /** Directory the allowlisted paths are read from. Default: `<cwd>/public`. */
  root?: string;
  cacheControl?: {
    /** When `v` matches the file's current version. Default: "public, max-age=31536000, immutable". */
    versioned?: string;
    /** When `v` is absent. Default: "public, max-age=3600, stale-while-revalidate=86400". */
    unversioned?: string;
  };
  /**
   * Where generated thumbnails and blur placeholders are kept between restarts.
   * `false` disables it. Default: `<cwd>/.next/cache/thumbnails`.
   */
  cacheDir?: string | false;
}

export type ThumbnailConfig = ThumbnailUrlConfig & ThumbnailServerConfig;

export interface ResolvedUrlConfig {
  routePath: string;
  widths: number[];
  qualities: number[];
  defaultWidth: number;
  defaultQuality: number;
  defaultFormat: OutputFormat;
}

/** Next.js's default `images.imageSizes` and `images.deviceSizes`, combined, so `<ThumbnailImage>` srcsets map 1:1. */
export const DEFAULT_WIDTHS: readonly number[] = [
  32, 48, 64, 96, 128, 256, 384, 640, 750, 828, 1080, 1200, 1920, 2048, 3840,
];
export const DEFAULT_QUALITIES: readonly number[] = [40, 50, 60, 70, 80, 90];
export const DEFAULT_ROUTE = "/api/thumb";

/** sharp's limit for webp. */
export const MAX_WIDTH = 16383;
export const MAX_QUALITY = 100;

export function isOutputFormat(value: string): value is OutputFormat {
  return (SUPPORTED_FORMATS as readonly string[]).includes(value);
}

/** Only the URL fields, so a resolved server config can be passed to the client without `root` or the allowlist. */
export function pickUrlConfig(config: ResolvedUrlConfig): ResolvedUrlConfig {
  return {
    routePath: config.routePath,
    widths: config.widths,
    qualities: config.qualities,
    defaultWidth: config.defaultWidth,
    defaultQuality: config.defaultQuality,
    defaultFormat: config.defaultFormat,
  };
}

export function resolveUrlConfig(config: ThumbnailUrlConfig): ResolvedUrlConfig {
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
    widths: sortedIntegers("widths", config.widths ?? DEFAULT_WIDTHS, 1, MAX_WIDTH),
    qualities: sortedIntegers(
      "qualities",
      config.qualities ?? DEFAULT_QUALITIES,
      1,
      MAX_QUALITY,
    ),
    defaultWidth: integerInRange("defaultWidth", config.defaultWidth ?? 1200, 1, MAX_WIDTH),
    defaultQuality: integerInRange(
      "defaultQuality",
      config.defaultQuality ?? 70,
      1,
      MAX_QUALITY,
    ),
    defaultFormat,
  };
}
