import { type DataSource, type EntityManager } from 'typeorm';

import { type DebtLoanRepository } from '@modules/debts-loans/domain/debt-loan.repository';
import { type DebtLoanPaymentRepository } from '@modules/debts-loans/domain/debt-loan-payment.repository';

import { type OccasionRepository } from '../occasion.repository';
import { type OccasionExpenseRepository } from '../occasion-expense.repository';

/**
 * Shared mock builders for this module's nine use cases.
 *
 * Only the methods the occasions module actually calls are mocked, via `Pick`:
 * a full `jest.Mocked<DebtLoanRepository>` literal would make every spec here
 * break the day an unrelated debts-loans method is added — which is exactly
 * what happened to fifteen specs when this module's own methods landed.
 */

export const FAKE_MGR = { tx: true } as unknown as EntityManager;

export type OccasionRepoMock = jest.Mocked<OccasionRepository>;
export type ExpenseRepoMock = jest.Mocked<OccasionExpenseRepository>;
export type DebtRepoMock = jest.Mocked<
  Pick<DebtLoanRepository, 'findBySourceOccasionShareIds' | 'softDelete'>
>;
export type PaymentRepoMock = jest.Mocked<Pick<DebtLoanPaymentRepository, 'existsForDebtLoanIds'>>;

export function buildOccasionRepoMock(): OccasionRepoMock {
  return {
    findByUserId: jest.fn().mockResolvedValue([]),
    findById: jest.fn().mockResolvedValue(null),
    totalsFor: jest.fn().mockResolvedValue([]),
    save: jest.fn().mockImplementation((o: unknown) => Promise.resolve(o)),
    softDeleteById: jest.fn().mockResolvedValue(undefined),
  } as unknown as OccasionRepoMock;
}

export function buildExpenseRepoMock(): ExpenseRepoMock {
  return {
    findByOccasionId: jest.fn().mockResolvedValue([]),
    findById: jest.fn().mockResolvedValue(null),
    save: jest.fn().mockImplementation((e: unknown) => Promise.resolve(e)),
    saveWithShares: jest.fn().mockImplementation((e: unknown) => Promise.resolve(e)),
    softDeleteById: jest.fn().mockResolvedValue(undefined),
  } as unknown as ExpenseRepoMock;
}

export function buildDebtRepoMock(): DebtRepoMock {
  return {
    findBySourceOccasionShareIds: jest.fn().mockResolvedValue([]),
    softDelete: jest.fn().mockResolvedValue(undefined),
  };
}

export function buildPaymentRepoMock(): PaymentRepoMock {
  return { existsForDebtLoanIds: jest.fn().mockResolvedValue(false) };
}

/** A DataSource whose `transaction` runs the callback with `FAKE_MGR`. */
export function buildDataSourceMock(): jest.Mocked<Pick<DataSource, 'transaction'>> {
  return {
    transaction: jest
      .fn()
      .mockImplementation(<T>(cb: (m: EntityManager) => Promise<T>) => cb(FAKE_MGR)),
  } as unknown as jest.Mocked<Pick<DataSource, 'transaction'>>;
}
