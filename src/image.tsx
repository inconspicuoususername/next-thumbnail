"use client";

import Image, { type ImageProps } from "next/image";
import type { JSX } from "react";
import type { ThumbnailUrlConfig } from "./shared/config";
import { createThumbnailLoader } from "./shared/loader";

export type ThumbnailImageProps = Omit<ImageProps, "loader" | "src"> & {
  /** A URL from `url()`, or a plain image path like "/portfolio/a.jpg". */
  src: string;
  /** The same URL config the server uses. Plain data, so it can be passed from a server component. */
  config?: ThumbnailUrlConfig;
};

export function ThumbnailImage({
  config,
  ...props
}: ThumbnailImageProps): JSX.Element {
  return <Image {...props} loader={createThumbnailLoader(config)} />;
}
