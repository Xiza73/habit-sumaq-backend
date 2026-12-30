import { Currency } from '@common/enums/currency.enum';

import { buildOccasion } from '../../../domain/__tests__/occasion.factory';
import {
  buildOccasionRepoMock,
  type OccasionRepoMock,
} from '../../../domain/__tests__/occasion.mocks';
import { UpdateOccasionUseCase } from '../update-occasion.use-case';

describe('UpdateOccasionUseCase', () => {
  let repo: OccasionRepoMock;
  let useCase: UpdateOccasionUseCase;

  const USER = 'user-1';

  beforeEach(() => {
    repo = buildOccasionRepoMock();
    repo.findById.mockResolvedValue(
      buildOccasion({ id: 'o-1', userId: USER, name: 'Cusco 2026', currency: Currency.PEN }),
    );
    useCase = new UpdateOccasionUseCase(repo);
  });

  it('applies the fields that were sent', async () => {
    const updated = await useCase.execute('o-1', USER, { name: 'Cusco 2027', notes: 'Cinco días' });

    expect(updated.name).toBe('Cusco 2027');
    expect(updated.notes).toBe('Cinco días');
  });

  it('leaves the fields that were not sent alone', async () => {
    const updated = await useCase.execute('o-1', USER, { notes: 'Cinco días' });
    expect(updated.name).toBe('Cusco 2026');
  });

  it('rejects a currency change', async () => {
    await expect(useCase.execute('o-1', USER, { currency: Currency.USD })).rejects.toMatchObject({
      code: 'OCCASION_CURRENCY_IMMUTABLE',
      errorCode: 'OCCS_007',
    });

    expect(repo.save).not.toHaveBeenCalled();
  });

  it('rejects a currency that MATCHES the stored one, too', async () => {
    // A client that keeps sending the currency believes it can change it. The
    // day it sends a different one should not be the first time it finds out.
    await expect(useCase.execute('o-1', USER, { currency: Currency.PEN })).rejects.toMatchObject({
      code: 'OCCASION_CURRENCY_IMMUTABLE',
    });
  });

  it('rejects moving the end date before the stored start date', async () => {
    repo.findById.mockResolvedValue(
      buildOccasion({ id: 'o-1', userId: USER, startDate: '2026-12-20', endDate: '2026-12-24' }),
    );

    await expect(useCase.execute('o-1', USER, { endDate: '2026-12-19' })).rejects.toMatchObject({
      code: 'OCCASION_DATES_OUT_OF_ORDER',
    });
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('404s for an occasion that belongs to someone else', async () => {
    repo.findById.mockResolvedValue(buildOccasion({ id: 'o-1', userId: 'someone-else' }));

    await expect(useCase.execute('o-1', USER, { name: 'Hack' })).rejects.toMatchObject({
      code: 'OCCASION_NOT_FOUND',
    });
  });
});
