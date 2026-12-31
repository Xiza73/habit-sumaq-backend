import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { type EntityManager, IsNull, Repository } from 'typeorm';

import { Occasion } from '../../domain/occasion.entity';
import { OccasionRepository, type OccasionTotals } from '../../domain/occasion.repository';

import { OccasionOrmEntity } from './occasion.orm-entity';

/** Shape of one row returned by the totals query. Numerics arrive as strings. */
interface TotalsRow {
  occasion_id: string;
  expense_count: string;
  total_amount: string;
  my_share: string;
  debt_count: string;
  settled_debt_count: string;
  pending_amount: string;
}

@Injectable()
export class OccasionRepositoryImpl extends OccasionRepository {
  constructor(
    @InjectRepository(OccasionOrmEntity)
    private readonly ormRepo: Repository<OccasionOrmEntity>,
  ) {
    super();
  }

  async findByUserId(userId: string): Promise<Occasion[]> {
    // `startDate DESC NULLS LAST` is the documented order, and TypeORM's
    // `order` object cannot express NULLS LAST — hence the query builder.
    const rows = await this.ormRepo
      .createQueryBuilder('o')
      .where('o.userId = :userId', { userId })
      .andWhere('o.deletedAt IS NULL')
      .orderBy('o.startDate', 'DESC', 'NULLS LAST')
      .addOrderBy('o.createdAt', 'DESC')
      .getMany();
    return rows.map((r) => this.toDomain(r));
  }

  async findById(id: string): Promise<Occasion | null> {
    const row = await this.ormRepo.findOne({ where: { id, deletedAt: IsNull() } });
    return row ? this.toDomain(row) : null;
  }

  async totalsFor(occasionIds: readonly string[]): Promise<OccasionTotals[]> {
    if (occasionIds.length === 0) return [];

    // Three independent aggregations, NOT one join chain.
    //
    // `occasions → expenses → shares → debts` joined in a single pass
    // multiplies rows: an expense with four shares would be counted four
    // times, and `SUM(e.amount)` would return four times the real total. Each
    // CTE below groups at its own grain and they are stitched by occasionId,
    // so every sum counts each row exactly once.
    const rows = await this.ormRepo.manager.query<TotalsRow[]>(
      `
      WITH ids AS (
        SELECT UNNEST($1::uuid[]) AS id
      ),
      expenses AS (
        SELECT
          e."occasionId"           AS occasion_id,
          COUNT(*)                 AS expense_count,
          COALESCE(SUM(e.amount), 0) AS total_amount
        FROM occasion_expenses e
        WHERE e."occasionId" IN (SELECT id FROM ids)
          AND e."deletedAt" IS NULL
        GROUP BY e."occasionId"
      ),
      own_shares AS (
        SELECT
          e."occasionId"           AS occasion_id,
          COALESCE(SUM(s.amount), 0) AS my_share
        FROM occasion_shares s
        JOIN occasion_expenses e ON e.id = s."expenseId"
        WHERE e."occasionId" IN (SELECT id FROM ids)
          AND e."deletedAt" IS NULL
          AND s."isMe" = true
        GROUP BY e."occasionId"
      ),
      generated_debts AS (
        SELECT
          e."occasionId"           AS occasion_id,
          COUNT(*)                 AS debt_count,
          COUNT(*) FILTER (WHERE dl.status = 'SETTLED') AS settled_debt_count,
          COALESCE(
            SUM(dl."remainingAmount") FILTER (WHERE dl.status = 'PENDING'),
            0
          )                        AS pending_amount
        FROM debts_loans dl
        JOIN occasion_shares s    ON s.id = dl."sourceOccasionShareId"
        JOIN occasion_expenses e  ON e.id = s."expenseId"
        WHERE e."occasionId" IN (SELECT id FROM ids)
          AND e."deletedAt" IS NULL
          AND dl."deletedAt" IS NULL
        GROUP BY e."occasionId"
      )
      SELECT
        ids.id                                  AS occasion_id,
        COALESCE(expenses.expense_count, 0)     AS expense_count,
        COALESCE(expenses.total_amount, 0)      AS total_amount,
        COALESCE(own_shares.my_share, 0)        AS my_share,
        COALESCE(generated_debts.debt_count, 0) AS debt_count,
        COALESCE(generated_debts.settled_debt_count, 0) AS settled_debt_count,
        COALESCE(generated_debts.pending_amount, 0)     AS pending_amount
      FROM ids
      LEFT JOIN expenses        ON expenses.occasion_id = ids.id
      LEFT JOIN own_shares      ON own_shares.occasion_id = ids.id
      LEFT JOIN generated_debts ON generated_debts.occasion_id = ids.id
      `,
      [[...occasionIds]],
    );

    return rows.map((r) => ({
      occasionId: r.occasion_id,
      expenseCount: Number(r.expense_count),
      totalAmount: Number(r.total_amount),
      myShare: Number(r.my_share),
      debtCount: Number(r.debt_count),
      settledDebtCount: Number(r.settled_debt_count),
      pendingAmount: Number(r.pending_amount),
    }));
  }

  async save(occasion: Occasion, manager?: EntityManager): Promise<Occasion> {
    const m = manager ?? this.ormRepo.manager;
    const saved = await m.save(OccasionOrmEntity, {
      id: occasion.id,
      userId: occasion.userId,
      name: occasion.name,
      notes: occasion.notes,
      currency: occasion.currency,
      startDate: occasion.startDate,
      endDate: occasion.endDate,
      createdAt: occasion.createdAt,
      updatedAt: occasion.updatedAt,
      deletedAt: occasion.deletedAt,
    });
    return this.toDomain(saved);
  }

  async softDeleteById(id: string, manager?: EntityManager): Promise<void> {
    const m = manager ?? this.ormRepo.manager;
    await m.softDelete(OccasionOrmEntity, id);
  }

  private toDomain(orm: OccasionOrmEntity): Occasion {
    return new Occasion(
      orm.id,
      orm.userId,
      orm.name,
      orm.notes,
      orm.currency,
      orm.startDate,
      orm.endDate,
      orm.createdAt,
      orm.updatedAt,
      orm.deletedAt,
    );
  }
}
