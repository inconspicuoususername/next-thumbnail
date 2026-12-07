export function integerInRange(
  name: string,
  value: number,
  min: number,
  max: number,
): number {
  if (
    Number.isNaN(value) ||
    !Number.isInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new Error(
      `${name} must be an integer between ${min} and ${max}, got ${value}`,
    );
  }
  return value;
}

export function sortedIntegers(
  name: string,
  values: readonly number[],
  min: number,
  max: number,
): number[] {
  if (values.length === 0) {
    throw new Error(`${name} must not be empty`);
  }
  for (const v of values) {
    integerInRange(name, v, min, max);
  }

  return [...new Set(values)].sort((a, b) => a - b);
}

export function positiveInteger(name: string, value: number): number {
  // if (!Number.isInteger(value) || value < 1) {
  //   throw new Error(`${name} must be a positive integer, got ${value}`);
  // }
  // return value;
  return integerInRange(name, value, 1, Number.MAX_SAFE_INTEGER);
}
