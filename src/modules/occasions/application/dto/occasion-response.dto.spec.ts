import { Currency } from '@common/enums/currency.enum';

import { buildOccasion, buildTotals } from '../../domain/__tests__/occasion.factory';
import { OccasionStatus } from '../../domain/enums/occasion-status.enum';

import { deriveOccasionStatus, OccasionResponseDto } from './occasion-response.dto';

describe('deriveOccasionStatus', () => {
  it('is EMPTY while the occasion has no expenses', () => {
    expect(deriveOccasionStatus(buildTotals({ expenseCount: 0 }))).toBe(OccasionStatus.EMPTY);
  });

  it('is EMPTY even if debts somehow exist with no expenses', () => {
    // Not reachable today, but "no expenses" is the more useful thing to tell
    // the user than "something is outstanding" — the screen has nothing to show.
    expect(
      deriveOccasionStatus(buildTotals({ expenseCount: 0, debtCount: 2, settledDebtCount: 0 })),
    ).toBe(OccasionStatus.EMPTY);
  });

  it('is OPEN while any generated debt is still pending', () => {
    expect(
      deriveOccasionStatus(buildTotals({ expenseCount: 1, debtCount: 3, settledDebtCount: 2 })),
    ).toBe(OccasionStatus.OPEN);
  });

  it('is SETTLED once every generated debt is closed', () => {
    expect(
      deriveOccasionStatus(buildTotals({ expenseCount: 1, debtCount: 3, settledDebtCount: 3 })),
    ).toBe(OccasionStatus.SETTLED);
  });

  it('is SETTLED for an occasion that generated no debts at all', () => {
    // The documented edge case: everything was paid by someone else and the
    // user took no share. Through this app, nothing is owed.
    expect(
      deriveOccasionStatus(buildTotals({ expenseCount: 2, debtCount: 0, settledDebtCount: 0 })),
    ).toBe(OccasionStatus.SETTLED);
  });
});

describe('OccasionResponseDto.fromDomain', () => {
  it('carries the occasion fields and the totals together', () => {
    const dto = OccasionResponseDto.fromDomain(
      buildOccasion({
        id: 'o-1',
        userId: 'user-1',
        name: 'Cusco 2026',
        notes: 'Cuatro días',
        currency: Currency.USD,
        startDate: '2026-12-20',
        endDate: '2026-12-24',
      }),
      buildTotals({
        occasionId: 'o-1',
        expenseCount: 7,
        totalAmount: 560,
        myShare: 140,
        debtCount: 7,
        settledDebtCount: 4,
        pendingAmount: 240,
      }),
    );

    expect(dto).toMatchObject({
      id: 'o-1',
      userId: 'user-1',
      name: 'Cusco 2026',
      notes: 'Cuatro días',
      currency: Currency.USD,
      // Calendar dates stay strings all the way to the wire.
      startDate: '2026-12-20',
      endDate: '2026-12-24',
      status: OccasionStatus.OPEN,
      expenseCount: 7,
      totalAmount: 560,
      myShare: 140,
      debtCount: 7,
      settledDebtCount: 4,
      pendingAmount: 240,
    });
  });

  it('never leaks a field the domain entity has but the contract does not', () => {
    const dto = OccasionResponseDto.fromDomain(buildOccasion(), buildTotals());
    expect(Object.keys(dto)).not.toContain('deletedAt');
  });
});
