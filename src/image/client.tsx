import Image from "next/image";
import type { JSX } from "react";
import type { ThumbnailConfig } from "../shared/config";
import { createThumbnailLoader } from "../shared/loader";
import type { ThumbnailComponent, ThumbnailProps } from "./types";

const warned = new Set<string>();

function warnIfUnversioned(src: string): void {
  const queryStart = src.indexOf("?");
  if (
    queryStart !== -1 &&
    new URLSearchParams(src.slice(queryStart + 1)).has("v")
  )
    return;
  if (warned.has(src)) return;
  warned.add(src);
  console.warn(
    `next-thumbnail: <Thumbnail src="${src}"> was rendered by a client component, so it has no version, automatic size or blur placeholder. ` +
      "Render it in a server component and pass it in as children or a prop.",
  );
}

/**
 * Creates `<Thumbnail>`. Import it from server and client components alike:
 * - In server components it renders a versioned URL and fills in `width`, `height` and the
 *   `placeholder="blur"` data, like a static import.
 * - In client components (this build) it uses the plain path: no version, and `width`/`height`
 *   or `fill` are required, as with `next/image`. Logs a warning in development.
 */
export function createThumbnail(config: ThumbnailConfig): ThumbnailComponent {
  const loader = createThumbnailLoader(config);
  return function Thumbnail(props: ThumbnailProps): JSX.Element {
    if (process.env.NODE_ENV !== "production") warnIfUnversioned(props.src);
    return <Image {...props} loader={loader} />;
  };
}

export type { ThumbnailComponent, ThumbnailProps } from "./types";
