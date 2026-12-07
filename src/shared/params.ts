import {
  isOutputFormat,
  type OutputFormat,
  type ThumbnailConfigResolved,
} from "./config";

export interface ThumbnailParams {
  width: number;
  quality: number;
  format: OutputFormat;
}

export function snapUp(value: number, sorted: readonly number[]): number {
  return sorted.find((v) => v >= value) ?? sorted[sorted.length - 1]!;
}

export function snapNearest(value: number, sorted: readonly number[]): number {
  return sorted.reduce((best, v) =>
    Math.abs(v - value) < Math.abs(best - value) ? v : best,
  );
}

export function resolveParams(
  config: ThumbnailConfigResolved,
  input: { width?: number; quality?: number; format?: string },
): ThumbnailParams {
  const format = input.format?.toLowerCase();
  return {
    width: snapUp(input.width ?? config.defaultWidth, config.widths),
    quality: snapNearest(
      input.quality ?? config.defaultQuality,
      config.qualities,
    ),
    format: format && isOutputFormat(format) ? format : config.defaultFormat,
  };
}
