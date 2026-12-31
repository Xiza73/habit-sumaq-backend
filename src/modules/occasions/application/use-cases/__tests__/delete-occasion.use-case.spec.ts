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
import { DeleteOccasionUseCase } from '../delete-occasion.use-case';

describe('DeleteOccasionUseCase', () => {
  let repo: OccasionRepoMock;
  let expenseRepo: ExpenseRepoMock;
  let debtRepo: DebtRepoMock;
  let paymentRepo: PaymentRepoMock;
  let dataSource: ReturnType<typeof buildDataSourceMock>;
  let logger: ReturnType<typeof buildMockPinoLogger>;
  let useCase: DeleteOccasionUseCase;

  const USER = 'user-1';

  beforeEach(() => {
    repo = buildOccasionRepoMock();
    repo.findById.mockResolvedValue(buildOccasion({ id: 'o-1', userId: USER }));
    expenseRepo = buildExpenseRepoMock();
    debtRepo = buildDebtRepoMock();
    paymentRepo = buildPaymentRepoMock();
    dataSource = buildDataSourceMock();
    logger = buildMockPinoLogger();
    useCase = new DeleteOccasionUseCase(
      repo,
      expenseRepo,
      debtRepo as unknown as DebtLoanRepository,
      paymentRepo as unknown as DebtLoanPaymentRepository,
      dataSource as unknown as DataSource,
      logger as unknown as PinoLogger,
    );
  });

  it('404s for an occasion that belongs to someone else', async () => {
    repo.findById.mockResolvedValue(buildOccasion({ id: 'o-1', userId: 'someone-else' }));

    await expect(useCase.execute('o-1', USER)).rejects.toMatchObject({
      code: 'OCCASION_NOT_FOUND',
    });
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('soft-deletes the debts, the expenses and the occasion, all in one transaction', async () => {
    expenseRepo.findByOccasionId.mockResolvedValue([
      buildExpense({ id: 'e-1', shares: [buildShare({ id: 's-1' })] }),
      buildExpense({ id: 'e-2', shares: [buildShare({ id: 's-2' })] }),
    ]);
    debtRepo.findBySourceOccasionShareIds.mockResolvedValue([
      buildDebtLoan({ id: 'd-1', sourceOccasionShareId: 's-1' }),
      buildDebtLoan({ id: 'd-2', sourceOccasionShareId: 's-2' }),
    ]);

    await useCase.execute('o-1', USER);

    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(debtRepo.softDelete).toHaveBeenCalledWith('d-1', FAKE_MGR);
    expect(debtRepo.softDelete).toHaveBeenCalledWith('d-2', FAKE_MGR);
    expect(expenseRepo.softDeleteById).toHaveBeenCalledWith('e-1', FAKE_MGR);
    expect(expenseRepo.softDeleteById).toHaveBeenCalledWith('e-2', FAKE_MGR);
    expect(repo.softDeleteById).toHaveBeenCalledWith('o-1', FAKE_MGR);
  });

  it('looks up the debts of EVERY expense in one query', async () => {
    expenseRepo.findByOccasionId.mockResolvedValue([
      buildExpense({ id: 'e-1', shares: [buildShare({ id: 's-1' }), buildShare({ id: 's-2' })] }),
      buildExpense({ id: 'e-2', shares: [buildShare({ id: 's-3' })] }),
    ]);

    await useCase.execute('o-1', USER);

    expect(debtRepo.findBySourceOccasionShareIds).toHaveBeenCalledTimes(1);
    expect(debtRepo.findBySourceOccasionShareIds).toHaveBeenCalledWith(['s-1', 's-2', 's-3']);
  });

  it('refuses when a generated debt already has payments, before opening the transaction', async () => {
    // Deleting it would be deleting money that actually moved.
    expenseRepo.findByOccasionId.mockResolvedValue([
      buildExpense({ id: 'e-1', shares: [buildShare({ id: 's-1' })] }),
    ]);
    debtRepo.findBySourceOccasionShareIds.mockResolvedValue([
      buildDebtLoan({ id: 'd-1', sourceOccasionShareId: 's-1' }),
    ]);
    paymentRepo.existsForDebtLoanIds.mockResolvedValue(true);

    await expect(useCase.execute('o-1', USER)).rejects.toMatchObject({
      code: 'OCCASION_DEBTS_HAVE_PAYMENTS',
      errorCode: 'OCCS_008',
    });

    expect(dataSource.transaction).not.toHaveBeenCalled();
    expect(repo.softDeleteById).not.toHaveBeenCalled();
  });

  it('deletes an occasion with no expenses at all', async () => {
    expenseRepo.findByOccasionId.mockResolvedValue([]);

    await useCase.execute('o-1', USER);

    expect(repo.softDeleteById).toHaveBeenCalledWith('o-1', FAKE_MGR);
    expect(debtRepo.softDelete).not.toHaveBeenCalled();
  });

  it('logs what it cascaded', async () => {
    expenseRepo.findByOccasionId.mockResolvedValue([
      buildExpense({ id: 'e-1', shares: [buildShare({ id: 's-1' })] }),
    ]);
    debtRepo.findBySourceOccasionShareIds.mockResolvedValue([
      buildDebtLoan({ id: 'd-1', sourceOccasionShareId: 's-1' }),
    ]);

    await useCase.execute('o-1', USER);

    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'occasion.deleted',
        cascadedExpenses: 1,
        cascadedDebts: 1,
      }),
      'occasion.deleted',
    );
  });
});
