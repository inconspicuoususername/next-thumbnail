import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { ThumbnailImage } from "../src/image";
import { createThumbnails } from "../src/server";
import { createThumbnailComponent } from "../src/server-image";

const decode = (html: string) => html.replaceAll("&amp;", "&");

describe("ThumbnailImage", () => {
  it("builds a srcset through the thumbnail route", () => {
    const html = decode(
      renderToStaticMarkup(
        <ThumbnailImage
          src="/api/thumb?src=/a.jpg&w=1200&q=70&f=webp&v=abc"
          alt=""
          width={320}
          height={240}
        />,
      ),
    );
    expect(html).toContain(
      'srcSet="/api/thumb?src=/a.jpg&w=384&q=70&f=webp&v=abc 1x, /api/thumb?src=/a.jpg&w=640&q=70&f=webp&v=abc 2x"',
    );
  });

  it("uses the config for plain paths", () => {
    const html = decode(
      renderToStaticMarkup(
        <ThumbnailImage
          src="/a.jpg"
          alt=""
          width={320}
          height={240}
          config={{ routePath: "/img/thumb", widths: [400, 800] }}
        />,
      ),
    );
    expect(html).toContain("/img/thumb?src=/a.jpg&w=400&q=70&f=webp 1x");
    expect(html).toContain("/img/thumb?src=/a.jpg&w=800&q=70&f=webp 2x");
  });
});

describe("server Thumbnail", () => {
  let root: string;

  beforeAll(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "thumb-image-"));
    await sharp({
      create: { width: 100, height: 100, channels: 3, background: "#888" },
    })
      .jpeg()
      .toFile(path.join(root, "a.jpg"));
  });

  afterAll(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it("renders ThumbnailImage with a versioned src and the server's URL config", async () => {
    const thumbnails = createThumbnails({
      root,
      routePath: "/img/thumb",
      allowlist: ["/a.jpg"],
    });
    const Thumbnail = createThumbnailComponent(thumbnails);

    const element = await Thumbnail({ src: "a.jpg", alt: "", width: 320, height: 240 });
    expect(element.type).toBe(ThumbnailImage);
    expect(element.props).toMatchObject({
      src: await thumbnails.url("/a.jpg"),
      config: thumbnails.urlConfig,
      width: 320,
    });

    const html = decode(renderToStaticMarkup(element));
    expect(html).toMatch(/\/img\/thumb\?src=\/a\.jpg&w=384&q=70&f=webp&v=[0-9a-f]{12} 1x/);
  });

  it("rejects paths outside the allowlist", async () => {
    const Thumbnail = createThumbnailComponent(
      createThumbnails({ root, allowlist: [] }),
    );
    await expect(Thumbnail({ src: "/a.jpg", alt: "" })).rejects.toThrow(/allowlist/);
  });
});
