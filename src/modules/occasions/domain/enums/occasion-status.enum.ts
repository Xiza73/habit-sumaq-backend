/**
 * How an occasion is going.
 *
 * DERIVED, never stored. It is computed from the debts the occasion
 * generated, because a stored column would drift the first time the user
 * settles one of those debts FROM the debts module — which is precisely the
 * flow this module exists to enable. A derived state cannot lie about its
 * rows.
 */
export enum OccasionStatus {
  /** The occasion exists but has no expenses yet. */
  EMPTY = 'EMPTY',
  /** At least one generated debt is still pending. */
  OPEN = 'OPEN',
  /**
   * It has expenses and nothing is owed through this app.
   *
   * Includes the edge case of an occasion whose expenses were all paid by
   * someone else and where the user took no share: it generates no debts at
   * all, so there is genuinely nothing outstanding here.
   */
  SETTLED = 'SETTLED',
}
