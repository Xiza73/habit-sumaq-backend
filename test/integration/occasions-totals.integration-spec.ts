import { randomUUID } from 'node:crypto';

import { Currency } from '../../src/common/enums/currency.enum';
import { DebtLoanStatus } from '../../src/modules/debts-loans/domain/enums/debt-loan-status.enum';
import { Occasion } from '../../src/modules/occasions/domain/occasion.entity';
import { OccasionExpense } from '../../src/modules/occasions/domain/occasion-expense.entity';
import { OccasionShare } from '../../src/modules/occasions/domain/occasion-share.entity';
import { OccasionOrmEntity } from '../../src/modules/occasions/infrastructure/persistence/occasion.orm-entity';
import { OccasionRepositoryImpl } from '../../src/modules/occasions/infrastructure/persistence/occasion.repository.impl';
import { OccasionExpenseOrmEntity } from '../../src/modules/occasions/infrastructure/persistence/occasion-expense.orm-entity';
import { OccasionExpenseRepositoryImpl } from '../../src/modules/occasions/infrastructure/persistence/occasion-expense.repository.impl';

import { TestDataSource } from './data-source';
import { closeTestDatabase, initTestDatabase, seedUser, truncateTables } from './harness';

/**
 * The SQL proofs.
 *
 * The unit specs mock the repositories outright, so the furthest they can go is
 * "the use case asked for the totals". Whether the aggregate query actually
 * ADDS UP is a property of the SQL, and only a real Postgres can answer it.
 *
 * The headline case is row multiplication: `occasions → expenses → shares →
 * debts` joined in one pass returns one row per share, and `SUM(e.amount)`
 * over that is the expense counted once per participant. Against a naive
 * single-join query the first test here reports 800 where the user spent 200.
 */

const USER = '00000000-0000-4000-8000-0000000000c1';

jest.setTimeout(30_000);

let repo: OccasionRepositoryImpl;
let expenseRepo: OccasionExpenseRepositoryImpl;

beforeAll(async () => {
  await initTestDatabase();
  repo = new OccasionRepositoryImpl(TestDataSource.getRepository(OccasionOrmEntity));
  expenseRepo = new OccasionExpenseRepositoryImpl(
    TestDataSource.getRepository(OccasionExpenseOrmEntity),
  );
});

afterAll(async () => {
  await closeTestDatabase();
});

beforeEach(async () => {
  await truncateTables();
  await seedUser(USER);
});

async function seedOccasion(overrides: Partial<{ name: string; currency: Currency }> = {}) {
  const now = new Date();
  return repo.save(
    new Occasion(
      randomUUID(),
      USER,
      overrides.name ?? 'Cusco 2026',
      null,
      overrides.currency ?? Currency.PEN,
      '2026-12-20',
      '2026-12-24',
      now,
      now,
    ),
  );
}

/** Writes an expense with its shares through the real repository. */
async function seedExpense(
  occasionId: string,
  amount: number,
  shares: Array<{ reference: string; amount: number; isMe?: boolean }>,
  overrides: Partial<{ date: string; description: string; paidBy: string | null }> = {},
): Promise<OccasionExpense> {
  const expenseId = randomUUID();
  const now = new Date();
  const expense = new OccasionExpense(
    expenseId,
    USER,
    occasionId,
    overrides.description ?? 'Cena',
    amount,
    overrides.date ?? '2026-12-20',
    null,
    overrides.paidBy ?? null,
    now,
    now,
    null,
    shares.map(
      (s) => new OccasionShare(randomUUID(), expenseId, s.reference, s.amount, s.isMe ?? false),
    ),
  );
  return TestDataSource.transaction((manager) => expenseRepo.saveWithShares(expense, manager));
}

/** A debt row linked to a share, as the generator would have produced it. */
async function seedLinkedDebt(
  shareId: string,
  amount: number,
  overrides: Partial<{ remainingAmount: number; status: DebtLoanStatus }> = {},
): Promise<string> {
  const id = randomUUID();
  await TestDataSource.query(
    `INSERT INTO "debts_loans"
       ("id","userId","type","categoryId","currency","amount","remainingAmount",
        "status","reference","description","date","sourceOccasionShareId")
     VALUES ($1,$2,'LOAN',NULL,'PEN',$3,$4,$5,'Ana',NULL,now(),$6)`,
    [
      id,
      USER,
      amount,
      overrides.remainingAmount ?? amount,
      overrides.status ?? DebtLoanStatus.PENDING,
      shareId,
    ],
  );
  return id;
}

describe('OccasionRepositoryImpl.totalsFor — against real Postgres', () => {
  it('counts an expense ONCE, however many people shared it', async () => {
    // The row-multiplication proof. Four shares on one 200 expense: a single
    // join chain would report totalAmount 800 and expenseCount 4.
    const occasion = await seedOccasion();
    await seedExpense(occasion.id, 200, [
      { reference: 'Mateo', amount: 50, isMe: true },
      { reference: 'Ana', amount: 50 },
      { reference: 'Luis', amount: 50 },
      { reference: 'Sofía', amount: 50 },
    ]);

    const [totals] = await repo.totalsFor([occasion.id]);

    expect(totals.expenseCount).toBe(1);
    expect(totals.totalAmount).toBe(200);
    expect(totals.myShare).toBe(50);
  });

  it('counts a debt ONCE, however many expenses the occasion has', async () => {
    const occasion = await seedOccasion();
    const first = await seedExpense(occasion.id, 100, [
      { reference: 'Mateo', amount: 50, isMe: true },
      { reference: 'Ana', amount: 50 },
    ]);
    await seedExpense(occasion.id, 100, [
      { reference: 'Mateo', amount: 50, isMe: true },
      { reference: 'Luis', amount: 50 },
    ]);
    const anaShare = first.shares.find((s) => s.reference === 'Ana')!;
    await seedLinkedDebt(anaShare.id, 50);

    const [totals] = await repo.totalsFor([occasion.id]);

    expect(totals.expenseCount).toBe(2);
    expect(totals.totalAmount).toBe(200);
    expect(totals.myShare).toBe(100);
    expect(totals.debtCount).toBe(1);
  });

  it('returns a zero row for an occasion with no expenses, not no row at all', async () => {
    // The list view asks for every occasion on the page. An occasion missing
    // from the result would have to be patched up in memory — and an EMPTY
    // occasion is exactly the one the user just created and is looking at.
    const empty = await seedOccasion({ name: 'Sin gastos' });

    const rows = await repo.totalsFor([empty.id]);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toEqual({
      occasionId: empty.id,
      expenseCount: 0,
      totalAmount: 0,
      myShare: 0,
      debtCount: 0,
      settledDebtCount: 0,
      pendingAmount: 0,
    });
  });

  it('keeps each occasion\u2019s totals to itself', async () => {
    const a = await seedOccasion({ name: 'Cusco' });
    const b = await seedOccasion({ name: 'Lima' });
    await seedExpense(a.id, 300, [{ reference: 'Ana', amount: 300 }]);
    await seedExpense(b.id, 50, [{ reference: 'Luis', amount: 50 }]);

    const rows = await repo.totalsFor([a.id, b.id]);
    const byId = new Map(rows.map((r) => [r.occasionId, r]));

    expect(byId.get(a.id)!.totalAmount).toBe(300);
    expect(byId.get(b.id)!.totalAmount).toBe(50);
  });

  describe('pendingAmount', () => {
    it('sums only what is still owed, not the whole bill', async () => {
      // The user paid 200 and owes nobody for their own 100. Only Ana's 100 was
      // ever outstanding, and 40 of it is still unpaid.
      const occasion = await seedOccasion();
      const expense = await seedExpense(occasion.id, 200, [
        { reference: 'Mateo', amount: 100, isMe: true },
        { reference: 'Ana', amount: 100 },
      ]);
      const anaShare = expense.shares.find((s) => s.reference === 'Ana')!;
      await seedLinkedDebt(anaShare.id, 100, { remainingAmount: 40 });

      const [totals] = await repo.totalsFor([occasion.id]);

      expect(totals.totalAmount).toBe(200);
      expect(totals.pendingAmount).toBe(40);
      expect(totals.debtCount).toBe(1);
      expect(totals.settledDebtCount).toBe(0);
    });

    it('ignores settled debts and counts them separately', async () => {
      const occasion = await seedOccasion();
      const expense = await seedExpense(occasion.id, 300, [
        { reference: 'Ana', amount: 150 },
        { reference: 'Luis', amount: 150 },
      ]);
      const [ana, luis] = expense.shares;
      await seedLinkedDebt(ana.id, 150, { remainingAmount: 0, status: DebtLoanStatus.SETTLED });
      await seedLinkedDebt(luis.id, 150);

      const [totals] = await repo.totalsFor([occasion.id]);

      expect(totals.debtCount).toBe(2);
      expect(totals.settledDebtCount).toBe(1);
      expect(totals.pendingAmount).toBe(150);
    });

    it('ignores a soft-deleted debt entirely', async () => {
      const occasion = await seedOccasion();
      const expense = await seedExpense(occasion.id, 100, [{ reference: 'Ana', amount: 100 }]);
      const debtId = await seedLinkedDebt(expense.shares[0].id, 100);
      await TestDataSource.query(`UPDATE "debts_loans" SET "deletedAt" = now() WHERE "id" = $1`, [
        debtId,
      ]);

      const [totals] = await repo.totalsFor([occasion.id]);

      expect(totals.debtCount).toBe(0);
      expect(totals.pendingAmount).toBe(0);
    });
  });

  it('ignores a soft-deleted expense in every aggregate', async () => {
    const occasion = await seedOccasion();
    const kept = await seedExpense(occasion.id, 100, [
      { reference: 'Mateo', amount: 100, isMe: true },
    ]);
    const dropped = await seedExpense(occasion.id, 500, [
      { reference: 'Mateo', amount: 500, isMe: true },
    ]);
    await TestDataSource.transaction((m) => expenseRepo.softDeleteById(dropped.id, m));

    const [totals] = await repo.totalsFor([occasion.id]);

    expect(totals.expenseCount).toBe(1);
    expect(totals.totalAmount).toBe(100);
    expect(totals.myShare).toBe(100);
    expect(kept.id).not.toBe(dropped.id);
  });

  it('returns nothing for an empty id list without hitting the database', async () => {
    expect(await repo.totalsFor([])).toEqual([]);
  });
});

describe('OccasionExpenseRepositoryImpl — against real Postgres', () => {
  it('replacing the share set takes the generated debts with it', async () => {
    // `FK_debts_loans_occasion_shares` is ON DELETE CASCADE, which is what makes
    // regeneration possible without an explicit delete the caller could forget.
    const occasion = await seedOccasion();
    const expense = await seedExpense(occasion.id, 200, [
      { reference: 'Mateo', amount: 100, isMe: true },
      { reference: 'Ana', amount: 100 },
    ]);
    const anaShare = expense.shares.find((s) => s.reference === 'Ana')!;
    const debtId = await seedLinkedDebt(anaShare.id, 100);

    expense.shares = [
      new OccasionShare(randomUUID(), expense.id, 'Mateo', 50, true),
      new OccasionShare(randomUUID(), expense.id, 'Ana', 150, false),
    ];
    await TestDataSource.transaction((m) => expenseRepo.saveWithShares(expense, m));

    const survivors = await TestDataSource.query<Array<{ id: string }>>(
      `SELECT "id" FROM "debts_loans" WHERE "id" = $1`,
      [debtId],
    );
    expect(survivors).toHaveLength(0);
  });

  it('a metadata-only save leaves the share rows, and their debts, untouched', async () => {
    const occasion = await seedOccasion();
    const expense = await seedExpense(occasion.id, 200, [
      { reference: 'Mateo', amount: 100, isMe: true },
      { reference: 'Ana', amount: 100 },
    ]);
    const anaShare = expense.shares.find((s) => s.reference === 'Ana')!;
    const debtId = await seedLinkedDebt(anaShare.id, 100);

    expense.description = 'Cena del sábado';
    await TestDataSource.transaction((m) => expenseRepo.save(expense, m));

    const reread = await expenseRepo.findById(expense.id);
    expect(reread!.description).toBe('Cena del sábado');
    expect(reread!.shares.map((s) => s.id).sort()).toEqual(expense.shares.map((s) => s.id).sort());
    const survivors = await TestDataSource.query<Array<{ id: string }>>(
      `SELECT "id" FROM "debts_loans" WHERE "id" = $1`,
      [debtId],
    );
    expect(survivors).toHaveLength(1);
  });

  it('refuses two shares marked as the user, at the index level', async () => {
    // The domain already rejects this. The partial unique index is the second
    // rail, for anything that reaches the table another way.
    const occasion = await seedOccasion();
    const expenseId = randomUUID();
    const now = new Date();
    const expense = new OccasionExpense(
      expenseId,
      USER,
      occasion.id,
      'Cena',
      200,
      '2026-12-20',
      null,
      null,
      now,
      now,
      null,
      [
        new OccasionShare(randomUUID(), expenseId, 'Mateo', 100, true),
        new OccasionShare(randomUUID(), expenseId, 'Otro yo', 100, true),
      ],
    );

    await expect(
      TestDataSource.transaction((m) => expenseRepo.saveWithShares(expense, m)),
    ).rejects.toThrow(/UQ_occasion_shares_one_mine/);
  });

  it('hydrates the shares in a stable order: the user first, then alphabetical', async () => {
    const occasion = await seedOccasion();
    const expense = await seedExpense(occasion.id, 300, [
      { reference: 'Sofía', amount: 100 },
      { reference: 'Ana', amount: 100 },
      { reference: 'Mateo', amount: 100, isMe: true },
    ]);

    const [listed] = await expenseRepo.findByOccasionId(occasion.id);

    expect(listed.shares.map((s) => s.reference)).toEqual(['Mateo', 'Ana', 'Sofía']);
    expect(listed.id).toBe(expense.id);
  });

  it('lists expenses newest first', async () => {
    const occasion = await seedOccasion();
    await seedExpense(occasion.id, 10, [{ reference: 'Ana', amount: 10 }], {
      date: '2026-12-20',
      description: 'Primera',
    });
    await seedExpense(occasion.id, 20, [{ reference: 'Ana', amount: 20 }], {
      date: '2026-12-22',
      description: 'Segunda',
    });

    const listed = await expenseRepo.findByOccasionId(occasion.id);

    expect(listed.map((e) => e.description)).toEqual(['Segunda', 'Primera']);
  });

  it('reads NUMERIC amounts back as numbers, not strings', async () => {
    // `pg` hands NUMERIC over as a string to avoid precision loss. Without the
    // cast in `toDomain`, `amount` would arrive as "200.00" and every sum
    // downstream would concatenate instead of adding.
    const occasion = await seedOccasion();
    const expense = await seedExpense(occasion.id, 200.5, [{ reference: 'Ana', amount: 200.5 }]);

    const reread = await expenseRepo.findById(expense.id);

    expect(typeof reread!.amount).toBe('number');
    expect(reread!.amount).toBe(200.5);
    expect(typeof reread!.shares[0].amount).toBe('number');
    expect(reread!.shares[0].amount).toBe(200.5);
  });

  it('reads calendar dates back as YYYY-MM-DD strings, never as a Date', async () => {
    const occasion = await seedOccasion();
    const expense = await seedExpense(occasion.id, 100, [{ reference: 'Ana', amount: 100 }], {
      date: '2026-12-20',
    });

    const reread = await expenseRepo.findById(expense.id);
    const rereadOccasion = await repo.findById(occasion.id);

    expect(reread!.date).toBe('2026-12-20');
    expect(rereadOccasion!.startDate).toBe('2026-12-20');
    expect(rereadOccasion!.endDate).toBe('2026-12-24');
  });
});
