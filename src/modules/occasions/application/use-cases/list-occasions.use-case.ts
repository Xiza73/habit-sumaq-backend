import { Injectable } from '@nestjs/common';

import { OccasionStatus } from '../../domain/enums/occasion-status.enum';
import { type Occasion } from '../../domain/occasion.entity';
import { OccasionRepository, type OccasionTotals } from '../../domain/occasion.repository';
import { type OccasionStatusFilter } from '../dto/get-occasions-query.dto';
import { deriveOccasionStatus } from '../dto/occasion-response.dto';

export interface OccasionWithTotals {
  occasion: Occasion;
  totals: OccasionTotals;
}

/** Zero totals, for an occasion the aggregate query returned no row for. */
function emptyTotals(occasionId: string): OccasionTotals {
  return {
    occasionId,
    expenseCount: 0,
    totalAmount: 0,
    myShare: 0,
    debtCount: 0,
    settledDebtCount: 0,
    pendingAmount: 0,
  };
}

@Injectable()
export class ListOccasionsUseCase {
  constructor(private readonly repo: OccasionRepository) {}

  async execute(
    userId: string,
    statusFilter: OccasionStatusFilter = 'all',
  ): Promise<OccasionWithTotals[]> {
    const occasions = await this.repo.findByUserId(userId);
    if (occasions.length === 0) return [];

    // One aggregate query for the whole page, not one per occasion. The list
    // view needs totals for every row, so N+1 here would be N+1 on the hottest
    // screen of the module.
    const totals = await this.repo.totalsFor(occasions.map((o) => o.id));
    const byId = new Map(totals.map((t) => [t.occasionId, t]));

    const rows = occasions.map((occasion) => ({
      occasion,
      totals: byId.get(occasion.id) ?? emptyTotals(occasion.id),
    }));

    if (statusFilter === 'all') return rows;

    // Filtered in memory, on purpose: the status is DERIVED from the totals we
    // just computed, so pushing the filter into SQL would mean duplicating the
    // derivation in two languages and keeping them in step. The page is "my
    // occasions" — bounded by how many trips one person takes.
    return rows.filter(({ totals: t }) => {
      const status = deriveOccasionStatus(t);
      return statusFilter === 'settled'
        ? status === OccasionStatus.SETTLED
        : // `open` includes EMPTY: a freshly created occasion is open, not settled.
          status === OccasionStatus.OPEN || status === OccasionStatus.EMPTY;
    });
  }
}
