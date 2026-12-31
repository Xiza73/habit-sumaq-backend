import { randomUUID } from 'node:crypto';

import { Currency } from '@common/enums/currency.enum';

import { Occasion } from '../occasion.entity';
import { type OccasionTotals } from '../occasion.repository';
import { OccasionExpense } from '../occasion-expense.entity';
import { OccasionShare } from '../occasion-share.entity';

const FIXED_NOW = new Date('2026-12-20T12:00:00.000Z');

export function buildOccasion(
  overrides: Partial<{
    id: string;
    userId: string;
    name: string;
    notes: string | null;
    currency: Currency;
    startDate: string | null;
    endDate: string | null;
    createdAt: Date;
    updatedAt: Date;
    deletedAt: Date | null;
  }> = {},
): Occasion {
  return new Occasion(
    overrides.id ?? 'occasion-1',
    overrides.userId ?? 'user-1',
    overrides.name ?? 'Cusco 2026',
    overrides.notes ?? null,
    overrides.currency ?? Currency.PEN,
    overrides.startDate ?? '2026-12-20',
    overrides.endDate ?? '2026-12-24',
    overrides.createdAt ?? FIXED_NOW,
    overrides.updatedAt ?? FIXED_NOW,
    overrides.deletedAt ?? null,
  );
}

export function buildShare(
  overrides: Partial<{
    id: string;
    expenseId: string;
    reference: string;
    amount: number;
    isMe: boolean;
  }> = {},
): OccasionShare {
  return new OccasionShare(
    overrides.id ?? randomUUID(),
    overrides.expenseId ?? 'expense-1',
    overrides.reference ?? 'Ana',
    overrides.amount ?? 100,
    overrides.isMe ?? false,
  );
}

/**
 * Defaults to a BALANCED expense: 200 split between the user and Ana. Any
 * override of `amount` or `shares` is the caller's to keep balanced — several
 * specs override them precisely to break it.
 */
export function buildExpense(
  overrides: Partial<{
    id: string;
    userId: string;
    occasionId: string;
    description: string;
    amount: number;
    date: string;
    categoryId: string | null;
    paidBy: string | null;
    createdAt: Date;
    updatedAt: Date;
    deletedAt: Date | null;
    shares: OccasionShare[];
  }> = {},
): OccasionExpense {
  const id = overrides.id ?? 'expense-1';
  return new OccasionExpense(
    id,
    overrides.userId ?? 'user-1',
    overrides.occasionId ?? 'occasion-1',
    overrides.description ?? 'Cena del viernes',
    overrides.amount ?? 200,
    overrides.date ?? '2026-12-20',
    overrides.categoryId ?? null,
    overrides.paidBy ?? null,
    overrides.createdAt ?? FIXED_NOW,
    overrides.updatedAt ?? FIXED_NOW,
    overrides.deletedAt ?? null,
    overrides.shares ?? [
      buildShare({ id: 'share-me', expenseId: id, reference: 'Mateo', amount: 100, isMe: true }),
      buildShare({ id: 'share-ana', expenseId: id, reference: 'Ana', amount: 100 }),
    ],
  );
}

export function buildTotals(overrides: Partial<OccasionTotals> = {}): OccasionTotals {
  return {
    occasionId: overrides.occasionId ?? 'occasion-1',
    expenseCount: overrides.expenseCount ?? 0,
    totalAmount: overrides.totalAmount ?? 0,
    myShare: overrides.myShare ?? 0,
    debtCount: overrides.debtCount ?? 0,
    settledDebtCount: overrides.settledDebtCount ?? 0,
    pendingAmount: overrides.pendingAmount ?? 0,
  };
}
