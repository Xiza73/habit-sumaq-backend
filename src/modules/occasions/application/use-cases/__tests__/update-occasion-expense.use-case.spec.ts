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
import { type UpdateOccasionExpenseDto } from '../../dto/update-occasion-expense.dto';
import { type OccasionDebtGenerator } from '../../services/occasion-debt-generator';
import { UpdateOccasionExpenseUseCase } from '../update-occasion-expense.use-case';

describe('UpdateOccasionExpenseUseCase', () => {
  let repo: OccasionRepoMock;
  let expenseRepo: ExpenseRepoMock;
  let debtRepo: DebtRepoMock;
  let paymentRepo: PaymentRepoMock;
  let debtGenerator: jest.Mocked<Pick<OccasionDebtGenerator, 'generate'>>;
  let dataSource: ReturnType<typeof buildDataSourceMock>;
  let logger: ReturnType<typeof buildMockPinoLogger>;
  let useCase: UpdateOccasionExpenseUseCase;

  const USER = 'user-1';

  /** 200 split between the user (100) and Ana (100), paid by the user. */
  function storedExpense() {
    return buildExpense({
      id: 'e-1',
      userId: USER,
      occasionId: 'o-1',
      amount: 200,
      paidBy: null,
      shares: [
        buildShare({ id: 's-me', expenseId: 'e-1', reference: 'Mateo', amount: 100, isMe: true }),
        buildShare({ id: 's-ana', expenseId: 'e-1', reference: 'Ana', amount: 100 }),
      ],
    });
  }

  beforeEach(() => {
    repo = buildOccasionRepoMock();
    repo.findById.mockResolvedValue(buildOccasion({ id: 'o-1', userId: USER }));
    expenseRepo = buildExpenseRepoMock();
    expenseRepo.findById.mockResolvedValue(storedExpense());
    debtRepo = buildDebtRepoMock();
    paymentRepo = buildPaymentRepoMock();
    debtGenerator = { generate: jest.fn().mockResolvedValue(1) };
    dataSource = buildDataSourceMock();
    logger = buildMockPinoLogger();
    useCase = new UpdateOccasionExpenseUseCase(
      repo,
      expenseRepo,
      debtRepo as unknown as DebtLoanRepository,
      paymentRepo as unknown as DebtLoanPaymentRepository,
      debtGenerator as unknown as OccasionDebtGenerator,
      dataSource as unknown as DataSource,
      logger as unknown as PinoLogger,
    );
  });

  const run = (dto: UpdateOccasionExpenseDto) => useCase.execute('o-1', 'e-1', USER, dto);

  describe('guards', () => {
    it('404s when the expense belongs to another occasion', async () => {
      // A user editing their OWN expense through the wrong occasion's URL would
      // otherwise succeed, and the response would claim it belongs to an
      // occasion it does not.
      expenseRepo.findById.mockResolvedValue(
        buildExpense({ id: 'e-1', userId: USER, occasionId: 'other-occasion' }),
      );

      await expect(run({ description: 'Otra cosa' })).rejects.toMatchObject({
        code: 'OCCASION_EXPENSE_NOT_FOUND',
        errorCode: 'OCCS_006',
      });
    });

    it('404s when the expense belongs to another user', async () => {
      expenseRepo.findById.mockResolvedValue(
        buildExpense({ id: 'e-1', userId: 'someone-else', occasionId: 'o-1' }),
      );

      await expect(run({ description: 'Otra cosa' })).rejects.toMatchObject({
        code: 'OCCASION_EXPENSE_NOT_FOUND',
      });
    });
  });

  describe('metadata-only edits leave the debts alone', () => {
    it.each([
      ['description', { description: 'Cena del sábado' }],
      ['date', { date: '2026-12-21' }],
      ['categoryId', { categoryId: 'cat-1' }],
    ])('does not regenerate for a %s change', async (_label, dto) => {
      await run(dto as UpdateOccasionExpenseDto);

      expect(expenseRepo.save).toHaveBeenCalledWith(expect.anything(), FAKE_MGR);
      expect(expenseRepo.saveWithShares).not.toHaveBeenCalled();
      expect(debtGenerator.generate).not.toHaveBeenCalled();
      // No regeneration means no reason to even look for payments.
      expect(paymentRepo.existsForDebtLoanIds).not.toHaveBeenCalled();
    });

    it('does not regenerate when the shares are re-sent UNCHANGED', async () => {
      // A client that PATCHes the whole object back would otherwise wipe and
      // rebuild every debt, and get a 409 for an edit that changed nothing.
      await run({
        shares: [
          { reference: 'Mateo', amount: 100, isMe: true },
          { reference: 'Ana', amount: 100 },
        ],
      });

      expect(expenseRepo.saveWithShares).not.toHaveBeenCalled();
      expect(debtGenerator.generate).not.toHaveBeenCalled();
    });

    it('compares the split by value, ignoring order and case', async () => {
      await run({
        shares: [
          { reference: 'ana', amount: 100 },
          { reference: 'Mateo', amount: 100, isMe: true },
        ],
      });

      expect(expenseRepo.saveWithShares).not.toHaveBeenCalled();
    });
  });

  describe('edits that change who owes what DO regenerate', () => {
    it.each([
      [
        'a different split',
        {
          shares: [
            { reference: 'Mateo', amount: 50, isMe: true },
            { reference: 'Ana', amount: 150 },
          ],
        },
      ],
      [
        'a different amount',
        {
          amount: 300,
          shares: [
            { reference: 'Mateo', amount: 150, isMe: true },
            { reference: 'Ana', amount: 150 },
          ],
        },
      ],
      ['a different payer', { paidBy: 'Ana' }],
    ])('regenerates for %s', async (_label, dto) => {
      await run(dto as UpdateOccasionExpenseDto);

      expect(expenseRepo.saveWithShares).toHaveBeenCalledWith(expect.anything(), FAKE_MGR);
      expect(expenseRepo.save).not.toHaveBeenCalled();
      expect(debtGenerator.generate).toHaveBeenCalledTimes(1);
    });

    it('regenerates when a new participant joins', async () => {
      await run({
        amount: 300,
        shares: [
          { reference: 'Mateo', amount: 100, isMe: true },
          { reference: 'Ana', amount: 100 },
          { reference: 'Luis', amount: 100 },
        ],
      });

      expect(expenseRepo.saveWithShares).toHaveBeenCalled();
    });

    it('refuses when a debt to regenerate already has payments', async () => {
      debtRepo.findBySourceOccasionShareIds.mockResolvedValue([
        buildDebtLoan({ id: 'd-ana', sourceOccasionShareId: 's-ana' }),
      ]);
      paymentRepo.existsForDebtLoanIds.mockResolvedValue(true);

      await expect(run({ paidBy: 'Ana' })).rejects.toMatchObject({
        code: 'OCCASION_DEBTS_HAVE_PAYMENTS',
        errorCode: 'OCCS_008',
      });

      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('looks up the debts of the OLD shares, not the new ones', async () => {
      // The new shares have ids that do not exist yet — looking those up would
      // always find nothing and the payment check would never fire.
      await run({
        shares: [
          { reference: 'Mateo', amount: 50, isMe: true },
          { reference: 'Ana', amount: 150 },
        ],
      });

      expect(debtRepo.findBySourceOccasionShareIds).toHaveBeenCalledWith(['s-me', 's-ana']);
    });
  });

  describe('re-validates the MERGED result', () => {
    it('rejects an amount change that leaves the shares short', async () => {
      // Changing `amount` alone breaks `sum(shares) == amount` just as
      // thoroughly as changing the shares.
      await expect(run({ amount: 500 })).rejects.toMatchObject({
        code: 'OCCASION_SHARES_DO_NOT_BALANCE',
      });
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('rejects shares that do not match the stored amount', async () => {
      await expect(run({ shares: [{ reference: 'Ana', amount: 50 }] })).rejects.toMatchObject({
        code: 'OCCASION_SHARES_DO_NOT_BALANCE',
      });
    });

    it('rejects naming the user as the payer', async () => {
      await expect(run({ paidBy: 'Mateo' })).rejects.toMatchObject({
        code: 'OCCASION_PAYER_IS_OWN_SHARE',
      });
    });
  });

  it('clears the payer when paidBy is explicitly null', async () => {
    expenseRepo.findById.mockResolvedValue(
      buildExpense({
        id: 'e-1',
        userId: USER,
        occasionId: 'o-1',
        amount: 200,
        paidBy: 'Ana',
        shares: [
          buildShare({ id: 's-me', expenseId: 'e-1', reference: 'Mateo', amount: 100, isMe: true }),
          buildShare({ id: 's-ana', expenseId: 'e-1', reference: 'Ana', amount: 100 }),
        ],
      }),
    );

    const { expense } = await run({ paidBy: null });

    expect(expense.paidBy).toBeNull();
    expect(expenseRepo.saveWithShares).toHaveBeenCalled();
  });

  it('logs whether it regenerated', async () => {
    debtRepo.findBySourceOccasionShareIds.mockResolvedValue([
      buildDebtLoan({ id: 'd-ana', sourceOccasionShareId: 's-ana' }),
    ]);
    debtGenerator.generate.mockResolvedValue(2);

    await run({ paidBy: 'Ana' });

    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'occasion_expense.updated',
        regenerated: true,
        debtsReplaced: 1,
        debtsCreated: 2,
      }),
      'occasion_expense.updated',
    );
  });
});
