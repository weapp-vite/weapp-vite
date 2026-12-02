export const fixedOf = (value: number): number => Number(value.toFixed(2))

export function lockX(parts: string[]): number {
  return Number(parts[2])
}

export function parseAmount(value: string): number {
  return parseFloat(value)
}
