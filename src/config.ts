import path from "node:path";

export const SUPPORTED_FORMATS = ["webp", "jpeg"] as const;
export type OutputFormat = (typeof SUPPORTED_FORMATS)[number];

export interface ThumbnailConfig {
  /** Paths relative to `root` that may be served, e.g. "/portfolio/cover.jpg". */
  allowlist: readonly string[];
  /** Directory the allowlisted paths are read from. Default: `<cwd>/public`. */
  root?: string;
  /** Path the route handler is mounted at, used by `url()`. Default: "/thumb". */
  routePath?: string;
  /** Allowed output widths. A requested width is rounded up to the next one, or the largest. */
  widths?: readonly number[];
  /** Allowed quality values. A requested quality is rounded to the nearest one. */
  qualities?: readonly number[];
  defaultWidth?: number;
  defaultQuality?: number;
  defaultFormat?: OutputFormat;
  cacheControl?: {
    /** When `v` matches the file's current version. Default: "public, max-age=31536000, immutable". */
    versioned?: string;
    /** When `v` is absent. Default: "public, max-age=3600, stale-while-revalidate=86400". */
    unversioned?: string;
  };
}

export interface ResolvedConfig {
  allowlist: Set<string>;
  root: string;
  routePath: string;
  widths: number[];
  qualities: number[];
  defaultWidth: number;
  defaultQuality: number;
  defaultFormat: OutputFormat;
  cacheControl: {
    versioned: string;
    unversioned: string;
  };
}

export const DEFAULT_WIDTHS: readonly number[] = [320, 640, 960, 1200, 1600, 2400];
export const DEFAULT_QUALITIES: readonly number[] = [40, 50, 60, 70, 80, 90];

/** Normalizes a src so "a.jpg", "/a.jpg" and "/x/../a.jpg" are the same key, and it can't escape root. */
export function toSrcKey(src: string): string {
  return path.posix.join("/", src);
}

export function isOutputFormat(value: string): value is OutputFormat {
  return (SUPPORTED_FORMATS as readonly string[]).includes(value);
}

function sortedIntegers(
  name: string,
  values: readonly number[],
  min: number,
  max: number,
): number[] {
  if (values.length === 0) {
    throw new Error(`${name} must not be empty`);
  }
  for (const v of values) {
    if (!Number.isInteger(v) || v < min || v > max) {
      throw new Error(`${name} must contain integers between ${min} and ${max}, got ${v}`);
    }
  }
  return [...new Set(values)].sort((a, b) => a - b);
}

function positiveInteger(name: string, value: number): number {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive integer, got ${value}`);
  }
  return value;
}

export function resolveConfig(config: ThumbnailConfig): ResolvedConfig {
  const defaultFormat = config.defaultFormat ?? "webp";
  if (!isOutputFormat(defaultFormat)) {
    throw new Error(`defaultFormat must be one of ${SUPPORTED_FORMATS.join(", ")}`);
  }

  const routePath = config.routePath ?? "/thumb";
  if (!routePath.startsWith("/")) {
    throw new Error(`routePath must start with "/", got ${routePath}`);
  }

  return {
    allowlist: new Set(config.allowlist.map(toSrcKey)),
    root: path.resolve(config.root ?? path.join(process.cwd(), "public")),
    routePath,
    widths: sortedIntegers("widths", config.widths ?? DEFAULT_WIDTHS, 1, 16383),
    qualities: sortedIntegers("qualities", config.qualities ?? DEFAULT_QUALITIES, 1, 100),
    defaultWidth: positiveInteger("defaultWidth", config.defaultWidth ?? 1200),
    defaultQuality: positiveInteger("defaultQuality", config.defaultQuality ?? 70),
    defaultFormat,
    cacheControl: {
      versioned:
        config.cacheControl?.versioned ?? "public, max-age=31536000, immutable",
      unversioned:
        config.cacheControl?.unversioned ??
        "public, max-age=3600, stale-while-revalidate=86400",
    },
  };
}
