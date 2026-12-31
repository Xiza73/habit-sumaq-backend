import { Injectable } from '@nestjs/common';

import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { DataSource } from 'typeorm';

import { DomainException } from '@common/exceptions/domain.exception';
import { DebtLoanRepository } from '@modules/debts-loans/domain/debt-loan.repository';
import { DebtLoanPaymentRepository } from '@modules/debts-loans/domain/debt-loan-payment.repository';

import { OccasionRepository } from '../../domain/occasion.repository';
import { OccasionExpenseRepository } from '../../domain/occasion-expense.repository';
import { loadOwnedExpense, loadOwnedOccasion } from '../services/occasion-access';

@Injectable()
export class DeleteOccasionExpenseUseCase {
  constructor(
    private readonly repo: OccasionRepository,
    private readonly expenseRepo: OccasionExpenseRepository,
    private readonly debtLoanRepo: DebtLoanRepository,
    private readonly paymentRepo: DebtLoanPaymentRepository,
    private readonly dataSource: DataSource,
    @InjectPinoLogger(DeleteOccasionExpenseUseCase.name)
    private readonly logger: PinoLogger,
  ) {}

  async execute(occasionId: string, expenseId: string, userId: string): Promise<void> {
    await loadOwnedOccasion(this.repo, occasionId, userId);
    const expense = await loadOwnedExpense(this.expenseRepo, expenseId, occasionId, userId);

    const debts = await this.debtLoanRepo.findBySourceOccasionShareIds(
      expense.shares.map((s) => s.id),
    );

    if (await this.paymentRepo.existsForDebtLoanIds(debts.map((d) => d.id))) {
      throw new DomainException(
        'OCCASION_DEBTS_HAVE_PAYMENTS',
        'Este gasto generó deudas con pagos registrados. Revierte esos pagos antes de borrarlo.',
      );
    }

    await this.dataSource.transaction(async (manager) => {
      // Soft delete does NOT cascade — that is a database-level behaviour of
      // real DELETEs. The debts have to be closed explicitly, or they survive
      // in Debts and Loans pointing at an expense the user already deleted.
      for (const debt of debts) {
        await this.debtLoanRepo.softDelete(debt.id, manager);
      }
      await this.expenseRepo.softDeleteById(expenseId, manager);
    });

    this.logger.info(
      {
        event: 'occasion_expense.deleted',
        occasionId,
        expenseId,
        userId,
        cascadedDebts: debts.length,
      },
      'occasion_expense.deleted',
    );
  }
}
