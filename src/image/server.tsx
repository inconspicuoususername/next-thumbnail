import type { JSX } from "react";
import { pickUrlConfig, type ThumbnailConfig } from "../shared/config";
import { resolveParams } from "../shared/params";
import { createThumbnailUrl } from "../shared/url";
import { resolveConfig, resolveSource } from "../server/config";
import { createDiskCache } from "../server/disk-cache";
import { createImageInfoStore, type ImageInfo } from "../server/image-info";
import { createVersionStore } from "../server/version";
import { ThumbnailImage } from "./thumbnail-image";
import type { ThumbnailComponent, ThumbnailProps } from "./types";

/**
 * The build of `createThumbnail` that server components get, through the "react-server" export condition.
 * Renders a versioned URL, and fills in the size and blur placeholder like a static import does.
 */
export function createThumbnail(config: ThumbnailConfig): ThumbnailComponent {
  const resolved = resolveConfig(config);
  const urlConfig = pickUrlConfig(resolved);
  const images = createImageInfoStore(
    createVersionStore(),
    createDiskCache(resolved.cacheDir),
  );

  return async function Thumbnail({ src, ...props }: ThumbnailProps): Promise<JSX.Element> {
    const source = resolveSource(resolved, src);
    if (!source) {
      throw new Error(`"${src}" is not in the thumbnail allowlist`);
    }

    let info: ImageInfo;
    try {
      info = await images.get(source.filePath);
    } catch (error) {
      throw new Error(`Could not read thumbnail source ${source.filePath}`, {
        cause: error,
      });
    }

    const blur =
      props.placeholder === "blur" && !props.blurDataURL
        ? await images.blur(source.filePath, info)
        : undefined;

    // Same shape as a static import, so `next/image` infers the size and uses the placeholder the same way.
    const staticImage = {
      src: createThumbnailUrl({
        routePath: resolved.routePath,
        src: source.key,
        ...resolveParams(resolved, {}),
        version: info.version,
      }),
      width: info.width,
      height: info.height,
      ...blur,
    };

    return <ThumbnailImage {...props} src={staticImage} config={urlConfig} />;
  };
}

export type { ThumbnailComponent, ThumbnailProps } from "./types";
