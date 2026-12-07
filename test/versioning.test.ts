import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createThumbnails, type ThumbnailsServer } from "../src/server";
import { DEFAULT_ROUTE } from "../src/shared/config";

let root: string;
let thumbs: ThumbnailsServer;

const IMMUTABLE = "public, max-age=31536000, immutable";
const UNVERSIONED = "public, max-age=3600, stale-while-revalidate=86400";

const writeImage = (file: string, width: number, color: string) =>
  sharp({ create: { width, height: 400, channels: 3, background: color } })
    .jpeg()
    .toFile(path.join(root, file));

const fetchUrl = (url: string, headers?: HeadersInit) =>
  thumbs.handler(new Request(`http://localhost${url}`, { headers }));

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "thumb-version-test-"));
  await fs.mkdir(path.join(root, "img"));
  await writeImage("img/a.jpg", 2000, "#cc3333");
  await writeImage("img/with space.jpg", 800, "#33cc33");
  await writeImage("img/replaced.jpg", 2000, "#3333cc");
  await fs.writeFile(path.join(root, "img/broken.jpg"), "not an image");

  thumbs = createThumbnails({
    cacheDir: false,
    root,
    allowlist: [
      "/img/a.jpg",
      "/img/with space.jpg",
      "/img/replaced.jpg",
      "/img/broken.jpg",
      "/img/missing.jpg",
    ],
  });
});

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe("url()", () => {
  it("builds a canonical, versioned URL with snapped params", async () => {
    const url = await thumbs.url("img/a.jpg", { width: 700, quality: 72 });
    expect(url).toMatch(
      /^\/api\/thumb\?src=\/img\/a\.jpg&w=750&q=70&f=webp&v=[0-9a-f]{12}$/,
    );
  });

  it("returns the same URL for equivalent requests", async () => {
    expect(await thumbs.url("/img/a.jpg", { width: 829 })).toBe(
      await thumbs.url("img/./a.jpg", { width: 1080 }),
    );
  });

  it("encodes the src", async () => {
    const url = await thumbs.url("/img/with space.jpg");
    expect(url).toContain("src=/img/with%20space.jpg&");
    expect((await fetchUrl(url)).status).toBe(200);
  });

  it("uses routePath", async () => {
    const custom = createThumbnails({
      cacheDir: false,
      root,
      allowlist: ["/img/a.jpg"],
      routePath: "/api/img",
    });
    expect(await custom.url("/img/a.jpg")).toMatch(/^\/api\/img\?src=/);
  });

  it("throws for paths outside the allowlist", async () => {
    await expect(thumbs.url("/img/other.jpg")).rejects.toThrow(/allowlist/);
  });

  it("throws for allowlisted files that don't exist", async () => {
    await expect(thumbs.url("/img/missing.jpg")).rejects.toThrow(
      /missing\.jpg/,
    );
  });

  it("throws for invalid options", async () => {
    await expect(thumbs.url("/img/a.jpg", { width: 0 })).rejects.toThrow();
    await expect(thumbs.url("/img/a.jpg", { quality: 1.5 })).rejects.toThrow();
  });
});

describe("cache-control", () => {
  it("is immutable when v matches", async () => {
    const res = await fetchUrl(await thumbs.url("/img/a.jpg"));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(IMMUTABLE);
  });

  it("uses the unversioned policy without v", async () => {
    const res = await fetchUrl(`${DEFAULT_ROUTE}?src=/img/a.jpg`);
    expect(res.headers.get("cache-control")).toBe(UNVERSIONED);
  });

  it("is no-cache when v doesn't match, but still serves the image", async () => {
    const res = await fetchUrl(
      `${DEFAULT_ROUTE}?src=/img/a.jpg&v=000000000000`,
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, no-cache");
  });

  it("can be configured", async () => {
    const custom = createThumbnails({
      cacheDir: false,
      root,
      allowlist: ["/img/a.jpg"],
      cacheControl: { versioned: "public, max-age=10" },
    });
    const res = await custom.handler(
      new Request(`http://localhost${await custom.url("/img/a.jpg")}`),
    );
    expect(res.headers.get("cache-control")).toBe("public, max-age=10");
    const unversioned = await custom.handler(
      new Request(`http://localhost${DEFAULT_ROUTE}?src=/img/a.jpg`),
    );
    expect(unversioned.headers.get("cache-control")).toBe(UNVERSIONED);
  });
});

describe("etag", () => {
  it("differs per output and matches the version", async () => {
    const url = await thumbs.url("/img/a.jpg", { width: 640 });
    const version = new URL(url, "http://x").searchParams.get("v");
    const a = (await fetchUrl(url)).headers.get("etag");
    const b = (await fetchUrl(url.replace("f=webp", "f=jpeg"))).headers.get(
      "etag",
    );
    expect(a).toBe(`"${version}-w640-q70-webp"`);
    expect(b).not.toBe(a);
  });

  it("returns 304 for a matching If-None-Match, with cache headers", async () => {
    const url = await thumbs.url("/img/a.jpg");
    const etag = (await fetchUrl(url)).headers.get("etag")!;

    for (const ifNoneMatch of [etag, `W/${etag}`, `"other", ${etag}`, "*"]) {
      const res = await fetchUrl(url, { "If-None-Match": ifNoneMatch });
      expect(res.status, ifNoneMatch).toBe(304);
      expect(res.headers.get("etag")).toBe(etag);
      expect(res.headers.get("cache-control")).toBe(IMMUTABLE);
      expect(await res.text()).toBe("");
    }
  });

  it("returns 200 for a non-matching If-None-Match", async () => {
    const res = await fetchUrl(await thumbs.url("/img/a.jpg"), {
      "If-None-Match": '"stale"',
    });
    expect(res.status).toBe(200);
  });

  it("answers 304 without running sharp", async () => {
    // broken.jpg makes sharp throw, so a 304 proves sharp wasn't called.
    const url = await thumbs.url("/img/broken.jpg");
    const version = new URL(url, "http://x").searchParams.get("v");
    const res = await fetchUrl(url, {
      "If-None-Match": `"${version}-w1200-q70-webp"`,
    });
    expect(res.status).toBe(304);

    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await fetchUrl(url)).status).toBe(500);
    spy.mockRestore();
  });
});

describe("replacing a file in place", () => {
  it("changes the version, so old URLs stop being immutable", async () => {
    const oldUrl = await thumbs.url("/img/replaced.jpg");
    const oldEtag = (await fetchUrl(oldUrl)).headers.get("etag")!;

    await writeImage("img/replaced.jpg", 1000, "#999999");

    const newUrl = await thumbs.url("/img/replaced.jpg");
    expect(newUrl).not.toBe(oldUrl);

    const fresh = await fetchUrl(newUrl);
    expect(fresh.headers.get("cache-control")).toBe(IMMUTABLE);
    expect(
      (await sharp(Buffer.from(await fresh.arrayBuffer())).metadata()).width,
    ).toBe(1000);

    // A client holding the old URL and ETag gets the new image, marked no-cache.
    const stale = await fetchUrl(oldUrl, { "If-None-Match": oldEtag });
    expect(stale.status).toBe(200);
    expect(stale.headers.get("cache-control")).toBe("public, no-cache");
  });
});
