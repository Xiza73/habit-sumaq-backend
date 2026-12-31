import { buildExpense, buildShare } from '../../domain/__tests__/occasion.factory';

import { OccasionExpenseResponseDto, type ShareDebtMirror } from './occasion-expense-response.dto';

describe('OccasionExpenseResponseDto.fromDomain', () => {
  const shares = [
    buildShare({ id: 'share-me', reference: 'Mateo', amount: 100, isMe: true }),
    buildShare({ id: 'share-ana', reference: 'Ana', amount: 100 }),
  ];

  it('mirrors a generated debt onto the share that produced it', () => {
    const mirror = new Map<string, ShareDebtMirror>([
      ['share-ana', { debtLoanId: 'debt-ana', remainingAmount: 40 }],
    ]);

    const dto = OccasionExpenseResponseDto.fromDomain(
      buildExpense({ amount: 200, shares }),
      mirror,
    );

    expect(dto.shares).toEqual([
      {
        id: 'share-me',
        reference: 'Mateo',
        amount: 100,
        isMe: true,
        // The user's own share generated nothing.
        debtLoanId: null,
        remainingAmount: null,
      },
      {
        id: 'share-ana',
        reference: 'Ana',
        amount: 100,
        isMe: false,
        debtLoanId: 'debt-ana',
        remainingAmount: 40,
      },
    ]);
  });

  it('nulls both debt fields for every share when nothing was generated', () => {
    const dto = OccasionExpenseResponseDto.fromDomain(buildExpense({ shares }), new Map());

    expect(dto.shares.every((s) => s.debtLoanId === null && s.remainingAmount === null)).toBe(true);
  });

  it('reports a fully settled debt as 0 remaining, not as no debt', () => {
    // `remainingAmount: 0` with a real `debtLoanId` is what lets the UI say
    // "paid" instead of "never owed" — collapsing it to null would lose that.
    const mirror = new Map<string, ShareDebtMirror>([
      ['share-ana', { debtLoanId: 'debt-ana', remainingAmount: 0 }],
    ]);

    const dto = OccasionExpenseResponseDto.fromDomain(buildExpense({ shares }), mirror);
    const ana = dto.shares.find((s) => s.id === 'share-ana')!;

    expect(ana.debtLoanId).toBe('debt-ana');
    expect(ana.remainingAmount).toBe(0);
  });

  it('keeps the calendar date a string and omits the soft-delete field', () => {
    const dto = OccasionExpenseResponseDto.fromDomain(
      buildExpense({ date: '2026-12-20', shares }),
      new Map(),
    );

    expect(dto.date).toBe('2026-12-20');
    expect(Object.keys(dto)).not.toContain('deletedAt');
    expect(Object.keys(dto)).not.toContain('userId');
  });
});
