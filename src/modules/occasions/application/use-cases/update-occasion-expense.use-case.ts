import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { DataSource } from 'typeorm';

import { DomainException } from '@common/exceptions/domain.exception';
import { DebtLoanRepository } from '@modules/debts-loans/domain/debt-loan.repository';
import { DebtLoanPaymentRepository } from '@modules/debts-loans/domain/debt-loan-payment.repository';

import { OccasionRepository } from '../../domain/occasion.repository';
import { OccasionExpense } from '../../domain/occasion-expense.entity';
import { OccasionExpenseRepository } from '../../domain/occasion-expense.repository';
import { OccasionShare } from '../../domain/occasion-share.entity';
import { type UpdateOccasionExpenseDto } from '../dto/update-occasion-expense.dto';
import { loadOwnedExpense, loadOwnedOccasion } from '../services/occasion-access';
import { OccasionDebtGenerator } from '../services/occasion-debt-generator';

import {
  mirrorDebtsByShareId,
  type OccasionExpenseWithDebts,
} from './list-occasion-expenses.use-case';

/**
 * Whether two share sets describe the same split.
 *
 * Compared by VALUE, not by id, because the client sends names and amounts —
 * it has no ids to send. Without this, a client that PATCHes the whole object
 * back (unchanged shares included) would regenerate every debt, and get a 409
 * for an edit that changed nothing about who owes what.
 *
 * `reference` is a key within one expense (duplicates are already rejected), so
 * sorting by it makes the comparison order-independent.
 */
function sameSplit(a: readonly OccasionShare[], b: readonly OccasionShare[]): boolean {
  if (a.length !== b.length) return false;
  const key = (s: OccasionShare) =>
    `${s.reference.trim().toLowerCase()}|${Math.round(s.amount * 100)}|${s.isMe}`;
  const left = a.map(key).sort();
  const right = b.map(key).sort();
  return left.every((value, i) => value === right[i]);
}

@Injectable()
export class UpdateOccasionExpenseUseCase {
  constructor(
    private readonly repo: OccasionRepository,
    private readonly expenseRepo: OccasionExpenseRepository,
    private readonly debtLoanRepo: DebtLoanRepository,
    private readonly paymentRepo: DebtLoanPaymentRepository,
    private readonly debtGenerator: OccasionDebtGenerator,
    private readonly dataSource: DataSource,
    @InjectPinoLogger(UpdateOccasionExpenseUseCase.name)
    private readonly logger: PinoLogger,
  ) {}

  async execute(
    occasionId: string,
    expenseId: string,
    userId: string,
    dto: UpdateOccasionExpenseDto,
  ): Promise<OccasionExpenseWithDebts> {
    const occasion = await loadOwnedOccasion(this.repo, occasionId, userId);
    const expense = await loadOwnedExpense(this.expenseRepo, expenseId, occasionId, userId);

    const nextAmount = dto.amount ?? expense.amount;
    const nextPaidBy = dto.paidBy !== undefined ? (dto.paidBy ?? null) : expense.paidBy;
    const nextShares =
      dto.shares !== undefined
        ? dto.shares.map(
            (s) =>
              new OccasionShare(randomUUID(), expenseId, s.reference, s.amount, s.isMe ?? false),
          )
        : expense.shares;

    // Re-validated over the MERGED result, always — not only when `shares` was
    // sent. Changing `amount` alone breaks `sum(shares) == amount` just as
    // thoroughly, and this is the one place that invariant is checked.
    OccasionExpense.assertSharesAreValid(nextAmount, nextShares);
    OccasionExpense.assertPayerIsNotMe(nextPaidBy, nextShares);

    const splitChanged = dto.shares !== undefined && !sameSplit(expense.shares, nextShares);
    const needsRegeneration =
      splitChanged || nextAmount !== expense.amount || nextPaidBy !== expense.paidBy;

    const debts = needsRegeneration
      ? await this.debtLoanRepo.findBySourceOccasionShareIds(expense.shares.map((s) => s.id))
      : [];

    if (
      needsRegeneration &&
      (await this.paymentRepo.existsForDebtLoanIds(debts.map((d) => d.id)))
    ) {
      throw new DomainException(
        'OCCASION_DEBTS_HAVE_PAYMENTS',
        'Este gasto generó deudas con pagos registrados. Revierte esos pagos antes de editarlo.',
      );
    }

    expense.description = dto.description ?? expense.description;
    expense.amount = nextAmount;
    expense.date = dto.date ?? expense.date;
    expense.categoryId = dto.categoryId !== undefined ? dto.categoryId : expense.categoryId;
    expense.paidBy = nextPaidBy;
    expense.shares = nextShares;
    expense.updatedAt = new Date();

    let debtsCreated = 0;
    let persisted: OccasionExpense;

    await this.dataSource.transaction(async (manager) => {
      if (needsRegeneration) {
        // `saveWithShares` wipes the old share rows, and
        // `FK_debts_loans_occasion_shares` is ON DELETE CASCADE, so the stale
        // debts go with them — no explicit delete needed, and none possible to
        // forget.
        persisted = await this.expenseRepo.saveWithShares(expense, manager);
        debtsCreated = await this.debtGenerator.generate(manager, occasion, persisted);
      } else {
        // ponytail: metadata-only edits leave the generated debts' description
        // showing the OLD text, since it is baked in at creation. Cosmetic —
        // the amounts and references stay correct. Upgrade path, if it ever
        // bothers anyone: a `DebtLoanRepository.relabelBySourceShareIds`,
        // rather than regenerating and losing payment history over a typo.
        persisted = await this.expenseRepo.save(expense, manager);
      }
    });

    this.logger.info(
      {
        event: 'occasion_expense.updated',
        occasionId,
        expenseId,
        userId,
        regenerated: needsRegeneration,
        debtsReplaced: debts.length,
        debtsCreated,
      },
      'occasion_expense.updated',
    );

    const debtsByShareId = await mirrorDebtsByShareId(this.debtLoanRepo, [persisted!]);
    return { expense: persisted!, debtsByShareId };
  }
}
