import { randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { DataSource } from 'typeorm';

import { DebtLoanRepository } from '@modules/debts-loans/domain/debt-loan.repository';

import { OccasionRepository } from '../../domain/occasion.repository';
import { OccasionExpense } from '../../domain/occasion-expense.entity';
import { OccasionExpenseRepository } from '../../domain/occasion-expense.repository';
import { OccasionShare } from '../../domain/occasion-share.entity';
import { type CreateOccasionExpenseDto } from '../dto/create-occasion-expense.dto';
import { loadOwnedOccasion } from '../services/occasion-access';
import { OccasionDebtGenerator } from '../services/occasion-debt-generator';

import {
  mirrorDebtsByShareId,
  type OccasionExpenseWithDebts,
} from './list-occasion-expenses.use-case';

@Injectable()
export class CreateOccasionExpenseUseCase {
  constructor(
    private readonly repo: OccasionRepository,
    private readonly expenseRepo: OccasionExpenseRepository,
    private readonly debtLoanRepo: DebtLoanRepository,
    private readonly debtGenerator: OccasionDebtGenerator,
    private readonly dataSource: DataSource,
    @InjectPinoLogger(CreateOccasionExpenseUseCase.name)
    private readonly logger: PinoLogger,
  ) {}

  async execute(
    occasionId: string,
    userId: string,
    dto: CreateOccasionExpenseDto,
  ): Promise<OccasionExpenseWithDebts> {
    const occasion = await loadOwnedOccasion(this.repo, occasionId, userId);

    const expenseId = randomUUID();
    const paidBy = dto.paidBy ?? null;
    const shares = dto.shares.map(
      (s) => new OccasionShare(randomUUID(), expenseId, s.reference, s.amount, s.isMe ?? false),
    );

    // Validated BEFORE the transaction opens. These are the set-level rules a
    // per-field validator cannot see and a CHECK constraint cannot either: the
    // sum, the single own share, the duplicate participant, the payer who is
    // also yourself.
    OccasionExpense.assertSharesAreValid(dto.amount, shares);
    OccasionExpense.assertPayerIsNotMe(paidBy, shares);

    const now = new Date();
    const expense = new OccasionExpense(
      expenseId,
      userId,
      occasionId,
      dto.description,
      dto.amount,
      dto.date,
      dto.categoryId ?? null,
      paidBy,
      now,
      now,
      null,
      shares,
    );

    let debtsCreated = 0;
    let persisted: OccasionExpense;

    await this.dataSource.transaction(async (manager) => {
      persisted = await this.expenseRepo.saveWithShares(expense, manager);
      // Same transaction as the expense, by design: a debt row whose share
      // never landed points at nothing, and an expense whose debts never
      // landed quietly tells the user nobody owes them.
      debtsCreated = await this.debtGenerator.generate(manager, occasion, persisted);
    });

    this.logger.info(
      {
        event: 'occasion_expense.created',
        occasionId,
        expenseId,
        userId,
        amount: dto.amount,
        shareCount: shares.length,
        paidByOther: paidBy !== null,
        debtsCreated,
      },
      'occasion_expense.created',
    );

    const debtsByShareId = await mirrorDebtsByShareId(this.debtLoanRepo, [persisted!]);
    return { expense: persisted!, debtsByShareId };
  }
}
