import { DomainException } from '@common/exceptions/domain.exception';

import { type OccasionShare } from './occasion-share.entity';

/** Money is NUMERIC(15,2). Compared in cents, never as floats. */
function toCents(amount: number): number {
  return Math.round(amount * 100);
}

/**
 * One outlay inside an occasion, with the people it was split between.
 *
 * `paidBy` is what decides which debts come out of it:
 *
 *  - `null` — the user paid. Every other participant owes them: one `LOAN`
 *    each. The user's own share owes nobody.
 *  - a name — someone else paid. The user's own share becomes a `DEBT` toward
 *    that person. The other participants' shares generate nothing, because the
 *    model cannot hold a debt between two third parties.
 */
export class OccasionExpense {
  constructor(
    readonly id: string,
    readonly userId: string,
    readonly occasionId: string,
    public description: string,
    public amount: number,
    /** `YYYY-MM-DD` — see `Occasion` for why this is not a `Date`. */
    public date: string,
    public categoryId: string | null,
    /** Reference of whoever fronted the money. `null` = the user did. */
    public paidBy: string | null,
    readonly createdAt: Date,
    public updatedAt: Date,
    public deletedAt: Date | null = null,
    /** Hydrated by the repository; empty on a freshly built expense. */
    public shares: OccasionShare[] = [],
  ) {}

  get paidByOther(): boolean {
    return this.paidBy !== null;
  }

  /**
   * Every rule that needs to see the shares TOGETHER.
   *
   * These live here rather than only in the DTO because a per-field validator
   * cannot see siblings, and neither can a CHECK constraint: both the sum and
   * the one-`isMe` rule are about the set. The DTO still validates shapes;
   * this is what makes the shapes mean something.
   */
  static assertSharesAreValid(amount: number, shares: readonly OccasionShare[]): void {
    if (shares.length === 0) {
      throw new DomainException(
        'OCCASION_EXPENSE_NEEDS_SHARES',
        'Un gasto necesita al menos un participante',
      );
    }

    const total = shares.reduce((sum, share) => sum + toCents(share.amount), 0);
    if (total !== toCents(amount)) {
      throw new DomainException(
        'OCCASION_SHARES_DO_NOT_BALANCE',
        'Las partes no suman el total del gasto',
      );
    }

    if (shares.filter((share) => share.isMe).length > 1) {
      throw new DomainException('OCCASION_MULTIPLE_OWN_SHARES', 'Solo una parte puede ser la tuya');
    }

    // Case- and accent-insensitive, to match how debts already group a person:
    // "José" and "jose" are one participant, and twice in one expense is a
    // typo rather than a split.
    const seen = new Set<string>();
    for (const share of shares) {
      const key = share.reference
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '');
      if (seen.has(key)) {
        throw new DomainException(
          'OCCASION_DUPLICATE_SHARE',
          'Hay participantes repetidos en el gasto',
        );
      }
      seen.add(key);
    }
  }

  /**
   * `paidBy` naming the user's own share is a contradiction: if the user paid,
   * `paidBy` is `null`. Left unchecked it would produce a debt from the user
   * to themselves.
   */
  static assertPayerIsNotMe(paidBy: string | null, shares: readonly OccasionShare[]): void {
    if (paidBy === null) return;

    const mine = shares.find((share) => share.isMe);
    if (!mine) return;

    const normalise = (value: string) =>
      value
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '');

    if (normalise(mine.reference) === normalise(paidBy)) {
      throw new DomainException(
        'OCCASION_PAYER_IS_OWN_SHARE',
        'Quien pagó no puede ser tu propia parte',
      );
    }
  }
}
