export function bigIntToString(value: bigint): string {
  return value.toString();
}

export function maybeBigIntToString(value: bigint | null): string | null {
  return value === null ? null : value.toString();
}
