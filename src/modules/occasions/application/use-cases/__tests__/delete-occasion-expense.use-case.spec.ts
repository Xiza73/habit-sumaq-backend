import { type PinoLogger } from 'nestjs-pino';
import { type DataSource } from 'typeorm';

import { buildMockPinoLogger } from '@common/__tests__/pino-logger.mock';
import { buildDebtLoan } from '@modules/debts-loans/domain/__tests__/debt-loan.factory';
import { type DebtLoanRepository } from '@modules/debts-loans/domain/debt-loan.repository';
import { type DebtLoanPaymentRepository } from '@modules/debts-loans/domain/debt-loan-payment.repository';

import {
  buildExpense,
  buildOccasion,
  buildShare,
} from '../../../domain/__tests__/occasion.factory';
import {
  buildDataSourceMock,
  buildDebtRepoMock,
  buildExpenseRepoMock,
  buildOccasionRepoMock,
  buildPaymentRepoMock,
  type DebtRepoMock,
  type ExpenseRepoMock,
  FAKE_MGR,
  type OccasionRepoMock,
  type PaymentRepoMock,
} from '../../../domain/__tests__/occasion.mocks';
import { DeleteOccasionExpenseUseCase } from '../delete-occasion-expense.use-case';

describe('DeleteOccasionExpenseUseCase', () => {
  let repo: OccasionRepoMock;
  let expenseRepo: ExpenseRepoMock;
  let debtRepo: DebtRepoMock;
  let paymentRepo: PaymentRepoMock;
  let dataSource: ReturnType<typeof buildDataSourceMock>;
  let logger: ReturnType<typeof buildMockPinoLogger>;
  let useCase: DeleteOccasionExpenseUseCase;

  const USER = 'user-1';

  beforeEach(() => {
    repo = buildOccasionRepoMock();
    repo.findById.mockResolvedValue(buildOccasion({ id: 'o-1', userId: USER }));
    expenseRepo = buildExpenseRepoMock();
    expenseRepo.findById.mockResolvedValue(
      buildExpense({
        id: 'e-1',
        userId: USER,
        occasionId: 'o-1',
        shares: [buildShare({ id: 's-me', isMe: true }), buildShare({ id: 's-ana' })],
      }),
    );
    debtRepo = buildDebtRepoMock();
    paymentRepo = buildPaymentRepoMock();
    dataSource = buildDataSourceMock();
    logger = buildMockPinoLogger();
    useCase = new DeleteOccasionExpenseUseCase(
      repo,
      expenseRepo,
      debtRepo as unknown as DebtLoanRepository,
      paymentRepo as unknown as DebtLoanPaymentRepository,
      dataSource as unknown as DataSource,
      logger as unknown as PinoLogger,
    );
  });

  it('404s for an expense that belongs to another occasion', async () => {
    expenseRepo.findById.mockResolvedValue(
      buildExpense({ id: 'e-1', userId: USER, occasionId: 'other' }),
    );

    await expect(useCase.execute('o-1', 'e-1', USER)).rejects.toMatchObject({
      code: 'OCCASION_EXPENSE_NOT_FOUND',
    });
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('closes the generated debts EXPLICITLY — soft delete does not cascade', async () => {
    // A real DELETE cascades through the FK. A soft delete does not, so without
    // this the debts survive in Debts and Loans pointing at an expense the user
    // already deleted.
    debtRepo.findBySourceOccasionShareIds.mockResolvedValue([
      buildDebtLoan({ id: 'd-ana', sourceOccasionShareId: 's-ana' }),
    ]);

    await useCase.execute('o-1', 'e-1', USER);

    expect(debtRepo.softDelete).toHaveBeenCalledWith('d-ana', FAKE_MGR);
    expect(expenseRepo.softDeleteById).toHaveBeenCalledWith('e-1', FAKE_MGR);
    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
  });

  it('refuses when a generated debt already has payments', async () => {
    debtRepo.findBySourceOccasionShareIds.mockResolvedValue([
      buildDebtLoan({ id: 'd-ana', sourceOccasionShareId: 's-ana' }),
    ]);
    paymentRepo.existsForDebtLoanIds.mockResolvedValue(true);

    await expect(useCase.execute('o-1', 'e-1', USER)).rejects.toMatchObject({
      code: 'OCCASION_DEBTS_HAVE_PAYMENTS',
      errorCode: 'OCCS_008',
    });

    expect(dataSource.transaction).not.toHaveBeenCalled();
    expect(expenseRepo.softDeleteById).not.toHaveBeenCalled();
  });

  it('deletes an expense that generated no debts at all', async () => {
    debtRepo.findBySourceOccasionShareIds.mockResolvedValue([]);

    await useCase.execute('o-1', 'e-1', USER);

    expect(expenseRepo.softDeleteById).toHaveBeenCalledWith('e-1', FAKE_MGR);
    expect(debtRepo.softDelete).not.toHaveBeenCalled();
  });

  it('logs what it cascaded', async () => {
    debtRepo.findBySourceOccasionShareIds.mockResolvedValue([
      buildDebtLoan({ id: 'd-ana', sourceOccasionShareId: 's-ana' }),
    ]);

    await useCase.execute('o-1', 'e-1', USER);

    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'occasion_expense.deleted', cascadedDebts: 1 }),
      'occasion_expense.deleted',
    );
  });
});
