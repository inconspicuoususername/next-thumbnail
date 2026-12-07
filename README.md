# next-thumbnail

A route handler that serves resized versions of images from `public/`, using [sharp](https://sharp.pixelplumbing.com/). Only images on an explicit allowlist are served.

For Next.js, it comes with a `<Thumbnail>` component. Static image imports get three things from `next/image` that paths stored as strings don't, such as a `cover` field in a list of projects. `<Thumbnail>` gives those to string paths:

- URLs with a content hash, which can be cached forever
- automatic `width` and `height`
- `placeholder="blur"`

The handler takes a Web `Request` and returns a `Response`, so it works as a Next.js App Router route handler. It also works in any other Node runtime that uses those types.

## Install

```sh
# replace pnpm with your preferred package manager
pnpm add next-thumbnail sharp
```

`sharp` is a peer dependency. Recent Next.js versions already install it as an optional dependency, but listing it yourself pins the version. `<Thumbnail>` also needs `next` and `react`. Next.js 16 is the tested version.

## Setup

Put the config and the component in one module:

```ts
// lib/thumbnail.ts
import type { ThumbnailConfig } from "next-thumbnail";
import { createThumbnail } from "next-thumbnail/image";

export const thumbnailConfig: ThumbnailConfig = {
  allowlist: ["/portfolio/cover.jpg", "/portfolio/detail.png"],
};

export const Thumbnail = createThumbnail(thumbnailConfig);
```

Mount the route handler with the same config:

```ts
// app/api/thumb/route.ts
import { createThumbnails } from "next-thumbnail/server";
import { thumbnailConfig } from "@/lib/thumbnail";

export const runtime = "nodejs"; // sharp and fs don't run on the Edge runtime
export const GET = createThumbnails(thumbnailConfig).handler;
```

`lib/thumbnail.ts` is imported by server and client components alike, so it ends up in the browser bundle too. Keep Node code (`path`, `process.cwd()`) out of it. The allowlist is in the bundle as well, but it only lists paths that are public anyway.

**There are some additional things you may need to do depending on your setup. See [Deployment](#deployment).**

## `<Thumbnail>`

```tsx
// app/projects/page.tsx (server component)
import { Thumbnail } from "@/lib/thumbnail";
import { projects } from "@/lib/projects";

export default function ProjectsPage() {
  return projects.map((p) => (
    <Thumbnail key={p.slug} src={p.cover} alt={p.title} width={384} placeholder="blur" />
  ));
}
```

`Thumbnail` takes a plain path and renders the Next.js `<Image>`, with a loader that sends every `srcset` width through your route. It takes the same props as `<Image>`, except `loader`.

In a server component, it reads the file and treats it like a static import:

- Every URL gets `v`, a short hash of the file's contents, so it can be cached as `immutable`. See [Caching](#caching).
- `width` and `height` default to the image's own size, after EXIF orientation. Pass one and the other is calculated from the aspect ratio. With `fill`, neither is set.
- With `placeholder="blur"`, it generates the `blurDataURL`: an 8px image, the same size Next.js uses for static imports. It's only generated when you ask for it, and it's cached per file version, in memory and on disk.
- It throws if `src` isn't in the allowlist or the file doesn't exist, so a typo fails the build or the render instead of showing a broken image.

On a static page this happens once, during `next build`. On a dynamic page it happens per render, but the hash, size and blur image are cached per file (by mtime and size), so after the first render it costs a `stat` call. The page needs the image files at runtime, so include them in its trace. See [Deployment](#include-the-images-in-the-server-bundle).

A `fill` image fills its parent and needs `sizes`:

```tsx
<div style={{ position: "relative", aspectRatio: "4 / 3" }}>
  <Thumbnail src={p.cover} alt={p.title} fill sizes="(max-width: 768px) 100vw, 33vw" />
</div>
```

- Without `sizes`, Next assumes a `fill` image spans the whole viewport, and the browser downloads a much larger version than needed.
- The default `widths` are Next's default `imageSizes` and `deviceSizes`, so each `srcset` entry maps to exactly one width. If you change `images.imageSizes` or `images.deviceSizes` in `next.config`, set `widths` to the same values. Otherwise the route rounds Next's widths up to yours, and several `srcset` entries end up as the same image.
- `next-thumbnail/image` is ESM only.

### Inside client components

A `Thumbnail` created by a server component keeps everything above even when it's rendered inside client components, as long as it's passed down as `children` or a prop:

```tsx
// app/page.tsx (server component)
import { Thumbnail } from "@/lib/thumbnail";
import { projects } from "@/lib/projects";
import { FadeIn } from "./fade-in"; // "use client", wraps children in a motion.div
import { Gallery } from "./gallery"; // "use client", has state

export default function Page() {
  return (
    <>
      <FadeIn>
        <Thumbnail src="/me.jpg" alt="A picture of me" width={384} />
      </FadeIn>
      <Gallery
        items={projects.map((p) => ({
          slug: p.slug,
          image: <Thumbnail src={p.cover} alt={p.title} width={384} placeholder="blur" />,
        }))}
      />
    </>
  );
}
```

`motion.div` from `motion/react-client` also works directly in a server component.

A `"use client"` file can import `Thumbnail` too, but there it can't read files:

- URLs have no `v`, and get the shorter `cacheControl.unversioned` lifetime.
- `width` and `height` (or `fill`) are required, as with `<Image>`. TypeScript can't tell which build you get, so leaving them out is a runtime error from `<Image>`, not a type error.
- `placeholder="blur"` needs a `blurDataURL` you pass yourself.

In development it logs a warning for each such `src`, once. During server rendering it goes to the server console:

```
next-thumbnail: <Thumbnail src="/me.jpg"> was rendered by a client component, so it has no version, automatic size or blur placeholder. Render it in a server component and pass it in as children or a prop.
```

This works because `next-thumbnail/image` has two builds, chosen by the `react-server` export condition. Server components get the one that reads files, and everything else gets the one that doesn't.

## URLs without the component

For plain `<img>` tags, CSS backgrounds or anything else that needs a URL, use `url()`. Create the server once, in a module that client components can't import, and mount the route from it:

```ts
// lib/thumbnails.ts
import "server-only";
import { createThumbnails } from "next-thumbnail/server";
import { thumbnailConfig } from "./thumbnail";

export const thumbnails = createThumbnails(thumbnailConfig);
```

```ts
// app/api/thumb/route.ts
import { thumbnails } from "@/lib/thumbnails";

export const runtime = "nodejs";
export const GET = thumbnails.handler;
```

`import "server-only"` turns an accidental import from a client component into a clear build error. Without it, the build fails with confusing `Can't resolve 'fs'` / `'child_process'` errors from sharp. Next.js 16.5 resolved `server-only` with both Turbopack and webpack. On other setups you may need to run `pnpm add server-only`.

```tsx
// app/page.tsx (server component)
import { thumbnails } from "@/lib/thumbnails";

export default async function Page() {
  const src = await thumbnails.url("/portfolio/cover.jpg", { width: 640 });
  // -> /api/thumb?src=/portfolio/cover.jpg&w=640&q=70&f=webp&v=489b8b6dd620
  return <img src={src} alt="" />;
}
```

`url()` adds `v` and snaps the width and quality the same way the handler does, so each output has exactly one URL. Like `Thumbnail`, it throws for a `src` that isn't allowlisted or doesn't exist, and on dynamic pages it costs a `stat` call after the first one.

The URLs are plain strings, so a server component can build them and pass them through any number of client components:

```tsx
// app/gallery/page.tsx (server component)
import { thumbnails } from "@/lib/thumbnails";
import { Gallery } from "./gallery"; // "use client"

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

### Building URLs on the client

If a client component needs to build URLs itself, use `createClientUrlBuilder` from `next-thumbnail/client`. It doesn't use Node, so it can be bundled for the browser. It can't read the files, so its URLs have no `v`. Pass it the same config so it builds the same URLs as `url()`, minus `v`:

```tsx
// app/avatar.tsx
"use client";

import { createClientUrlBuilder } from "next-thumbnail/client";
import { thumbnailConfig } from "@/lib/thumbnail";

const thumbUrl = createClientUrlBuilder(thumbnailConfig);

export function Avatar() {
  return <img src={thumbUrl("/me.jpg", { width: 384 })} alt="A picture of me" />;
}
```

If the server uses the default URL config, `unversionedUrl` from `next-thumbnail/client` is a ready-made builder: `unversionedUrl("/me.jpg", { width: 384 })`.

For your own `<Image>` wrapper, or for `images.loaderFile`, `createThumbnailLoader(config)` from `next-thumbnail/client` is the loader `Thumbnail` uses. It accepts both plain paths and URLs from `url()`.

The client builders don't know the allowlist, so they return a URL for any `src`, and the route answers `403` if it isn't allowlisted. They, and `url()`, throw for a `width` or `quality` that can never be valid, such as `0`, `1.5`, or a quality above 100.

## Query parameters

| Param | Meaning                                                                           | Invalid or missing                                          |
| ----- | --------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `src` | Path relative to `root`, must be in the allowlist                                 | 400 if missing, 403 if not allowlisted                      |
| `w`   | Width in px, rounded **up** to the next value in `widths` (capped at the largest) | `defaultWidth`                                              |
| `q`   | Quality, rounded to the nearest value in `qualities`                              | `defaultQuality`                                            |
| `f`   | `webp` or `jpeg`                                                                  | `defaultFormat`                                             |
| `v`   | Source version, set by `url()` and `Thumbnail`                                    | Selects the `Cache-Control` policy, see [Caching](#caching) |

Images are never enlarged past their original width, and EXIF orientation is applied.

Responses: `200` with the image, `304` if `If-None-Match` matches the `ETag`, `404` if an allowlisted file doesn't exist, `500` if sharp fails (the error is logged).

## Config

URL options (`ThumbnailUrlConfig`), used by everything:

| Option           | Default                                                                                                        |
| ---------------- | -------------------------------------------------------------------------------------------------------------- |
| `routePath`      | `"/api/thumb"`. Where the handler is mounted.                                                                  |
| `widths`         | `[32, 48, 64, 96, 128, 256, 384, 640, 750, 828, 1080, 1200, 1920, 2048, 3840]`, Next.js's default image sizes |
| `qualities`      | `[40, 50, 60, 70, 80, 90]`                                                                                     |
| `defaultWidth`   | `1200`                                                                                                         |
| `defaultQuality` | `70`                                                                                                           |
| `defaultFormat`  | `"webp"`                                                                                                       |

Server options (`ThumbnailServerConfig`), used by `createThumbnails` and by `Thumbnail` in server components:

| Option                     | Default                                                                                                                                |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `allowlist`                | required. Entries are normalized, so `"a.jpg"`, `"/a.jpg"` and `"/x/../a.jpg"` are the same entry, and none can point outside `root`.  |
| `root`                     | `"<cwd>/public"`. A relative path is resolved against `process.cwd()`.                                                                 |
| `cacheControl.versioned`   | `"public, max-age=31536000, immutable"`                                                                                                |
| `cacheControl.unversioned` | `"public, max-age=3600, stale-while-revalidate=86400"`                                                                                 |
| `cacheDir`                 | `"<cwd>/.next/cache/thumbnails"`. `false` disables the [disk cache](#disk-cache). A relative path is resolved against `process.cwd()`. |

`ThumbnailConfig` is both together. `createClientUrlBuilder` accepts it too, and ignores the server options.

Invalid config (empty `widths`, non-integer values, quality outside 1–100, …) throws when `createThumbnail`, `createThumbnails` or `createClientUrlBuilder` is called.

Widths and qualities are restricted to fixed lists. Otherwise every distinct `w`/`q` value would be a separate cache entry and a separate sharp run.

## Caching

| Request              | `Cache-Control`                                                            | Why                                                                                                                             |
| -------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `v` matches the file | `cacheControl.versioned` (immutable, 1 year)                               | The URL changes when the file changes, so a URL's bytes never change                                                            |
| no `v`               | `cacheControl.unversioned` (1 hour, then stale-while-revalidate for a day) | Nothing in the URL changes when the file does, so the lifetime has to be short                                                  |
| `v` doesn't match    | `public, no-cache`                                                         | An outdated page, or a request that reached an old instance during a deploy. Caches must not keep this response under this URL. |

Every `200` and `304` response has a strong `ETag` made of the version and the output parameters. If a request's `If-None-Match` matches, the handler returns `304` without running sharp, so revalidation only costs a `stat` call.

### Disk cache

Generated thumbnails and blur placeholders are written to `cacheDir`, so they survive restarts. Each source image gets its own directory, and the file names start with its version. When a source changes, the next write for it deletes the old version's files.

- There's no size limit. Thumbnails for widths you remove from the config stay until their source changes. Deleting the directory is always safe.
- If the directory can't be written to (for example, a read-only filesystem on a serverless platform), it logs a warning once and keeps working without the cache. Set `cacheDir: false` there to skip the attempt.
- Concurrent requests for the same thumbnail share one sharp run.

The disk cache saves sharp work, not requests, so a CDN in front of the route still helps.

## Deployment

### Include the images in the server bundle

The handler reads images from disk with `fs`. Next.js file tracing can't see which files that will be, so by default the images in `public/` are **not** included in the server output:

- `output: "standalone"`: `.next/standalone/public` doesn't exist, and every request returns 404.
- Serverless platforms (e.g. Vercel): `public/` is served from the CDN, and the function bundle probably doesn't contain it either.

`Thumbnail` and `url()` read the files too, so dynamic pages that use them need the files as well. Static pages only read them at build time.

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

This section is about passing a URL from `url()` to the plain `<Image>`. For `srcset` support, use [`Thumbnail`](#thumbnail) instead.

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
