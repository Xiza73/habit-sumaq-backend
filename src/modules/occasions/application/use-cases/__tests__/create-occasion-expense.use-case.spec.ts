import { type PinoLogger } from 'nestjs-pino';
import { type DataSource } from 'typeorm';

import { buildMockPinoLogger } from '@common/__tests__/pino-logger.mock';
import { Currency } from '@common/enums/currency.enum';
import { type DebtLoanRepository } from '@modules/debts-loans/domain/debt-loan.repository';

import { buildOccasion } from '../../../domain/__tests__/occasion.factory';
import {
  buildDataSourceMock,
  buildDebtRepoMock,
  buildExpenseRepoMock,
  buildOccasionRepoMock,
  type DebtRepoMock,
  type ExpenseRepoMock,
  FAKE_MGR,
  type OccasionRepoMock,
} from '../../../domain/__tests__/occasion.mocks';
import { type CreateOccasionExpenseDto } from '../../dto/create-occasion-expense.dto';
import { type OccasionDebtGenerator } from '../../services/occasion-debt-generator';
import { CreateOccasionExpenseUseCase } from '../create-occasion-expense.use-case';

describe('CreateOccasionExpenseUseCase', () => {
  let repo: OccasionRepoMock;
  let expenseRepo: ExpenseRepoMock;
  let debtRepo: DebtRepoMock;
  let debtGenerator: jest.Mocked<Pick<OccasionDebtGenerator, 'generate'>>;
  let dataSource: ReturnType<typeof buildDataSourceMock>;
  let logger: ReturnType<typeof buildMockPinoLogger>;
  let useCase: CreateOccasionExpenseUseCase;

  const USER = 'user-1';
  const dto = (over: Partial<CreateOccasionExpenseDto> = {}): CreateOccasionExpenseDto => ({
    description: 'Cena del viernes',
    amount: 200,
    date: '2026-12-20',
    shares: [
      { reference: 'Mateo', amount: 100, isMe: true },
      { reference: 'Ana', amount: 100 },
    ],
    ...over,
  });

  beforeEach(() => {
    repo = buildOccasionRepoMock();
    repo.findById.mockResolvedValue(
      buildOccasion({ id: 'o-1', userId: USER, currency: Currency.PEN }),
    );
    expenseRepo = buildExpenseRepoMock();
    debtRepo = buildDebtRepoMock();
    debtGenerator = { generate: jest.fn().mockResolvedValue(1) };
    dataSource = buildDataSourceMock();
    logger = buildMockPinoLogger();
    useCase = new CreateOccasionExpenseUseCase(
      repo,
      expenseRepo,
      debtRepo as unknown as DebtLoanRepository,
      debtGenerator as unknown as OccasionDebtGenerator,
      dataSource as unknown as DataSource,
      logger as unknown as PinoLogger,
    );
  });

  it('404s for an occasion that belongs to someone else', async () => {
    repo.findById.mockResolvedValue(buildOccasion({ id: 'o-1', userId: 'someone-else' }));

    await expect(useCase.execute('o-1', USER, dto())).rejects.toMatchObject({
      code: 'OCCASION_NOT_FOUND',
    });
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('writes the expense and generates its debts in the SAME transaction', async () => {
    // A debt row whose share never landed points at nothing, and an expense
    // whose debts never landed quietly tells the user nobody owes them.
    await useCase.execute('o-1', USER, dto());

    expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    expect(expenseRepo.saveWithShares).toHaveBeenCalledWith(expect.anything(), FAKE_MGR);
    expect(debtGenerator.generate).toHaveBeenCalledWith(
      FAKE_MGR,
      expect.anything(),
      expect.anything(),
    );
  });

  it('gives every share its own id, all pointing at the new expense', async () => {
    const { expense } = await useCase.execute('o-1', USER, dto());

    const ids = expense.shares.map((s) => s.id);
    expect(new Set(ids).size).toBe(2);
    expect(expense.shares.every((s) => s.expenseId === expense.id)).toBe(true);
  });

  it('defaults isMe to false when omitted', async () => {
    const { expense } = await useCase.execute(
      'o-1',
      USER,
      dto({ shares: [{ reference: 'Ana', amount: 200 }] }),
    );

    expect(expense.shares[0].isMe).toBe(false);
  });

  describe('validates the set BEFORE opening the transaction', () => {
    it.each([
      [
        'shares that do not add up',
        { amount: 200, shares: [{ reference: 'Ana', amount: 150 }] },
        'OCCASION_SHARES_DO_NOT_BALANCE',
      ],
      [
        'two shares marked as the user',
        {
          amount: 200,
          shares: [
            { reference: 'Mateo', amount: 100, isMe: true },
            { reference: 'Luis', amount: 100, isMe: true },
          ],
        },
        'OCCASION_MULTIPLE_OWN_SHARES',
      ],
      [
        'duplicate participants',
        {
          amount: 200,
          shares: [
            { reference: 'Ana', amount: 100 },
            { reference: 'ANA', amount: 100 },
          ],
        },
        'OCCASION_DUPLICATE_SHARE',
      ],
      [
        'a payer who is the user themselves',
        {
          amount: 200,
          paidBy: 'Mateo',
          shares: [
            { reference: 'Mateo', amount: 100, isMe: true },
            { reference: 'Ana', amount: 100 },
          ],
        },
        'OCCASION_PAYER_IS_OWN_SHARE',
      ],
    ])('rejects %s', async (_label, over, code) => {
      await expect(
        useCase.execute('o-1', USER, dto(over as Partial<CreateOccasionExpenseDto>)),
      ).rejects.toMatchObject({ code });

      expect(dataSource.transaction).not.toHaveBeenCalled();
      expect(expenseRepo.saveWithShares).not.toHaveBeenCalled();
    });
  });

  it('normalises an omitted paidBy to null, meaning the user paid', async () => {
    const { expense } = await useCase.execute('o-1', USER, dto());

    expect(expense.paidBy).toBeNull();
    expect(expense.paidByOther).toBe(false);
  });

  it('logs the creation with the debt count the generator reported', async () => {
    debtGenerator.generate.mockResolvedValue(3);

    await useCase.execute('o-1', USER, dto({ paidBy: 'Ana' }));

    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'occasion_expense.created',
        debtsCreated: 3,
        paidByOther: true,
        shareCount: 2,
      }),
      'occasion_expense.created',
    );
  });
});
