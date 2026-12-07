import type { ImageProps } from "next/image";
import type { ReactNode } from "react";

export type ThumbnailProps = Omit<ImageProps, "src" | "loader"> & {
  /** An allowlisted image path, e.g. "/projects/cover.jpg". */
  src: string;
};

/** Async in server components, sync in client components. */
export type ThumbnailComponent = (props: ThumbnailProps) => ReactNode | Promise<ReactNode>;
