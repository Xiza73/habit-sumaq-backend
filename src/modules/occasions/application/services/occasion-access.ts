import { DomainException } from '@common/exceptions/domain.exception';

import { type Occasion } from '../../domain/occasion.entity';
import { type OccasionRepository } from '../../domain/occasion.repository';
import { type OccasionExpense } from '../../domain/occasion-expense.entity';
import { type OccasionExpenseRepository } from '../../domain/occasion-expense.repository';

/**
 * Load-and-own guards, shared by all seven use cases of this module.
 *
 * Plain functions taking the repository rather than an injectable service:
 * there is no state and no other collaborator, so DI would buy nothing but a
 * constructor argument in every use case and a mock in every spec.
 */

export async function loadOwnedOccasion(
  repo: OccasionRepository,
  id: string,
  userId: string,
): Promise<Occasion> {
  const occasion = await repo.findById(id);
  // Same 404 for "does not exist" and "belongs to someone else": telling the
  // two apart leaks which ids exist. OCCASION_BELONGS_TO_OTHER_USER stays in
  // the map for a caller that legitimately needs the distinction.
  if (!occasion || occasion.userId !== userId) {
    throw new DomainException('OCCASION_NOT_FOUND', 'Ocasión no encontrada');
  }
  return occasion;
}

export async function loadOwnedExpense(
  repo: OccasionExpenseRepository,
  expenseId: string,
  occasionId: string,
  userId: string,
): Promise<OccasionExpense> {
  const expense = await repo.findById(expenseId);
  // The `occasionId` check is not redundant with ownership: a user editing
  // their own expense through the WRONG occasion's URL would otherwise succeed,
  // and the response would claim it belongs to an occasion it does not.
  if (!expense || expense.userId !== userId || expense.occasionId !== occasionId) {
    throw new DomainException('OCCASION_EXPENSE_NOT_FOUND', 'Gasto no encontrado');
  }
  return expense;
}
