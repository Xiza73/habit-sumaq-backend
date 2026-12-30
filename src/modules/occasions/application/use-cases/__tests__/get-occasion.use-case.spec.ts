import { buildOccasion, buildTotals } from '../../../domain/__tests__/occasion.factory';
import {
  buildOccasionRepoMock,
  type OccasionRepoMock,
} from '../../../domain/__tests__/occasion.mocks';
import { GetOccasionUseCase } from '../get-occasion.use-case';

describe('GetOccasionUseCase', () => {
  let repo: OccasionRepoMock;
  let useCase: GetOccasionUseCase;

  beforeEach(() => {
    repo = buildOccasionRepoMock();
    useCase = new GetOccasionUseCase(repo);
  });

  it('returns the occasion with its totals', async () => {
    const occasion = buildOccasion({ id: 'o-1', userId: 'user-1' });
    repo.findById.mockResolvedValue(occasion);
    repo.totalsFor.mockResolvedValue([buildTotals({ occasionId: 'o-1', expenseCount: 4 })]);

    const result = await useCase.execute('o-1', 'user-1');

    expect(result.occasion).toBe(occasion);
    expect(result.totals.expenseCount).toBe(4);
  });

  it('404s when the occasion does not exist', async () => {
    repo.findById.mockResolvedValue(null);

    await expect(useCase.execute('o-1', 'user-1')).rejects.toMatchObject({
      code: 'OCCASION_NOT_FOUND',
      errorCode: 'OCCS_001',
    });
  });

  it('404s — not 403 — when the occasion belongs to someone else', async () => {
    // Telling "does not exist" apart from "not yours" leaks which ids exist.
    repo.findById.mockResolvedValue(buildOccasion({ id: 'o-1', userId: 'someone-else' }));

    await expect(useCase.execute('o-1', 'user-1')).rejects.toMatchObject({
      code: 'OCCASION_NOT_FOUND',
    });
    expect(repo.totalsFor).not.toHaveBeenCalled();
  });
});
