import { type Currency } from '@common/enums/currency.enum';
import { DomainException } from '@common/exceptions/domain.exception';

/**
 * A trip, a dinner, a plan: something that happens once, where several people
 * spend and the money has to be split afterwards.
 *
 * `startDate` / `endDate` are `YYYY-MM-DD` STRINGS, not `Date`. A trip starts
 * on a calendar day, not at an instant: read into a `Date`, postgres `date`
 * becomes local midnight and the day shifts whenever the server and the user
 * disagree on timezone. Same convention as `chores.nextDueDate` and
 * `habit_logs.date`.
 *
 * One currency, fixed at creation and immutable. Debts are grouped by
 * `(LOWER(unaccent(reference)), currency)`, so an occasion holding both PEN and
 * USD would split the same person into two debt groups and make its own total
 * add pears to apples. Two currencies are two occasions.
 */
export class Occasion {
  constructor(
    readonly id: string,
    readonly userId: string,
    public name: string,
    public notes: string | null,
    /** Immutable after creation — see the class doc. */
    readonly currency: Currency,
    /** `YYYY-MM-DD`. A calendar date, not an instant — see the class doc. */
    public startDate: string | null,
    public endDate: string | null,
    readonly createdAt: Date,
    public updatedAt: Date,
    public deletedAt: Date | null = null,
  ) {}

  /**
   * Guards the `CHK_occasions_dates_ordered` constraint before postgres does.
   *
   * Reachable from both create and update — a PATCH that only moves `endDate`
   * is compared against the STORED `startDate`, so the two cannot be validated
   * field by field. Left to the database it would surface as a raw constraint
   * violation, i.e. a 500 on perfectly ordinary user input.
   *
   * String comparison is correct here precisely because the format is
   * `YYYY-MM-DD`: lexicographic and chronological order coincide, with no
   * parsing and no timezone to get wrong.
   */
  static assertDatesAreOrdered(startDate: string | null, endDate: string | null): void {
    if (startDate === null || endDate === null) return;
    if (endDate < startDate) {
      throw new DomainException(
        'OCCASION_DATES_OUT_OF_ORDER',
        'La fecha de fin no puede ser anterior a la de inicio',
      );
    }
  }

  update(changes: {
    name?: string;
    notes?: string | null;
    startDate?: string | null;
    endDate?: string | null;
  }): void {
    if (changes.name !== undefined) this.name = changes.name;
    if (changes.notes !== undefined) this.notes = changes.notes;
    if (changes.startDate !== undefined) this.startDate = changes.startDate;
    if (changes.endDate !== undefined) this.endDate = changes.endDate;
    // Validated AFTER applying, over the merged result: a patch that moves
    // only one end has to be checked against the other end as stored.
    Occasion.assertDatesAreOrdered(this.startDate, this.endDate);
    this.updatedAt = new Date();
  }
}
