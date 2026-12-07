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
import { createThumbnails } from "next-thumbnail";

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

  const cover = await thumbnails.url(project.cover, { width: 1600 });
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
      thumb: await thumbnails.url(src, { width: 320 }),
      full: await thumbnails.url(src, { width: 1600 }),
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

**Alternatively**, there is a clientside function that you can use to construct the URL. Note that this one does not generate a `v` by default, and so uses limited 1 hour caching. **Note** that this function doesn't use the config by itself. If you use a custom `routePath`, you'll need to pass it into every callsite.

```tsx
"use client";
import { unversionedUrl } from "next-thumbnail/client";
import { motion } from "framer-motion";

export function Hero() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.7, ease, delay: 0.35 }}
    >
      <Image
        src={unversionedUrl("/me.jpg")}
        alt="A picture of me!"
        width={40}
        height={40}
        className="size-10 object-cover"
        priority
      />
    </motion.div>
  );
}
```

### Notes

`url()` throws if `src` isn't in the allowlist or the file doesn't exist, so a typo fails the build or the render instead of showing a broken image. `unversionedUrl()` will allow any src, but the thumbnail route will return a `403` if the src is not in teh allowlist.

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

| Option                     | Default                                                                                                                               |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `allowlist`                | required. Entries are normalized, so `"a.jpg"`, `"/a.jpg"` and `"/x/../a.jpg"` are the same entry, and none can point outside `root`. |
| `root`                     | `path.join(process.cwd(), "public")`                                                                                                  |
| `routePath`                | `"/api/thumb"`. Where the handler is mounted. Only used by `url()`.                                                                   |
| `widths`                   | `[320, 640, 960, 1200, 1600, 2400]`                                                                                                   |
| `qualities`                | `[40, 50, 60, 70, 80, 90]`                                                                                                            |
| `defaultWidth`             | `1200`                                                                                                                                |
| `defaultQuality`           | `70`                                                                                                                                  |
| `defaultFormat`            | `"webp"`                                                                                                                              |
| `cacheControl.versioned`   | `"public, max-age=31536000, immutable"`                                                                                               |
| `cacheControl.unversioned` | `"public, max-age=3600, stale-while-revalidate=86400"`                                                                                |

Invalid config (empty `widths`, non-integer values, quality outside 1–100, …) throws when `createThumbnails` is called.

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

If you use the Next.js `<Image />` component with a URL to the thumbnails endpoint, you may get an error like this:

```
[browser] Uncaught Error: Image with src "/api/thumb?src=/some_image.png&w=1200&q=70&f=webp&v=ebb740ae4f77" is using a query string which is not configured in images.localPatterns.
```

You will need to update your `next.config.ts`:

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
