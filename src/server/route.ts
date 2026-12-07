import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { resolveParams } from "../shared/params";
import type { VersionStore } from "./version";
import type { ThumbnailServerConfigResolved } from "./config";
import { normalizePath } from "../shared/url";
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
  config: ThumbnailServerConfigResolved,
  versions: VersionStore,
): ThumbnailHandler {
  return async (req) => {
    const { searchParams } = new URL(req.url);
    const src = searchParams.get("src");

    if (!src) {
      return textResponse("Missing src param", 400);
    }

    const key = normalizePath(src);
    if (!config.allowlist.has(key)) {
      return textResponse("src is not in the allowlist", 403);
    }

    const { width, quality, format } = resolveParams(config, {
      width: parseIntParam(searchParams.get("w")),
      quality: parseIntParam(searchParams.get("q")),
      format: searchParams.get("f") ?? undefined,
    });
    const filePath = path.join(config.root, key);

    let input: Buffer;
    let headers: Record<string, string>;
    try {
      const file = await versions.get(filePath);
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

      input = file.buffer ?? (await fs.readFile(filePath));
    } catch (error) {
      if (isNotFound(error)) {
        return textResponse("Image not found", 404);
      }
      console.error("Thumbnail source read failed", error);
      return textResponse("Thumbnail generation failed", 500);
    }

    try {
      const output = await sharp(input)
        .rotate() // apply EXIF orientation
        .resize({ width, withoutEnlargement: true })
        .toFormat(format, { quality })
        .toBuffer();

      return new Response(new Uint8Array(output), {
        status: 200,
        headers: { ...headers, "Content-Type": `image/${format}` },
      });
    } catch (error) {
      console.error("Thumbnail generation failed", error);
      return textResponse("Thumbnail generation failed", 500);
    }
  };
}
