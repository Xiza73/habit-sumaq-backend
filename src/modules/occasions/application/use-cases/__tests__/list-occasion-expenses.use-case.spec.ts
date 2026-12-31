import { buildDebtLoan } from '@modules/debts-loans/domain/__tests__/debt-loan.factory';
import { type DebtLoanRepository } from '@modules/debts-loans/domain/debt-loan.repository';

import {
  buildExpense,
  buildOccasion,
  buildShare,
} from '../../../domain/__tests__/occasion.factory';
import {
  buildDebtRepoMock,
  buildExpenseRepoMock,
  buildOccasionRepoMock,
  type DebtRepoMock,
  type ExpenseRepoMock,
  type OccasionRepoMock,
} from '../../../domain/__tests__/occasion.mocks';
import {
  ListOccasionExpensesUseCase,
  mirrorDebtsByShareId,
} from '../list-occasion-expenses.use-case';

describe('ListOccasionExpensesUseCase', () => {
  let repo: OccasionRepoMock;
  let expenseRepo: ExpenseRepoMock;
  let debtRepo: DebtRepoMock;
  let useCase: ListOccasionExpensesUseCase;

  const USER = 'user-1';

  beforeEach(() => {
    repo = buildOccasionRepoMock();
    repo.findById.mockResolvedValue(buildOccasion({ id: 'o-1', userId: USER }));
    expenseRepo = buildExpenseRepoMock();
    debtRepo = buildDebtRepoMock();
    useCase = new ListOccasionExpensesUseCase(
      repo,
      expenseRepo,
      debtRepo as unknown as DebtLoanRepository,
    );
  });

  it('404s for an occasion that belongs to someone else', async () => {
    repo.findById.mockResolvedValue(buildOccasion({ id: 'o-1', userId: 'someone-else' }));

    await expect(useCase.execute('o-1', USER)).rejects.toMatchObject({
      code: 'OCCASION_NOT_FOUND',
    });
    expect(expenseRepo.findByOccasionId).not.toHaveBeenCalled();
  });

  it('mirrors each generated debt onto the share that produced it', async () => {
    expenseRepo.findByOccasionId.mockResolvedValue([
      buildExpense({
        id: 'e-1',
        shares: [
          buildShare({ id: 's-me', reference: 'Mateo', amount: 100, isMe: true }),
          buildShare({ id: 's-ana', reference: 'Ana', amount: 100 }),
        ],
      }),
    ]);
    debtRepo.findBySourceOccasionShareIds.mockResolvedValue([
      buildDebtLoan({
        id: 'd-ana',
        sourceOccasionShareId: 's-ana',
        amount: 100,
        remainingAmount: 40,
      }),
    ]);

    const [row] = await useCase.execute('o-1', USER);

    expect(row.debtsByShareId.get('s-ana')).toEqual({ debtLoanId: 'd-ana', remainingAmount: 40 });
    // The user's own share generated nothing, so it has no mirror.
    expect(row.debtsByShareId.has('s-me')).toBe(false);
  });

  it('fetches the debts of every expense in ONE query', async () => {
    expenseRepo.findByOccasionId.mockResolvedValue([
      buildExpense({ id: 'e-1', shares: [buildShare({ id: 's-1' })] }),
      buildExpense({ id: 'e-2', shares: [buildShare({ id: 's-2' }), buildShare({ id: 's-3' })] }),
    ]);

    await useCase.execute('o-1', USER);

    expect(debtRepo.findBySourceOccasionShareIds).toHaveBeenCalledTimes(1);
    expect(debtRepo.findBySourceOccasionShareIds).toHaveBeenCalledWith(['s-1', 's-2', 's-3']);
  });

  it('skips the debt query entirely when there are no expenses', async () => {
    expenseRepo.findByOccasionId.mockResolvedValue([]);

    expect(await useCase.execute('o-1', USER)).toEqual([]);
    expect(debtRepo.findBySourceOccasionShareIds).not.toHaveBeenCalled();
  });
});

describe('mirrorDebtsByShareId', () => {
  it('never keys the map on null', async () => {
    // The query filters on `sourceOccasionShareId IS NOT NULL`, so this cannot
    // happen today — the guard is there so a future caller cannot break it.
    const debtRepo = buildDebtRepoMock();
    debtRepo.findBySourceOccasionShareIds.mockResolvedValue([
      buildDebtLoan({ id: 'd-orphan', sourceOccasionShareId: null }),
      buildDebtLoan({ id: 'd-ok', sourceOccasionShareId: 's-1' }),
    ]);

    const map = await mirrorDebtsByShareId(debtRepo as unknown as DebtLoanRepository, [
      buildExpense({ shares: [buildShare({ id: 's-1' })] }),
    ]);

    expect([...map.keys()]).toEqual(['s-1']);
  });
});
