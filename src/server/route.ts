import fs from "node:fs/promises";
import sharp from "sharp";
import type { OutputFormat } from "../shared/config";
import { resolveParams } from "../shared/params";
import { resolveSource, type ResolvedConfig } from "./config";
import type { DiskCache } from "./disk-cache";
import type { VersionedFile, VersionStore } from "./version";

export type ThumbnailHandler = (req: Request) => Promise<Response>;

/** `v` doesn't match the current file: an outdated page, or a deploy in progress. Don't let caches keep it. */
const MISMATCHED_CACHE_CONTROL = "public, no-cache";

const textResponse = (message: string, status: number): Response =>
  new Response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });

function parseIntParam(value: string | null): number | undefined {
  if (value === null || !/^\d+$/.test(value)) return undefined;
  return Number(value);
}

function matchesEtag(ifNoneMatch: string | null, etag: string): boolean {
  if (!ifNoneMatch) return false;
  if (ifNoneMatch.trim() === "*") return true;
  return ifNoneMatch
    .split(",")
    .some((tag) => tag.trim().replace(/^W\//, "") === etag);
}

const isNotFound = (error: unknown): boolean =>
  (error as NodeJS.ErrnoException).code === "ENOENT";

export function createHandler(
  config: ResolvedConfig,
  versions: VersionStore,
  diskCache: DiskCache,
): ThumbnailHandler {
  // Concurrent requests for the same output share one sharp run.
  const pending = new Map<string, Promise<Buffer>>();

  async function render(
    filePath: string,
    file: VersionedFile,
    params: { width: number; quality: number; format: OutputFormat },
  ): Promise<Buffer> {
    const name = `w${params.width}-q${params.quality}.${params.format}`;
    const cached = await diskCache.read(filePath, file.version, name);
    if (cached) return cached;

    const input = file.buffer ?? (await fs.readFile(filePath));
    const output = await sharp(input)
      .rotate() // apply EXIF orientation
      .resize({ width: params.width, withoutEnlargement: true })
      .toFormat(params.format, { quality: params.quality })
      .toBuffer();
    void diskCache.write(filePath, file.version, name, output);
    return output;
  }

  return async (req) => {
    const { searchParams } = new URL(req.url);
    const src = searchParams.get("src");

    if (!src) {
      return textResponse("Missing src param", 400);
    }

    const source = resolveSource(config, src);
    if (!source) {
      return textResponse("src is not in the allowlist", 403);
    }
    const { filePath } = source;

    const { width, quality, format } = resolveParams(config, {
      width: parseIntParam(searchParams.get("w")),
      quality: parseIntParam(searchParams.get("q")),
      format: searchParams.get("f") ?? undefined,
    });

    let file: VersionedFile;
    let headers: Record<string, string>;
    try {
      file = await versions.get(filePath);
      const requestedVersion = searchParams.get("v");
      const etag = `"${file.version}-w${width}-q${quality}-${format}"`;
      headers = {
        ETag: etag,
        "Cache-Control":
          requestedVersion === null
            ? config.cacheControl.unversioned
            : requestedVersion === file.version
              ? config.cacheControl.versioned
              : MISMATCHED_CACHE_CONTROL,
      };

      if (matchesEtag(req.headers.get("if-none-match"), etag)) {
        return new Response(null, { status: 304, headers });
      }
    } catch (error) {
      if (isNotFound(error)) {
        return textResponse("Image not found", 404);
      }
      console.error("Thumbnail source read failed", error);
      return textResponse("Thumbnail generation failed", 500);
    }

    const outputKey = `${filePath}:${headers.ETag}`;
    let output = pending.get(outputKey);
    if (!output) {
      output = render(filePath, file, { width, quality, format }).finally(() =>
        pending.delete(outputKey),
      );
      pending.set(outputKey, output);
    }

    try {
      return new Response(new Uint8Array(await output), {
        status: 200,
        headers: { ...headers, "Content-Type": `image/${format}` },
      });
    } catch (error) {
      if (isNotFound(error)) {
        return textResponse("Image not found", 404);
      }
      console.error("Thumbnail generation failed", error);
      return textResponse("Thumbnail generation failed", 500);
    }
  };
}
