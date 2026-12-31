import { type EntityManager } from 'typeorm';

import { type Occasion } from './occasion.entity';

/**
 * Aggregates the list view needs, computed in SQL rather than by loading every
 * expense and share of every occasion into memory to add them up.
 *
 * `pendingAmount` sums `remainingAmount` of the debts the occasion generated —
 * NOT of its total, which includes the part the user paid themselves and never
 * owed anyone.
 */
export interface OccasionTotals {
  occasionId: string;
  expenseCount: number;
  totalAmount: number;
  myShare: number;
  debtCount: number;
  settledDebtCount: number;
  pendingAmount: number;
}

export abstract class OccasionRepository {
  abstract findByUserId(userId: string): Promise<Occasion[]>;

  abstract findById(id: string): Promise<Occasion | null>;

  /** Totals for a set of occasions, in one round trip. */
  abstract totalsFor(occasionIds: readonly string[]): Promise<OccasionTotals[]>;

  abstract save(occasion: Occasion, manager?: EntityManager): Promise<Occasion>;

  abstract softDeleteById(id: string, manager?: EntityManager): Promise<void>;
}
