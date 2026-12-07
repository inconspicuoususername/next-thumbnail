import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createClientUrlBuilder,
  createThumbnailLoader,
  DEFAULT_WIDTHS,
  unversionedUrl,
} from "../src/client";
import { type ThumbnailUrlConfig } from "../src/index";
import { createThumbnails } from "../src/server";

let root: string;

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "thumb-client-"));
  await fs.mkdir(path.join(root, "img"));
  await sharp({
    create: { width: 100, height: 100, channels: 3, background: "#888" },
  })
    .jpeg()
    .toFile(path.join(root, "img/with space.jpg"));
});

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

describe("client url builder", () => {
  it("matches url() without v for the same config", async () => {
    const urlConfig: ThumbnailUrlConfig = {
      routePath: "/img/thumb",
      widths: [800, 200, 400],
      qualities: [60, 80],
    };
    const server = createThumbnails({
      ...urlConfig,
      root,
      allowlist: ["/img/with space.jpg"],
    });
    const client = createClientUrlBuilder(urlConfig);

    for (const options of [
      {},
      { width: 1 },
      { width: 300, quality: 75 },
      { width: 9000, format: "jpeg" as const },
    ]) {
      const versioned = await server.url("img/with space.jpg", options);
      expect(client("img/with space.jpg", options)).toBe(
        versioned.replace(/&v=[0-9a-f]+$/, ""),
      );
    }
  });

  it("snaps against unsorted widths", () => {
    const url = createClientUrlBuilder({ widths: [1200, 320] });
    expect(url("/a.jpg", { width: 100 })).toContain("w=320");
  });

  it("uses the defaults for unversionedUrl", () => {
    expect(unversionedUrl("a.jpg")).toBe(
      "/api/thumb?src=/a.jpg&w=1200&q=70&f=webp",
    );
  });

  it("throws for invalid options and config", () => {
    expect(() => unversionedUrl("/a.jpg", { width: 0 })).toThrow();
    expect(() => unversionedUrl("/a.jpg", { quality: 101 })).toThrow();
    expect(() => createClientUrlBuilder({ widths: [] })).toThrow();
    expect(() => createClientUrlBuilder({ defaultQuality: 500 })).toThrow();
  });
});

describe("thumbnail loader", () => {
  const urlConfig: ThumbnailUrlConfig = {
    routePath: "/img/thumb",
  };

  it("replaces only the width of a url() URL", async () => {
    const server = createThumbnails({
      ...urlConfig,
      root,
      allowlist: ["/img/with space.jpg"],
    });
    const loader = createThumbnailLoader(urlConfig);
    const src = await server.url("/img/with space.jpg", { format: "jpeg" });

    for (const width of DEFAULT_WIDTHS) {
      expect(loader({ src, width })).toBe(
        await server.url("/img/with space.jpg", { width, format: "jpeg" }),
      );
    }
  });

  it("keeps the route of a url() URL even without config", () => {
    const loader = createThumbnailLoader();
    expect(
      loader({ src: "/img/thumb?src=/a.jpg&w=1200&q=70&f=jpeg&v=abc", width: 640 }),
    ).toBe("/img/thumb?src=/a.jpg&w=640&q=70&f=jpeg&v=abc");
  });

  it("lets the quality prop override q", () => {
    const loader = createThumbnailLoader();
    expect(
      loader({ src: "/api/thumb?src=/a.jpg&q=70&v=abc", width: 640, quality: 90 }),
    ).toBe("/api/thumb?src=/a.jpg&w=640&q=90&f=webp&v=abc");
  });

  it("builds unversioned URLs from plain paths", () => {
    const loader = createThumbnailLoader(urlConfig);
    expect(loader({ src: "img/with space.jpg", width: 750 })).toBe(
      createClientUrlBuilder(urlConfig)("img/with space.jpg", { width: 750 }),
    );
  });
});
