import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createThumbnails, type ThumbnailsServer } from "../src/server";
import { DEFAULT_ROUTE } from "../src/shared/config";

let root: string;
let thumbs: ThumbnailsServer;

const get = (query: string, headers?: HeadersInit) =>
  thumbs.handler(
    new Request(`http://localhost${DEFAULT_ROUTE}?${query}`, { headers }),
  );

async function imageMeta(res: Response) {
  return sharp(Buffer.from(await res.arrayBuffer())).metadata();
}

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "thumb-test-"));
  await fs.mkdir(path.join(root, "images"));

  const solid = (width: number, height: number) =>
    sharp({
      create: { width, height, channels: 3, background: "#3366cc" },
    });

  await solid(3000, 2000).jpeg().toFile(path.join(root, "images/big.jpg"));
  await solid(500, 300).png().toFile(path.join(root, "images/small.png"));
  // EXIF orientation 6 = rotated 90° clockwise, so the displayed image is 2000x3000
  await solid(3000, 2000)
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toFile(path.join(root, "images/rotated.jpg"));
  await fs.writeFile(path.join(root, "images/broken.jpg"), "not an image");
  await fs.writeFile(path.join(root, "secret.txt"), "secret");

  thumbs = createThumbnails({
    cacheDir: false,
    root,
    allowlist: [
      "/images/big.jpg",
      "images/small.png", // no leading slash on purpose
      "/images/rotated.jpg",
      "/images/broken.jpg",
      "/images/missing.jpg",
    ],
  });
});

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe("request validation", () => {
  it("rejects a missing or empty src", async () => {
    expect((await get("")).status).toBe(400);
    expect((await get("src=")).status).toBe(400);
  });

  it("rejects paths not in the allowlist", async () => {
    expect((await get("src=/images/other.jpg")).status).toBe(403);
  });

  it("rejects path traversal", async () => {
    for (const src of [
      "/images/../secret.txt",
      "../secret.txt",
      "/../../etc/passwd",
      "/images/%2e%2e/secret.txt",
    ]) {
      expect((await get(`src=${src}`)).status, src).toBe(403);
    }
  });

  it("matches allowlist entries regardless of leading slash or redundant segments", async () => {
    expect((await get("src=images/big.jpg")).status).toBe(200);
    expect((await get("src=/images/small.png")).status).toBe(200);
    expect((await get("src=/images/./x/../big.jpg")).status).toBe(200);
  });
});

describe("output", () => {
  it("uses defaults: webp, width 1200", async () => {
    const res = await get("src=/images/big.jpg");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/webp");
    const meta = await imageMeta(res);
    expect(meta.format).toBe("webp");
    expect(meta.width).toBe(1200);
  });

  it("rounds width up to the next allowed width", async () => {
    expect(
      (await imageMeta(await get("src=/images/big.jpg&w=700"))).width,
    ).toBe(750);
    expect((await imageMeta(await get("src=/images/big.jpg&w=1"))).width).toBe(
      32,
    );
  });

  it("caps width at the largest allowed width", async () => {
    // The source is 3000px, narrower than the largest width, so the cap shows in the ETag.
    const res = await get("src=/images/big.jpg&w=9999");
    expect(res.headers.get("etag")).toContain("-w3840-");
    expect((await imageMeta(res)).width).toBe(3000);
  });

  it("falls back to the default width for invalid values", async () => {
    for (const w of ["abc", "", "-5", "12px", "1.5"]) {
      const meta = await imageMeta(await get(`src=/images/big.jpg&w=${w}`));
      expect(meta.width, `w=${w}`).toBe(1200);
    }
  });

  it("does not enlarge small images", async () => {
    expect(
      (await imageMeta(await get("src=/images/small.png&w=2400"))).width,
    ).toBe(500);
  });

  it("outputs jpeg when asked, case-insensitively", async () => {
    const res = await get("src=/images/big.jpg&f=JPEG");
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect((await imageMeta(res)).format).toBe("jpeg");
  });

  it("falls back to the default format for unsupported values", async () => {
    const res = await get("src=/images/big.jpg&f=gif");
    expect(res.headers.get("content-type")).toBe("image/webp");
  });

  it("applies EXIF orientation", async () => {
    const meta = await imageMeta(await get("src=/images/rotated.jpg&w=640"));
    expect(meta.width).toBe(640);
    expect(meta.height).toBe(960);
  });
});

describe("errors", () => {
  it("returns 404 when an allowlisted file does not exist", async () => {
    expect((await get("src=/images/missing.jpg")).status).toBe(404);
  });

  it("returns 500 when the file is not a valid image", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await get("src=/images/broken.jpg")).status).toBe(500);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("config", () => {
  it("applies custom widths, qualities, format and cache-control", async () => {
    const { handler: custom } = createThumbnails({
      cacheDir: false,
      root,
      allowlist: ["/images/big.jpg"],
      widths: [100, 200],
      qualities: [50],
      defaultWidth: 150,
      defaultFormat: "jpeg",
      cacheControl: { unversioned: "public, max-age=60" },
    });
    const res = await custom(
      new Request("http://localhost/?src=/images/big.jpg"),
    );
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect(res.headers.get("cache-control")).toBe("public, max-age=60");
    expect((await imageMeta(res)).width).toBe(200);
  });

  it("throws on invalid config", () => {
    expect(() => createThumbnails({ allowlist: [], widths: [] })).toThrow();
    expect(() => createThumbnails({ allowlist: [], widths: [0] })).toThrow();
    expect(() => createThumbnails({ allowlist: [], widths: [1.5] })).toThrow();
    expect(() =>
      createThumbnails({ allowlist: [], qualities: [101] }),
    ).toThrow();
    expect(() =>
      createThumbnails({ allowlist: [], defaultWidth: Number.NaN }),
    ).toThrow();
    expect(() =>
      // @ts-expect-error invalid format from untyped callers
      createThumbnails({ allowlist: [], defaultFormat: "gif" }),
    ).toThrow();
    expect(() =>
      createThumbnails({ allowlist: [], routePath: "thumb" }),
    ).toThrow();
  });
});
