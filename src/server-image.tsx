import type { JSX } from "react";
// Imported through the package name and kept external, so Next sees the "use client" boundary.
import { ThumbnailImage, type ThumbnailImageProps } from "next-thumbnail/image";
import type { ThumbnailsServer } from "./server";

export type ThumbnailProps = Omit<ThumbnailImageProps, "config"> & {
  /** An allowlisted image path, e.g. "/portfolio/cover.jpg". */
  src: string;
};

export type ServerThumbnail = (props: ThumbnailProps) => Promise<JSX.Element>;

/** Async server component that renders `ThumbnailImage` with a versioned `src`. */
export function createThumbnailComponent(
  thumbnails: ThumbnailsServer,
): ServerThumbnail {
  return async function Thumbnail({ src, ...props }) {
    return (
      <ThumbnailImage
        {...props}
        src={await thumbnails.url(src)}
        config={thumbnails.urlConfig}
      />
    );
  };
}
