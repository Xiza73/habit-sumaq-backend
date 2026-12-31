/**
 * One person's part of an expense.
 *
 * Amounts are FIXED, never percentages. A percentage would have to be
 * recomputed on every read, and rounding would stop the parts adding up to the
 * total: 100 split three ways is not three equal numbers, and someone has to
 * keep the cent. "Split equally" is a helper that writes numbers, not a mode
 * that is stored.
 */
export class OccasionShare {
  constructor(
    readonly id: string,
    readonly expenseId: string,
    public reference: string,
    public amount: number,
    /** The user's own part. At most one per expense, and it owes nobody. */
    public isMe: boolean,
  ) {}

  /**
   * Whether this share should turn into a debt row.
   *
   * The user's own part never does — you do not owe yourself. And when
   * SOMEONE ELSE paid, the other people's parts do not either: they would be
   * debts between two third parties, and `DebtLoan.reference` means "the other
   * person", so the model can hold "Ana owes you" and "you owe Ana" but never
   * "Ana owes Luis". Those parts are still stored, because the expense has to
   * add up and the occasion has to be able to show who was there.
   */
  generatesDebt(paidByOther: boolean): boolean {
    return paidByOther ? this.isMe : !this.isMe;
  }
}
