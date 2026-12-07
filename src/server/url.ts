import { resolveSource, type ResolvedConfig } from "./config";
import { resolveParams } from "../shared/params";
import type { VersionStore } from "./version";
import {
  createThumbnailUrl,
  validateUrlOptions,
  type ThumbnailUrlBuilder,
} from "../shared/url";

export function createUrlBuilder(
  config: ResolvedConfig,
  versions: VersionStore,
): ThumbnailUrlBuilder {
  return async (src, options = {}) => {
    const source = resolveSource(config, src);
    if (!source) {
      throw new Error(`"${src}" is not in the thumbnail allowlist`);
    }
    const { key, filePath } = source;
    validateUrlOptions(options);

    // Snap here too, so every distinct output has exactly one URL.
    const { width, quality, format } = resolveParams(config, options);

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
