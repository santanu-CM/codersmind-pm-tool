export function compactMove(orderedIds: string[], taskId: string, index: number): string[] {
  const without = orderedIds.filter((id) => id !== taskId);
  const clamped = Math.max(0, Math.min(index, without.length));
  without.splice(clamped, 0, taskId);
  return without;
}

export function isPermutation(actual: string[], expected: string[]): boolean {
  if (actual.length !== expected.length) {
    return false;
  }
  const remaining = new Set(expected);
  for (const id of actual) {
    if (!remaining.delete(id)) {
      return false;
    }
  }
  return remaining.size === 0;
}
