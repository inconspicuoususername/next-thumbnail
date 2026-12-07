import fs from "node:fs/promises";
import sharp from "sharp";
import type { DiskCache } from "./disk-cache";
import type { VersionStore } from "./version";

export interface ImageInfo {
  version: string;
  /** After EXIF orientation is applied. */
  width: number;
  height: number;
}

export interface BlurPlaceholder {
  blurDataURL: string;
  blurWidth: number;
  blurHeight: number;
}

export interface ImageInfoStore {
  get(filePath: string): Promise<ImageInfo>;
  blur(filePath: string, info: ImageInfo): Promise<BlurPlaceholder>;
}

// Same as Next's static import placeholders.
const BLUR_SIZE = 8;
const BLUR_QUALITY = 70;
const BLUR_CACHE_NAME = "blur.json";

export function createImageInfoStore(
  versions: VersionStore,
  diskCache: DiskCache,
): ImageInfoStore {
  const cache = new Map<
    string,
    { version: string; size: Promise<{ width: number; height: number }>; blur?: Promise<BlurPlaceholder> }
  >();

  // Drops failed work so the next render retries.
  function remember<T>(filePath: string, promise: Promise<T>): Promise<T> {
    promise.catch(() => cache.delete(filePath));
    return promise;
  }

  return {
    async get(filePath) {
      const { version, buffer } = await versions.get(filePath);
      let entry = cache.get(filePath);
      if (entry?.version !== version) {
        entry = {
          version,
          size: remember(filePath, readSize(buffer ?? (await fs.readFile(filePath)))),
        };
        cache.set(filePath, entry);
      }
      return { version, ...(await entry.size) };
    },

    async blur(filePath, info) {
      const entry = cache.get(filePath);
      if (entry?.version !== info.version) {
        return createBlur(filePath, info, diskCache);
      }
      entry.blur ??= remember(filePath, createBlur(filePath, info, diskCache));
      return entry.blur;
    },
  };
}

async function readSize(input: Buffer): Promise<{ width: number; height: number }> {
  const metadata = await sharp(input).metadata();
  const { width, height } = metadata.autoOrient ?? metadata;
  if (!width || !height) throw new Error("Could not read the image dimensions");
  return { width, height };
}

async function createBlur(
  filePath: string,
  info: ImageInfo,
  diskCache: DiskCache,
): Promise<BlurPlaceholder> {
  const cached = await diskCache.read(filePath, info.version, BLUR_CACHE_NAME);
  if (cached) {
    try {
      return JSON.parse(cached.toString()) as BlurPlaceholder;
    } catch {
      // Regenerate below.
    }
  }

  const landscape = info.width >= info.height;
  const blurWidth = landscape
    ? BLUR_SIZE
    : Math.max(Math.round((info.width / info.height) * BLUR_SIZE), 1);
  const blurHeight = landscape
    ? Math.max(Math.round((info.height / info.width) * BLUR_SIZE), 1)
    : BLUR_SIZE;

  const output = await sharp(await fs.readFile(filePath))
    .rotate()
    .resize(blurWidth, blurHeight, { fit: "fill" })
    .webp({ quality: BLUR_QUALITY })
    .toBuffer();

  const placeholder: BlurPlaceholder = {
    blurDataURL: `data:image/webp;base64,${output.toString("base64")}`,
    blurWidth,
    blurHeight,
  };
  await diskCache.write(filePath, info.version, BLUR_CACHE_NAME, JSON.stringify(placeholder));
  return placeholder;
}
