# next-thumbnail

A route handler that serves resized versions of images from `public/`, using [sharp](https://sharp.pixelplumbing.com/). Only images on an explicit allowlist are served.

It takes a Web `Request` and returns a `Response`, so it works as a Next.js App Router route handler. It also works in any other Node runtime that uses those types.

## Install

```sh
# replace pnpm with your preferred package manager
pnpm add next-thumbnail sharp
```

`sharp` is a peer dependency. Recent Next.js versions already install it as an optional dependency, but listing it yourself pins the version.

## Usage

Create the thumbnails once, in a module that the route and your pages both import:

```ts
// lib/thumbnails.ts
import "server-only";
import { createThumbnails } from "next-thumbnail/server";

export const thumbnails = createThumbnails({
  allowlist: ["/portfolio/cover.jpg", "/portfolio/detail.png"],
});
```

```ts
// app/api/thumb/route.ts
import { thumbnails } from "@/lib/thumbnails";

export const runtime = "nodejs"; // sharp and fs don't run on the Edge runtime
export const GET = thumbnails.handler;
```

`import "server-only"` turns an accidental import from a client component into a clear build error. Without it, the build fails with confusing `Can't resolve 'fs'` / `'child_process'` errors from sharp if `thumbnails` is included into a client component. Next.js 16.5 resolved `server-only` with both Turbopack and webpack, while on other setups you may need to run `pnpm add server-only`.

Build image URLs with `thumbnails.url()`, in server components only:

```tsx
// app/page.tsx
import { thumbnails } from "@/lib/thumbnails";

export default async function Page() {
  const src = await thumbnails.url("/portfolio/cover.jpg", { width: 640 });
  // -> /api/thumb?src=/portfolio/cover.jpg&w=640&q=70&f=webp&v=489b8b6dd620
  return <img src={src} alt="" />;
}
```

`url()` adds `v`, a short hash of the source file's contents, and snaps the width and quality the same way the handler does. Each output therefore has exactly one URL, and that URL changes when the file changes. The URL can be cached as `immutable`. See [Caching](#caching).

The page above is static, so `url()` runs once during `next build` and the version is baked into the HTML.

**There are some additional things you may need to do depending on your setup. See [Deployment](#deployment).**

### Dynamic pages

Pages rendered per request use `url()` the same way. In this example, `/projects/[slug]` has no `generateStaticParams`, so it's rendered on demand:

```tsx
// app/projects/[slug]/page.tsx
import { notFound } from "next/navigation";
import { thumbnails } from "@/lib/thumbnails";
import { getProject } from "@/lib/projects";

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const project = await getProject(slug);
  if (!project) notFound();

  const cover = await thumbnails.url(project.cover, { width: 1920 });
  return <img src={cover} alt={project.title} />;
}
```

Here `url()` runs on every render. Hashes are kept in memory per file (by mtime and size), so after the first call it costs one `stat` call. The page needs the image files at runtime, so include them in its trace. See [Deployment](#deployment-include-the-images-in-the-server-bundle).

If you add `generateStaticParams`, the pages are built ahead of time and `url()` runs at build time, as on a static page.

### Client components

`url()` reads files, so client components can't call it. Build the URLs in a server component and pass them down as props:

```tsx
// app/gallery/page.tsx (server component)
import { thumbnails } from "@/lib/thumbnails";
import { Gallery } from "./gallery";

const images = ["/portfolio/cover.jpg", "/portfolio/detail.png"];

export default async function GalleryPage() {
  const items = await Promise.all(
    images.map(async (src) => ({
      thumb: await thumbnails.url(src, { width: 384 }),
      full: await thumbnails.url(src, { width: 1920 }),
    })),
  );
  return <Gallery items={items} />;
}
```

```tsx
// app/gallery/gallery.tsx
"use client";

import { useState } from "react";

export function Gallery({
  items,
}: {
  items: { thumb: string; full: string }[];
}) {
  const [selected, setSelected] = useState<string | null>(null);

  return (
    <>
      <div>
        {items.map((item) => (
          <button key={item.full} onClick={() => setSelected(item.full)}>
            <img src={item.thumb} alt="" />
          </button>
        ))}
      </div>
      {selected && (
        <img src={selected} alt="" onClick={() => setSelected(null)} />
      )}
    </>
  );
}
```

The URLs are plain strings, so you can pass them through any number of client components.

### Building URLs on the client

If a client component needs to build URLs itself, use `createClientUrlBuilder` from `next-thumbnail/client`. It doesn't use Node, so it can be bundled for the browser. It can't read the files, so its URLs have no `v` and get the shorter `cacheControl.unversioned` lifetime. See [Caching](#caching).

Put the URL settings in a module that both sides import, so the client builds the same URLs as `url()`, minus `v`:

```ts
// lib/thumbnail-config.ts
import {
  createClientUrlBuilder,
  type ThumbnailUrlConfig,
} from "next-thumbnail/client";

export const thumbnailUrlConfig: ThumbnailUrlConfig = {
  widths: [320, 640, 1200],
};

export const thumbUrl = createClientUrlBuilder(thumbnailUrlConfig);
```

```ts
// lib/thumbnails.ts
import "server-only";
import { createThumbnails } from "next-thumbnail/server";
import { thumbnailUrlConfig } from "./thumbnail-config";

export const thumbnails = createThumbnails({
  ...thumbnailUrlConfig,
  allowlist: ["/me.jpg", "/portfolio/cover.jpg"],
});
```

```tsx
// app/avatar.tsx
"use client";

import { thumbUrl } from "@/lib/thumbnail-config";

export function Avatar() {
  return <img src={thumbUrl("/me.jpg", { width: 384 })} alt="A picture of me" />;
}
```

`thumbnail-config.ts` ends up in the browser bundle, so keep Node code (`path`, `process.cwd()`) out of it. The server-only options (`allowlist`, `root`, `cacheControl`) belong in `lib/thumbnails.ts`.

If the server uses the default URL config, `unversionedUrl` from `next-thumbnail/client` is a ready-made builder: `unversionedUrl("/me.jpg", { width: 384 })`.

### Responsive images with `<Thumbnail>`

For `next/image`-style responsive images, create a server component from your `thumbnails`:

```ts
// lib/thumbnails.ts
import "server-only";
import { createThumbnails } from "next-thumbnail/server";
import { createThumbnailComponent } from "next-thumbnail/server-image";

export const thumbnails = createThumbnails({
  allowlist: ["/portfolio/cover.jpg", "/portfolio/detail.png"],
});

export const Thumbnail = createThumbnailComponent(thumbnails);
```

```tsx
// app/projects/page.tsx (server component)
import { Thumbnail } from "@/lib/thumbnails";
import { projects } from "@/lib/projects";

export default function ProjectsPage() {
  return projects.map((p) => (
    <div key={p.slug} style={{ position: "relative", aspectRatio: "4 / 3" }}>
      <Thumbnail src={p.cover} alt={p.title} fill sizes="(max-width: 768px) 100vw, 33vw" />
    </div>
  ));
}
```

`Thumbnail` takes a plain path, calls `url()` for the versioned URL, and renders the Next.js `<Image>` with a loader that sends every `srcset` width through your route. It takes the same props as `<Image>`, except `loader`.

- The default `widths` are Next's default `imageSizes` and `deviceSizes`, so each `srcset` entry maps to exactly one width. If you change `images.imageSizes` or `images.deviceSizes` in `next.config`, set `widths` to the same values. Otherwise the route rounds Next's widths up to yours, and several `srcset` entries end up as the same image.
- Without a `sizes` prop on a `fill` image, Next assumes the image spans the whole viewport and the browser downloads a much larger version than needed.
- `next-thumbnail/server-image` and `next-thumbnail/image` need `next` and `react` (Next.js 16 is the tested version) and are ESM only.

#### Inside client components

`Thumbnail` is a server component, so a `"use client"` file can't import it. `lib/thumbnails.ts` imports `server-only`, so trying fails the build with a clear error. It can still be *rendered* inside client components, as long as a server component creates it and passes it down as `children` or a prop:

```tsx
// app/page.tsx (server component)
import { Thumbnail } from "@/lib/thumbnails";
import { projects } from "@/lib/projects";
import { FadeIn } from "./fade-in"; // "use client", wraps children in a motion.div
import { Gallery } from "./gallery"; // "use client", has state

export default function Page() {
  return (
    <>
      <FadeIn>
        <Thumbnail src="/me.jpg" alt="A picture of me" width={384} height={384} />
      </FadeIn>
      <Gallery
        items={projects.map((p) => ({
          slug: p.slug,
          image: <Thumbnail src={p.cover} alt={p.title} width={384} height={288} />,
        }))}
      />
    </>
  );
}
```

`motion.div` from `motion/react-client` also works directly in a server component.

If a client component has to create the image itself, use `ThumbnailImage` from `next-thumbnail/image`, the client component `Thumbnail` renders. Pass it a `src` from `url()` (versioned) or a plain path (unversioned), and the same URL config the server uses as `config`. `thumbnails.urlConfig` holds it in resolved form. For your own wrapper, or for `images.loaderFile`, `createThumbnailLoader(config)` from `next-thumbnail/client` is the loader on its own.

### Notes

`url()` throws if `src` isn't in the allowlist or the file doesn't exist, so a typo fails the build or the render instead of showing a broken image. The client builders don't know the allowlist, so they return a URL for any `src`, and the route answers `403` if it isn't allowlisted.

Both `url()` and the client builders throw for a `width` or `quality` that can never be valid, such as `0`, `1.5`, or a quality above 100.

Plain `<img src="/api/thumb?src=/portfolio/cover.jpg&w=640">` URLs without `v` still work. They just get a shorter cache lifetime.

### Query parameters

| Param | Meaning                                                                           | Invalid or missing                                          |
| ----- | --------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `src` | Path relative to `root`, must be in the allowlist                                 | 400 if missing, 403 if not allowlisted                      |
| `w`   | Width in px, rounded **up** to the next value in `widths` (capped at the largest) | `defaultWidth`                                              |
| `q`   | Quality, rounded to the nearest value in `qualities`                              | `defaultQuality`                                            |
| `f`   | `webp` or `jpeg`                                                                  | `defaultFormat`                                             |
| `v`   | Source version, set by `url()`                                                    | Selects the `Cache-Control` policy, see [Caching](#caching) |

Images are never enlarged past their original width, and EXIF orientation is applied.

Responses: `200` with the image, `304` if `If-None-Match` matches the `ETag`, `404` if an allowlisted file doesn't exist, `500` if sharp fails (the error is logged).

### Config

URL options (`ThumbnailUrlConfig`), accepted by both `createThumbnails` and `createClientUrlBuilder`:

| Option           | Default                                             |
| ---------------- | --------------------------------------------------- |
| `routePath`      | `"/api/thumb"`. Where the handler is mounted.       |
| `widths`         | `[32, 48, 64, 96, 128, 256, 384, 640, 750, 828, 1080, 1200, 1920, 2048, 3840]`, Next.js's default image sizes |
| `qualities`      | `[40, 50, 60, 70, 80, 90]`                          |
| `defaultWidth`   | `1200`                                              |
| `defaultQuality` | `70`                                                |
| `defaultFormat`  | `"webp"`                                            |

Server options (`ThumbnailServerConfig`), accepted by `createThumbnails` only:

| Option                     | Default                                                                                                                               |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `allowlist`                | required. Entries are normalized, so `"a.jpg"`, `"/a.jpg"` and `"/x/../a.jpg"` are the same entry, and none can point outside `root`. |
| `root`                     | `path.join(process.cwd(), "public")`. A relative path is resolved against `process.cwd()`.                                            |
| `cacheControl.versioned`   | `"public, max-age=31536000, immutable"`                                                                                               |
| `cacheControl.unversioned` | `"public, max-age=3600, stale-while-revalidate=86400"`                                                                                |

Invalid config (empty `widths`, non-integer values, quality outside 1–100, …) throws when `createThumbnails` or `createClientUrlBuilder` is called.

Widths and qualities are restricted to fixed lists. Otherwise every distinct `w`/`q` value would be a separate cache entry and a separate sharp run.

## Caching

| Request              | `Cache-Control`                                                            | Why                                                                                                                             |
| -------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `v` matches the file | `cacheControl.versioned` (immutable, 1 year)                               | The URL changes when the file changes, so a URL's bytes never change                                                            |
| no `v`               | `cacheControl.unversioned` (1 hour, then stale-while-revalidate for a day) | Nothing in the URL changes when the file does, so the lifetime has to be short                                                  |
| `v` doesn't match    | `public, no-cache`                                                         | An outdated page, or a request that reached an old instance during a deploy. Caches must not keep this response under this URL. |

Every `200` and `304` response has a strong `ETag` made of the version and the output parameters. If a request's `If-None-Match` matches, the handler returns `304` without running sharp, so revalidation only costs a `stat` call.

Thumbnails are not stored on the server. Every `200` runs sharp, so put a CDN in front.

## Deployment

### Include the images in the server bundle

The handler reads images from disk with `fs`. Next.js file tracing can't see which files that will be, so by default the images in `public/` are **not** included in the server output:

- `output: "standalone"`: `.next/standalone/public` doesn't exist, and every request returns 404.
- Serverless platforms (e.g. Vercel): `public/` is served from the CDN, and the function bundle probably doesn't contain it either.

`url()` reads the files too, so pages that call it at request time (dynamic pages) need them as well. Static pages only call it at build time.

Fix it with `outputFileTracingIncludes`. The `"/**"` key covers every route:

```ts
// next.config.ts
import type { NextConfig } from "next";

const config: NextConfig = {
  outputFileTracingIncludes: {
    "/**": ["./public/portfolio/**/*"],
  },
};

export default config;
```

If only the route needs the files, `"/api/thumb"` works as the key. With `"/**"`, the images are added to every function's trace, which matters on platforms with a function size limit.

This has been tested with Next.js 16.5 `output: "standalone"`, for both Turbopack and webpack builds. With `"/**"`, the route, the static page and the dynamic page traces all included the images. It has not been tested on Vercel.

For standalone only, copying `public/` into `.next/standalone/` (as the Next.js docs suggest) also works.

### Next.js Image components

This section is about the plain `<Image>`. For `srcset` support, use [`Thumbnail`](#responsive-images-with-thumbnail) instead.

By default, `<Image>` sends its `src` through the Next.js image optimizer (`/_next/image`), which resizes and re-encodes the thumbnail a second time. Pass `unoptimized` so the browser loads the thumbnail URL directly:

```tsx
<Image src={src} alt="" width={640} height={480} unoptimized />
```

With `unoptimized`, the `images.localPatterns` check below is skipped too (checked against the Next.js 16.5 source).

Without `unoptimized`, you'll get an error like this:

```
[browser] Uncaught Error: Image with src "/api/thumb?src=/some_image.png&w=1200&q=70&f=webp&v=ebb740ae4f77" is using a query string which is not configured in images.localPatterns.
```

If you do want the optimizer, allow the route in `next.config.ts`:

```ts
const nextConfig: NextConfig = {
  ...
  images: {
    localPatterns: [
      // allows the thumbnail endpoint
      {
        pathname: "/api/thumb"
      },
      // Needed because setting localPatterns to anything overwrites
      // the default settings which allowed all local images
      {
        pathname: "/**",
        search: "",
      },
    ],
  },
}
```

## License

[MPL-2.0](./LICENSE)
