import type { OutputFormat } from "./config";

/** Normalizes a src so "a.jpg", "/a.jpg" and "/x/../a.jpg" are the same key, and it can't escape root. */
export function normalizePath(src: string): string {
  const parts = src.split("/");
  const resolved = [];

  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") {
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }

  return "/" + resolved.join("/");
}

export function createThumbnailUrl(input: {
  routePath: string;
  src: string;
  width?: number;
  quality?: number;
  format?: string;
  version?: string;
}): string {
  // arguably theres a smarter way to do this using fromEntires or something but I'm lazy :D
  let param = {
    src: encodeURIComponent(input.src).replace(/%2F/g, "/"),
  } as Record<string, string>;

  function app(k: string, v?: string | number) {
    if (v) param[k] = v.toString();
  }

  app("w", input.width);
  app("q", input.quality);
  app("f", input.format);
  app("v", input.version);

  // const params = new URLSearchParams(param);

  // return `${input.routePath}?src=${input.encodedSrc}&w=${input.width}&q=${input.quality}&f=${input.format}&v=${input.version}`;

  const querystr = Object.entries(param)
    .map(([key, value]) => `${key}=${value}`)
    .join("&");

  return `${input.routePath}?${querystr}`;
}

export interface ThumbnailUrlOptions {
  width?: number;
  quality?: number;
  format?: OutputFormat;
}

export type ThumbnailUrlBuilder<R = Promise<string>> = (
  src: string,
  options?: ThumbnailUrlOptions,
) => R;

export type ThumbnailUrlBuilderSync = ThumbnailUrlBuilder<string>;
