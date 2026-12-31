import { Injectable } from '@nestjs/common';

import { DebtLoanRepository } from '@modules/debts-loans/domain/debt-loan.repository';

import { OccasionRepository } from '../../domain/occasion.repository';
import { type OccasionExpense } from '../../domain/occasion-expense.entity';
import { OccasionExpenseRepository } from '../../domain/occasion-expense.repository';
import { type ShareDebtMirror } from '../dto/occasion-expense-response.dto';
import { loadOwnedOccasion } from '../services/occasion-access';

export interface OccasionExpenseWithDebts {
  expense: OccasionExpense;
  debtsByShareId: ReadonlyMap<string, ShareDebtMirror>;
}

/**
 * Builds the share-id → debt lookup the response needs.
 *
 * Exported because create and update return the same shape and would otherwise
 * each re-derive it. One query for the whole set of shares, not one per share.
 */
export async function mirrorDebtsByShareId(
  debtLoanRepo: DebtLoanRepository,
  expenses: readonly OccasionExpense[],
): Promise<Map<string, ShareDebtMirror>> {
  const shareIds = expenses.flatMap((e) => e.shares.map((s) => s.id));
  if (shareIds.length === 0) return new Map();

  const debts = await debtLoanRepo.findBySourceOccasionShareIds(shareIds);
  const map = new Map<string, ShareDebtMirror>();
  for (const debt of debts) {
    // Non-null by construction: the query filtered on this very column. The
    // guard is here so a future caller cannot key the map on `null`.
    if (debt.sourceOccasionShareId === null) continue;
    map.set(debt.sourceOccasionShareId, {
      debtLoanId: debt.id,
      remainingAmount: debt.remainingAmount,
    });
  }
  return map;
}

@Injectable()
export class ListOccasionExpensesUseCase {
  constructor(
    private readonly repo: OccasionRepository,
    private readonly expenseRepo: OccasionExpenseRepository,
    private readonly debtLoanRepo: DebtLoanRepository,
  ) {}

  async execute(occasionId: string, userId: string): Promise<OccasionExpenseWithDebts[]> {
    await loadOwnedOccasion(this.repo, occasionId, userId);

    const expenses = await this.expenseRepo.findByOccasionId(occasionId);
    const debtsByShareId = await mirrorDebtsByShareId(this.debtLoanRepo, expenses);

    // The same map is handed to every expense rather than sliced per expense:
    // `fromDomain` looks up only its own share ids, so slicing would allocate
    // N maps to answer the same questions.
    return expenses.map((expense) => ({ expense, debtsByShareId }));
  }
}
