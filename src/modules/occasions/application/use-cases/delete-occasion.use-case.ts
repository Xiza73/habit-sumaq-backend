import { Injectable } from '@nestjs/common';

import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { DataSource } from 'typeorm';

import { DomainException } from '@common/exceptions/domain.exception';
import { DebtLoanRepository } from '@modules/debts-loans/domain/debt-loan.repository';
import { DebtLoanPaymentRepository } from '@modules/debts-loans/domain/debt-loan-payment.repository';

import { OccasionRepository } from '../../domain/occasion.repository';
import { OccasionExpenseRepository } from '../../domain/occasion-expense.repository';
import { loadOwnedOccasion } from '../services/occasion-access';

@Injectable()
export class DeleteOccasionUseCase {
  constructor(
    private readonly repo: OccasionRepository,
    private readonly expenseRepo: OccasionExpenseRepository,
    private readonly debtLoanRepo: DebtLoanRepository,
    private readonly paymentRepo: DebtLoanPaymentRepository,
    private readonly dataSource: DataSource,
    @InjectPinoLogger(DeleteOccasionUseCase.name)
    private readonly logger: PinoLogger,
  ) {}

  async execute(id: string, userId: string): Promise<void> {
    await loadOwnedOccasion(this.repo, id, userId);

    const expenses = await this.expenseRepo.findByOccasionId(id);
    const shareIds = expenses.flatMap((e) => e.shares.map((s) => s.id));
    const debts = await this.debtLoanRepo.findBySourceOccasionShareIds(shareIds);
    const debtIds = debts.map((d) => d.id);

    // Checked BEFORE opening the transaction: nothing has been written yet, so
    // the refusal costs no rollback. Deleting a debt with payments against it
    // would be deleting money that actually moved — the user has to settle or
    // revert those payments first and decide for themselves.
    if (await this.paymentRepo.existsForDebtLoanIds(debtIds)) {
      throw new DomainException(
        'OCCASION_DEBTS_HAVE_PAYMENTS',
        'Hay deudas de esta ocasión con pagos registrados. Revierte esos pagos antes de borrarla.',
      );
    }

    await this.dataSource.transaction(async (manager) => {
      // Debts first, expenses next, occasion last: unwinding from the leaves
      // means no intermediate state where a surviving row points at a deleted
      // parent, in case the transaction is read mid-flight by another session.
      for (const debt of debts) {
        await this.debtLoanRepo.softDelete(debt.id, manager);
      }
      for (const expense of expenses) {
        await this.expenseRepo.softDeleteById(expense.id, manager);
      }
      await this.repo.softDeleteById(id, manager);
    });

    this.logger.info(
      {
        event: 'occasion.deleted',
        occasionId: id,
        userId,
        cascadedExpenses: expenses.length,
        cascadedDebts: debts.length,
      },
      'occasion.deleted',
    );
  }
}
