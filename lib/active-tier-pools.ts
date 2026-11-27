/** Keep inactive selections in form state, but exclude them from validation/save. */
export function getActiveTierPools<T extends string>(
  counts: Record<T, number>,
  pools: Record<T, string[]>,
): Record<T, string[]> {
  return Object.fromEntries(
    (Object.keys(pools) as T[]).map((tier) => [tier, counts[tier] > 0 ? [...pools[tier]] : []]),
  ) as Record<T, string[]>;
}
