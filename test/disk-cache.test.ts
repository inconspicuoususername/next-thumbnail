import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createThumbnails } from "../src/server";
import type { ThumbnailConfig } from "../src/shared/config";

const sharpCalls = vi.hoisted(() => ({ count: 0 }));
vi.mock("sharp", async (importOriginal) => {
  const actual = (await importOriginal<typeof import("sharp")>()).default;
  const counted = (...args: Parameters<typeof actual>) => {
    sharpCalls.count++;
    return actual(...args);
  };
  return { default: Object.assign(counted, actual) };
});

let root: string;
let cacheDir: string;
let config: ThumbnailConfig;

const solid = (width: number, background: string) =>
  sharp({ create: { width, height: width, channels: 3, background } }).jpeg();

const request = (cfg: ThumbnailConfig, query: string) =>
  createThumbnails(cfg).handler(new Request(`http://localhost/api/thumb?${query}`));

const cachedFiles = async () =>
  (await fs.readdir(cacheDir, { recursive: true })).filter((file) =>
    file.endsWith(".webp"),
  );

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "thumb-disk-"));
  cacheDir = path.join(root, ".cache");
  await solid(800, "#3366cc").toFile(path.join(root, "a.jpg"));
  config = { root, cacheDir, allowlist: ["/a.jpg"] };
});

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("disk cache", () => {
  it("serves a generated thumbnail from disk after a restart", async () => {
    const first = await request(config, "src=/a.jpg&w=384");
    expect(first.status).toBe(200);
    await vi.waitFor(async () => expect(await cachedFiles()).toHaveLength(1));

    // Replace the cached file, then use a new instance: the response must come from disk.
    const [file] = await cachedFiles();
    await fs.writeFile(path.join(cacheDir, file!), "from disk");
    const second = await request(config, "src=/a.jpg&w=384");
    expect(second.status).toBe(200);
    expect(await second.text()).toBe("from disk");
    expect(second.headers.get("ETag")).toBe(first.headers.get("ETag"));
  });

  it("removes thumbnails of older versions when the source changes", async () => {
    await request(config, "src=/a.jpg&w=640");
    await vi.waitFor(async () => expect(await cachedFiles()).toHaveLength(2));
    const before = await cachedFiles();

    await solid(900, "#cc3366").toFile(path.join(root, "a.jpg"));
    const res = await request(config, "src=/a.jpg&w=384");
    expect(res.status).toBe(200);
    expect((await sharp(Buffer.from(await res.arrayBuffer())).metadata()).width).toBe(384);

    await vi.waitFor(async () => {
      const after = await cachedFiles();
      expect(after).toHaveLength(1);
      expect(before).not.toContain(after[0]);
    });
  });

  it("keeps serving when the cache directory isn't writable, and warns once", async () => {
    const blocker = path.join(root, "not-a-dir");
    await fs.writeFile(blocker, "");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const thumbs = createThumbnails({ ...config, cacheDir: blocker });

    for (const w of [32, 48]) {
      const res = await thumbs.handler(
        new Request(`http://localhost/api/thumb?src=/a.jpg&w=${w}`),
      );
      expect(res.status).toBe(200);
    }
    await vi.waitFor(() => expect(warn).toHaveBeenCalledTimes(1));
    expect(warn.mock.calls[0]![0]).toMatch(/disk cache/);
  });

  it("shares one render between concurrent requests for the same output", async () => {
    const thumbs = createThumbnails({ ...config, cacheDir: false });
    sharpCalls.count = 0;
    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        thumbs.handler(new Request("http://localhost/api/thumb?src=/a.jpg&w=96")),
      ),
    );
    const bodies = await Promise.all(responses.map((res) => res.arrayBuffer()));
    expect(responses.every((res) => res.status === 200)).toBe(true);
    expect(new Set(bodies.map((body) => Buffer.from(body).toString("base64"))).size).toBe(1);
    expect(sharpCalls.count).toBe(1);
  });
});
