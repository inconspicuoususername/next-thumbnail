import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { isOutputFormat, type ResolvedConfig, toSrcKey } from "./config";

export type ThumbnailHandler = (req: Request) => Promise<Response>;

const textResponse = (message: string, status: number): Response =>
  new Response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });

function parseIntParam(value: string | null): number | undefined {
  if (value === null || !/^\d+$/.test(value)) return undefined;
  return Number(value);
}

export function snapUp(value: number, sorted: readonly number[]): number {
  return sorted.find((v) => v >= value) ?? sorted[sorted.length - 1]!;
}

export function snapNearest(value: number, sorted: readonly number[]): number {
  return sorted.reduce((best, v) =>
    Math.abs(v - value) < Math.abs(best - value) ? v : best,
  );
}

export function createHandler(config: ResolvedConfig): ThumbnailHandler {
  return async (req) => {
    const { searchParams } = new URL(req.url);
    const src = searchParams.get("src");

    if (!src) {
      return textResponse("Missing src param", 400);
    }

    const key = toSrcKey(src);
    if (!config.allowlist.has(key)) {
      return textResponse("src is not in the allowlist", 403);
    }

    const width = snapUp(
      parseIntParam(searchParams.get("w")) ?? config.defaultWidth,
      config.widths,
    );
    const quality = snapNearest(
      parseIntParam(searchParams.get("q")) ?? config.defaultQuality,
      config.qualities,
    );
    const formatParam = searchParams.get("f")?.toLowerCase();
    const format =
      formatParam && isOutputFormat(formatParam)
        ? formatParam
        : config.defaultFormat;

    let input: Buffer;
    try {
      input = await fs.readFile(path.join(config.root, key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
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
        headers: {
          "Content-Type": `image/${format}`,
          "Cache-Control": config.cacheControl,
        },
      });
    } catch (error) {
      console.error("Thumbnail generation failed", error);
      return textResponse("Thumbnail generation failed", 500);
    }
  };
}
