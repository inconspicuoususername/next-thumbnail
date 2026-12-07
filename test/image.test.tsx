import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createThumbnail as createClientThumbnail } from "../src/image/client";
import { createThumbnail as createServerThumbnail } from "../src/image/server";
import { ThumbnailImage } from "../src/image/thumbnail-image";
import type { ThumbnailProps } from "../src/image/types";
import { createThumbnails } from "../src/server";
import type { ThumbnailConfig } from "../src/shared/config";

const decode = (html: string) => html.replaceAll("&amp;", "&");

let root: string;
let cacheDir: string;
let config: ThumbnailConfig;

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "thumb-image-"));
  cacheDir = path.join(root, ".cache");
  const solid = (width: number, height: number) =>
    sharp({ create: { width, height, channels: 3, background: "#3366cc" } });
  await solid(400, 300).jpeg().toFile(path.join(root, "a.jpg"));
  // EXIF orientation 6: stored as 300x200, displayed as 200x300
  await solid(300, 200)
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toFile(path.join(root, "rotated.jpg"));
  config = { root, cacheDir, allowlist: ["/a.jpg", "/rotated.jpg"] };
});

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("server Thumbnail", () => {
  const render = async (props: ThumbnailProps, cfg = config) => {
    const Thumbnail = createServerThumbnail(cfg);
    const element = (await Thumbnail(props)) as ReactElement<Record<string, any>>;
    return { element, html: decode(renderToStaticMarkup(element)) };
  };

  it("renders ThumbnailImage with a versioned URL and the intrinsic size", async () => {
    const { element, html } = await render({ src: "a.jpg", alt: "" });
    const url = await createThumbnails(config).url("/a.jpg");

    expect(element.type).toBe(ThumbnailImage);
    expect(element.props.src).toEqual({ src: url, width: 400, height: 300 });
    expect(html).toContain('width="400" height="300"');
    const version = new URL(url, "http://x").searchParams.get("v");
    expect(html).toContain(`/api/thumb?src=/a.jpg&w=640&q=70&f=webp&v=${version} 1x`);
  });

  it("passes only the URL config to the client", async () => {
    const { element } = await render({ src: "/a.jpg", alt: "" });
    expect(Object.keys(element.props.config).sort()).toEqual(
      ["defaultFormat", "defaultQuality", "defaultWidth", "qualities", "routePath", "widths"],
    );
  });

  it("infers the missing dimension like a static import", async () => {
    expect((await render({ src: "/a.jpg", alt: "", width: 200 })).html).toContain(
      'width="200" height="150"',
    );
    expect((await render({ src: "/a.jpg", alt: "", height: 150 })).html).toContain(
      'width="200" height="150"',
    );
  });

  it("leaves the size to CSS with fill", async () => {
    const { html } = await render({ src: "/a.jpg", alt: "", fill: true, sizes: "50vw" });
    expect(html).not.toContain("width=");
    expect(html).toContain("position:absolute");
  });

  it("uses the size after EXIF orientation", async () => {
    expect((await render({ src: "/rotated.jpg", alt: "" })).html).toContain(
      'width="200" height="300"',
    );
  });

  it("only generates a blur placeholder when asked for one", async () => {
    const plain = await render({ src: "/a.jpg", alt: "" });
    expect(plain.element.props.src.blurDataURL).toBeUndefined();

    const blurred = await render({ src: "/a.jpg", alt: "", placeholder: "blur" });
    expect(blurred.element.props.src).toMatchObject({
      blurDataURL: expect.stringMatching(/^data:image\/webp;base64,/),
      blurWidth: 8,
      blurHeight: 6,
    });
    expect(blurred.html).toContain("background-image:url(");
    expect(blurred.html).toContain("data:image/webp;base64,");
  });

  it("stores the blur placeholder in the disk cache", async () => {
    const { element } = await render({ src: "/a.jpg", alt: "", placeholder: "blur" });
    const version = new URL(element.props.src.src, "http://x").searchParams.get("v");

    const files = await fs.readdir(cacheDir, { recursive: true });
    const blurFile = files.find((file) => file.endsWith(`${version}-blur.json`));
    expect(blurFile).toBeDefined();

    // A new instance (like after a restart) reads it instead of generating it.
    const marker = { blurDataURL: "data:image/webp;base64,AAAA", blurWidth: 8, blurHeight: 6 };
    await fs.writeFile(path.join(cacheDir, blurFile!), JSON.stringify(marker));
    const again = await render({ src: "/a.jpg", alt: "", placeholder: "blur" });
    expect(again.element.props.src).toMatchObject(marker);
  });

  it("keeps a blurDataURL that was passed in", async () => {
    const { element } = await render(
      { src: "/a.jpg", alt: "", placeholder: "blur", blurDataURL: "data:image/png;base64,BBBB" },
      { ...config, cacheDir: false },
    );
    expect(element.props.src.blurDataURL).toBeUndefined();
    expect(element.props.blurDataURL).toBe("data:image/png;base64,BBBB");
  });

  it("rejects paths outside the allowlist", async () => {
    await expect(render({ src: "/other.jpg", alt: "" })).rejects.toThrow(/allowlist/);
  });

  it("explains a missing file", async () => {
    await expect(
      render({ src: "/gone.jpg", alt: "" }, { ...config, allowlist: ["/gone.jpg"] }),
    ).rejects.toThrow(/Could not read thumbnail source/);
  });
});

describe("client Thumbnail", () => {
  const Thumbnail = createClientThumbnail({
    allowlist: ["/a.jpg"],
    routePath: "/img/thumb",
    widths: [400, 800],
  });
  const render = (props: ThumbnailProps) =>
    decode(renderToStaticMarkup(Thumbnail(props) as ReactElement));

  it("builds an unversioned srcset from the plain path", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const html = render({ src: "/a.jpg", alt: "", width: 320, height: 240 });
    expect(html).toContain("/img/thumb?src=/a.jpg&w=400&q=70&f=webp 1x");
    expect(html).toContain("/img/thumb?src=/a.jpg&w=800&q=70&f=webp 2x");
  });

  it("keeps the route and version of a url() result", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const html = render({
      src: "/api/thumb?src=/b.jpg&w=1200&q=70&f=webp&v=abc",
      alt: "",
      width: 320,
      height: 240,
    });
    expect(html).toContain("/api/thumb?src=/b.jpg&w=400&q=70&f=webp&v=abc 1x");
    expect(warn).not.toHaveBeenCalled();
  });

  it("warns once per unversioned src in development", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    render({ src: "/warn-once.jpg", alt: "", width: 10, height: 10 });
    render({ src: "/warn-once.jpg", alt: "", width: 10, height: 10 });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toContain('src="/warn-once.jpg"');
  });

  it("doesn't warn in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    render({ src: "/production.jpg", alt: "", width: 10, height: 10 });
    expect(warn).not.toHaveBeenCalled();
  });
});
