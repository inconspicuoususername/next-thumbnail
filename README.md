# next-thumbnail-route

A route handler that serves resized versions of images from `public/`, using [sharp](https://sharp.pixelplumbing.com/). Only images on an explicit allowlist are served.

It takes a Web `Request` and returns a `Response`, so it works as a Next.js App Router route handler. It also works in any other Node runtime that uses those types.

## Install

```sh
pnpm add next-thumbnail-route sharp
```

`sharp` is a peer dependency. Recent Next.js versions already install it as an optional dependency, but listing it yourself pins the version.

## Usage

```ts
// app/thumb/route.ts
import { createThumbnailRoute } from "next-thumbnail-route";

export const runtime = "nodejs"; // sharp and fs don't run on the Edge runtime

export const GET = createThumbnailRoute({
  allowlist: ["/portfolio/cover.jpg", "/portfolio/detail.png"],
});
```

```tsx
<img src="/thumb?src=/portfolio/cover.jpg&w=640" alt="" />
```

### Query parameters

| Param | Meaning | Invalid or missing |
|---|---|---|
| `src` | Path relative to `root`, must be in the allowlist | 400 if missing, 403 if not allowlisted |
| `w` | Width in px, rounded **up** to the next value in `widths` (capped at the largest) | `defaultWidth` |
| `q` | Quality, rounded to the nearest value in `qualities` | `defaultQuality` |
| `f` | `webp` or `jpeg` | `defaultFormat` |

Images are never enlarged past their original width, and EXIF orientation is applied.

Responses: `200` with the image, `404` if an allowlisted file doesn't exist, `500` if sharp fails (the error is logged).

### Config

| Option | Default |
|---|---|
| `allowlist` | required. Entries are normalized, so `"a.jpg"`, `"/a.jpg"` and `"/x/../a.jpg"` are the same entry, and none can point outside `root`. |
| `root` | `path.join(process.cwd(), "public")` |
| `widths` | `[320, 640, 960, 1200, 1600, 2400]` |
| `qualities` | `[40, 50, 60, 70, 80, 90]` |
| `defaultWidth` | `1200` |
| `defaultQuality` | `70` |
| `defaultFormat` | `"webp"` |
| `cacheControl` | `"public, max-age=31536000, immutable"` |

Invalid config (empty `widths`, non-integer values, quality outside 1–100, …) throws when `createThumbnailRoute` is called.

Widths and qualities are restricted to fixed lists. Otherwise every distinct `w`/`q` value would be a separate cache entry and a separate sharp run.

## Caching

Thumbnails are not cached on the server. Each request runs sharp, so put a CDN or proxy in front, which the default `Cache-Control` allows.

The default `Cache-Control` is `immutable` for a year. If you replace an image but keep its path, clients and CDNs will keep serving the old thumbnail. Either give the new image a new path, or set a shorter `cacheControl`.

## Deployment: include the images in the server bundle

The handler reads images from disk with `fs`. Next.js file tracing can't see which files that will be, so by default the images in `public/` are **not** included in the server output:

- `output: "standalone"`: `.next/standalone/public` doesn't exist, and every request returns 404.
- Serverless platforms (e.g. Vercel): `public/` is served from the CDN, and the function bundle probably doesn't contain it either.

Fix it with `outputFileTracingIncludes`, using the route path as the key:

```ts
// next.config.ts
import type { NextConfig } from "next";

const config: NextConfig = {
  outputFileTracingIncludes: {
    "/thumb": ["./public/portfolio/**/*"],
  },
};

export default config;
```

This has been tested with Next.js 16.5 `output: "standalone"`, for both Turbopack and webpack builds. It has not been tested on Vercel.

For standalone only, copying `public/` into `.next/standalone/` (as the Next.js docs suggest) also works.

## License

[AGPL-3.0-or-later](./LICENSE)
