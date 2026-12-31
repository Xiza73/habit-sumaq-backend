import { type DomainException } from '@common/exceptions/domain.exception';

import { buildShare } from './__tests__/occasion.factory';
import { OccasionExpense } from './occasion-expense.entity';

/** Runs `fn` and returns the DomainException it threw. Fails if it threw none. */
function captureDomainError(fn: () => void): DomainException {
  try {
    fn();
  } catch (err) {
    return err as DomainException;
  }
  throw new Error('expected a DomainException, none was thrown');
}

describe('OccasionExpense invariants', () => {
  describe('assertSharesAreValid — the sum', () => {
    it('accepts a split that adds up exactly', () => {
      expect(() =>
        OccasionExpense.assertSharesAreValid(200, [
          buildShare({ reference: 'Mateo', amount: 100, isMe: true }),
          buildShare({ reference: 'Ana', amount: 100 }),
        ]),
      ).not.toThrow();
    });

    it('accepts 0.1 + 0.2 = 0.3, which float arithmetic would reject', () => {
      // `0.1 + 0.2 === 0.30000000000000004` in IEEE-754. Comparing the sum as a
      // float would refuse a split the user typed correctly. This is the test
      // that makes `toCents` earn its place — drop it and this one goes red.
      expect(0.1 + 0.2).not.toBe(0.3);
      expect(() =>
        OccasionExpense.assertSharesAreValid(0.3, [
          buildShare({ reference: 'Ana', amount: 0.1 }),
          buildShare({ reference: 'Luis', amount: 0.2 }),
        ]),
      ).not.toThrow();
    });

    it('accepts a three-way split where someone keeps the cent', () => {
      // 10.12 split three ways is 3.38 + 3.37 + 3.37 — exactly what a "split
      // equally" button produces, and exactly what float addition gets wrong:
      // it lands on 10.120000000000001.
      expect(3.38 + 3.37 + 3.37).not.toBe(10.12);
      expect(() =>
        OccasionExpense.assertSharesAreValid(10.12, [
          buildShare({ reference: 'Ana', amount: 3.38 }),
          buildShare({ reference: 'Luis', amount: 3.37 }),
          buildShare({ reference: 'Mateo', amount: 3.37, isMe: true }),
        ]),
      ).not.toThrow();
    });

    it('accepts a two-way split that float addition undershoots', () => {
      // 5.07 + 5.06 = 10.129999999999999.
      expect(5.07 + 5.06).not.toBe(10.13);
      expect(() =>
        OccasionExpense.assertSharesAreValid(10.13, [
          buildShare({ reference: 'Ana', amount: 5.07 }),
          buildShare({ reference: 'Mateo', amount: 5.06, isMe: true }),
        ]),
      ).not.toThrow();
    });

    it('rejects a split that is one cent short', () => {
      const err = captureDomainError(() =>
        OccasionExpense.assertSharesAreValid(100, [
          buildShare({ reference: 'Ana', amount: 50 }),
          buildShare({ reference: 'Luis', amount: 49.99 }),
        ]),
      );
      expect(err.code).toBe('OCCASION_SHARES_DO_NOT_BALANCE');
      expect(err.errorCode).toBe('OCCS_003');
    });

    it('rejects a split that overshoots', () => {
      const err = captureDomainError(() =>
        OccasionExpense.assertSharesAreValid(100, [buildShare({ reference: 'Ana', amount: 120 })]),
      );
      expect(err.code).toBe('OCCASION_SHARES_DO_NOT_BALANCE');
    });
  });

  describe('assertSharesAreValid — the set', () => {
    it('rejects an expense with no participants', () => {
      const err = captureDomainError(() => OccasionExpense.assertSharesAreValid(100, []));
      expect(err.code).toBe('OCCASION_EXPENSE_NEEDS_SHARES');
      expect(err.errorCode).toBe('OCCS_004');
    });

    it('rejects more than one share marked as the user', () => {
      const err = captureDomainError(() =>
        OccasionExpense.assertSharesAreValid(100, [
          buildShare({ reference: 'Mateo', amount: 50, isMe: true }),
          buildShare({ reference: 'Mateo Jr', amount: 50, isMe: true }),
        ]),
      );
      expect(err.code).toBe('OCCASION_MULTIPLE_OWN_SHARES');
      expect(err.errorCode).toBe('OCCS_005');
    });

    it.each([
      ['exact repeats', 'Ana', 'Ana'],
      ['different case', 'Ana', 'ANA'],
      ['accent only', 'José', 'Jose'],
      ['surrounding spaces', 'Ana', '  ana  '],
    ])('rejects duplicate participants — %s', (_label, first, second) => {
      // Matches how debts already group a person, `LOWER(unaccent(reference))`.
      // Twice in one expense is a typo, not a split.
      const err = captureDomainError(() =>
        OccasionExpense.assertSharesAreValid(100, [
          buildShare({ reference: first, amount: 50 }),
          buildShare({ reference: second, amount: 50 }),
        ]),
      );
      expect(err.code).toBe('OCCASION_DUPLICATE_SHARE');
      expect(err.errorCode).toBe('OCCS_010');
    });

    it('allows two genuinely different people', () => {
      expect(() =>
        OccasionExpense.assertSharesAreValid(100, [
          buildShare({ reference: 'Ana', amount: 50 }),
          buildShare({ reference: 'Ana Lucía', amount: 50 }),
        ]),
      ).not.toThrow();
    });
  });

  describe('assertPayerIsNotMe', () => {
    it('does nothing when the user paid', () => {
      expect(() =>
        OccasionExpense.assertPayerIsNotMe(null, [
          buildShare({ reference: 'Mateo', isMe: true }),
          buildShare({ reference: 'Ana' }),
        ]),
      ).not.toThrow();
    });

    it('does nothing when the user took no share', () => {
      expect(() =>
        OccasionExpense.assertPayerIsNotMe('Ana', [buildShare({ reference: 'Luis' })]),
      ).not.toThrow();
    });

    it('accepts someone else as the payer', () => {
      expect(() =>
        OccasionExpense.assertPayerIsNotMe('Ana', [
          buildShare({ reference: 'Mateo', isMe: true }),
          buildShare({ reference: 'Ana' }),
        ]),
      ).not.toThrow();
    });

    it.each([
      ['verbatim', 'Mateo'],
      ['different case', 'mateo'],
      ['accent only', 'Matéo'],
    ])('rejects the payer being the user themselves — %s', (_label, paidBy) => {
      // Left unchecked this would produce a debt from the user to themselves.
      const err = captureDomainError(() =>
        OccasionExpense.assertPayerIsNotMe(paidBy, [
          buildShare({ reference: 'Mateo', isMe: true }),
          buildShare({ reference: 'Ana' }),
        ]),
      );
      expect(err.code).toBe('OCCASION_PAYER_IS_OWN_SHARE');
      expect(err.errorCode).toBe('OCCS_009');
    });
  });

  describe('paidByOther', () => {
    it.each([
      [null, false],
      ['Ana', true],
    ])('is %s -> %s', (paidBy, expected) => {
      const { paidByOther } = Object.assign(Object.create(OccasionExpense.prototype), {
        paidBy,
      }) as OccasionExpense;
      expect(paidByOther).toBe(expected);
    });
  });
});
