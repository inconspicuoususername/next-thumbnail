"use client";

import Image, { type ImageProps } from "next/image";
import type { JSX } from "react";
import type { ThumbnailUrlConfig } from "../shared/config";
import { createThumbnailLoader } from "../shared/loader";

/** The client side of the server `Thumbnail`: the loader is a function, so it has to be created here. */
export function ThumbnailImage({
  config,
  ...props
}: Omit<ImageProps, "loader"> & { config: ThumbnailUrlConfig }): JSX.Element {
  return <Image {...props} loader={createThumbnailLoader(config)} />;
}
