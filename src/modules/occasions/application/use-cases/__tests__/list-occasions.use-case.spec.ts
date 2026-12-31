import { buildOccasion, buildTotals } from '../../../domain/__tests__/occasion.factory';
import {
  buildOccasionRepoMock,
  type OccasionRepoMock,
} from '../../../domain/__tests__/occasion.mocks';
import { OccasionStatus } from '../../../domain/enums/occasion-status.enum';
import { deriveOccasionStatus } from '../../dto/occasion-response.dto';
import { ListOccasionsUseCase } from '../list-occasions.use-case';

describe('ListOccasionsUseCase', () => {
  let repo: OccasionRepoMock;
  let useCase: ListOccasionsUseCase;

  const USER = 'user-1';

  beforeEach(() => {
    repo = buildOccasionRepoMock();
    useCase = new ListOccasionsUseCase(repo);
  });

  it('returns an empty list without touching the totals query', async () => {
    repo.findByUserId.mockResolvedValue([]);

    expect(await useCase.execute(USER)).toEqual([]);
    expect(repo.totalsFor).not.toHaveBeenCalled();
  });

  it('fetches the totals for the whole page in ONE query, not one per row', async () => {
    // N+1 here would be N+1 on the hottest screen of the module.
    repo.findByUserId.mockResolvedValue([
      buildOccasion({ id: 'o-1' }),
      buildOccasion({ id: 'o-2' }),
      buildOccasion({ id: 'o-3' }),
    ]);

    await useCase.execute(USER);

    expect(repo.totalsFor).toHaveBeenCalledTimes(1);
    expect(repo.totalsFor).toHaveBeenCalledWith(['o-1', 'o-2', 'o-3']);
  });

  it('falls back to zero totals for an occasion the aggregate returned no row for', async () => {
    repo.findByUserId.mockResolvedValue([buildOccasion({ id: 'o-1' })]);
    repo.totalsFor.mockResolvedValue([]);

    const [row] = await useCase.execute(USER);

    expect(row.totals).toEqual(buildTotals({ occasionId: 'o-1' }));
    expect(deriveOccasionStatus(row.totals)).toBe(OccasionStatus.EMPTY);
  });

  describe('status filter', () => {
    beforeEach(() => {
      repo.findByUserId.mockResolvedValue([
        buildOccasion({ id: 'o-empty' }),
        buildOccasion({ id: 'o-open' }),
        buildOccasion({ id: 'o-settled' }),
      ]);
      repo.totalsFor.mockResolvedValue([
        buildTotals({ occasionId: 'o-empty', expenseCount: 0 }),
        buildTotals({ occasionId: 'o-open', expenseCount: 2, debtCount: 3, settledDebtCount: 1 }),
        buildTotals({
          occasionId: 'o-settled',
          expenseCount: 2,
          debtCount: 3,
          settledDebtCount: 3,
        }),
      ]);
    });

    it('returns everything by default', async () => {
      const rows = await useCase.execute(USER);
      expect(rows.map((r) => r.occasion.id)).toEqual(['o-empty', 'o-open', 'o-settled']);
    });

    it('treats an empty occasion as open, not settled', async () => {
      // A freshly created occasion is open: nothing has happened yet, and
      // calling that "settled" would hide it from the only view the user looks
      // at after creating it.
      const rows = await useCase.execute(USER, 'open');
      expect(rows.map((r) => r.occasion.id)).toEqual(['o-empty', 'o-open']);
    });

    it('returns only occasions with nothing outstanding when asked for settled', async () => {
      const rows = await useCase.execute(USER, 'settled');
      expect(rows.map((r) => r.occasion.id)).toEqual(['o-settled']);
    });
  });
});
