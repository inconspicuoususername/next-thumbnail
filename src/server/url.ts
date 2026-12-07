import path from "node:path";
import type { ResolvedConfig } from "./config";
import { resolveParams } from "../shared/params";
import type { VersionStore } from "./version";
import {
  createThumbnailUrl,
  normalizePath,
  validateUrlOptions,
  type ThumbnailUrlBuilder,
} from "../shared/url";

export function createUrlBuilder(
  config: ResolvedConfig,
  versions: VersionStore,
): ThumbnailUrlBuilder {
  return async (src, options = {}) => {
    const key = normalizePath(src);
    if (!config.allowlist.has(key)) {
      throw new Error(`"${src}" is not in the thumbnail allowlist`);
    }
    validateUrlOptions(options);

    // Snap here too, so every distinct output has exactly one URL.
    const { width, quality, format } = resolveParams(config, options);

    const filePath = path.join(config.root, key);
    let version: string;
    try {
      ({ version } = await versions.get(filePath));
    } catch (error) {
      throw new Error(`Could not read thumbnail source ${filePath}`, {
        cause: error,
      });
    }

    return createThumbnailUrl({
      routePath: config.routePath,
      src: key,
      width,
      quality,
      format,
      version,
    });
  };
}
