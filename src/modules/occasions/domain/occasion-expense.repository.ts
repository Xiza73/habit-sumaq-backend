import { type EntityManager } from 'typeorm';

import { type OccasionExpense } from './occasion-expense.entity';

export abstract class OccasionExpenseRepository {
  /** Expenses of an occasion with their shares hydrated. `date DESC`. */
  abstract findByOccasionId(occasionId: string): Promise<OccasionExpense[]>;

  abstract findById(id: string): Promise<OccasionExpense | null>;

  /**
   * Persists ONLY the expense's own columns, leaving its share set untouched.
   *
   * This is the path for an edit that cannot change who owes what —
   * description, date, category. Separate from `saveWithShares` because
   * replacing the share set cascades the generated debts away, and a debt that
   * has payments against it must not vanish because someone fixed a typo.
   */
  abstract save(expense: OccasionExpense, manager: EntityManager): Promise<OccasionExpense>;

  /**
   * Persists the expense AND REPLACES its share set, on the caller's manager.
   *
   * One method rather than two calls because the two writes are never
   * meaningful apart: an expense whose shares did not land does not add up, and
   * `sum(shares) == amount` is the invariant the whole module rests on.
   *
   * Replacing deletes the old share rows, and `FK_debts_loans_occasion_shares`
   * is `ON DELETE CASCADE`, so the debts they generated go with them. That is
   * the intended regeneration semantics — the caller is responsible for having
   * checked `OCCASION_DEBTS_HAVE_PAYMENTS` first.
   */
  abstract saveWithShares(
    expense: OccasionExpense,
    manager: EntityManager,
  ): Promise<OccasionExpense>;

  abstract softDeleteById(id: string, manager: EntityManager): Promise<void>;
}
