export const SUPPORTED_FORMATS = ["webp", "jpeg"] as const;
export type OutputFormat = (typeof SUPPORTED_FORMATS)[number];

export interface ThumbnailConfig {
  /** Path the route handler is mounted at, used by `url()`. Default: "/api/thumb". */
  routePath?: string;
  /** Allowed output widths. A requested width is rounded up to the next one, or the largest. */
  widths?: readonly number[];
  /** Allowed quality values. A requested quality is rounded to the nearest one. */
  qualities?: readonly number[];
  defaultWidth?: number;
  defaultQuality?: number;
  defaultFormat?: OutputFormat;
}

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
}

export interface ThumbnailConfigResolved {
  routePath: string;
  widths: number[];
  qualities: number[];
  defaultWidth: number;
  defaultQuality: number;
  defaultFormat: OutputFormat;
}

export const DEFAULT_WIDTHS: readonly number[] = [
  320, 640, 960, 1200, 1600, 2400,
];
export const DEFAULT_QUALITIES: readonly number[] = [40, 50, 60, 70, 80, 90];

export const DEFAULT_ROUTE = "/api/thumb";

export function isOutputFormat(value: string): value is OutputFormat {
  return (SUPPORTED_FORMATS as readonly string[]).includes(value);
}
