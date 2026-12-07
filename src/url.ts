import path from "node:path";
import { type OutputFormat, type ResolvedConfig, toSrcKey } from "./config";
import { resolveParams } from "./params";
import type { VersionStore } from "./version";

export interface ThumbnailUrlOptions {
  width?: number;
  quality?: number;
  format?: OutputFormat;
}

export type ThumbnailUrlBuilder = (
  src: string,
  options?: ThumbnailUrlOptions,
) => Promise<string>;

function assertPositiveInteger(name: string, value: number | undefined): void {
  if (value !== undefined && (!Number.isInteger(value) || value < 1)) {
    throw new Error(`${name} must be a positive integer, got ${value}`);
  }
}

export function createUrlBuilder(
  config: ResolvedConfig,
  versions: VersionStore,
): ThumbnailUrlBuilder {
  return async (src, options = {}) => {
    const key = toSrcKey(src);
    if (!config.allowlist.has(key)) {
      throw new Error(`"${src}" is not in the thumbnail allowlist`);
    }
    assertPositiveInteger("width", options.width);
    assertPositiveInteger("quality", options.quality);

    // Snap here too, so every distinct output has exactly one URL.
    const { width, quality, format } = resolveParams(config, options);

    const filePath = path.join(config.root, key);
    let version: string;
    try {
      ({ version } = await versions.get(filePath));
    } catch (error) {
      throw new Error(`Could not read thumbnail source ${filePath}`, { cause: error });
    }

    const encodedSrc = encodeURIComponent(key).replace(/%2F/g, "/");
    return `${config.routePath}?src=${encodedSrc}&w=${width}&q=${quality}&f=${format}&v=${version}`;
  };
}
