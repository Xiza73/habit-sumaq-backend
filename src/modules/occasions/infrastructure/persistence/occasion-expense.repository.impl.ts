import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { type EntityManager, IsNull, Repository } from 'typeorm';

import { OccasionExpense } from '../../domain/occasion-expense.entity';
import { OccasionExpenseRepository } from '../../domain/occasion-expense.repository';
import { OccasionShare } from '../../domain/occasion-share.entity';

import { OccasionExpenseOrmEntity } from './occasion-expense.orm-entity';
import { OccasionShareOrmEntity } from './occasion-share.orm-entity';

@Injectable()
export class OccasionExpenseRepositoryImpl extends OccasionExpenseRepository {
  constructor(
    @InjectRepository(OccasionExpenseOrmEntity)
    private readonly ormRepo: Repository<OccasionExpenseOrmEntity>,
  ) {
    super();
  }

  async findByOccasionId(occasionId: string): Promise<OccasionExpense[]> {
    const rows = await this.ormRepo.find({
      where: { occasionId, deletedAt: IsNull() },
      relations: { shares: true },
      // `createdAt` is the documented tiebreaker: several expenses can share a
      // `date` (one dinner, three receipts), and without it postgres returns
      // heap order, which reshuffles the list after any update.
      // The share order is a frontend-visible contract too: own share first,
      // then alphabetical. Without it the relation comes back in heap order and
      // the participant list reshuffles on every edit.
      order: { date: 'DESC', createdAt: 'DESC', shares: { isMe: 'DESC', reference: 'ASC' } },
    });
    return rows.map((r) => this.toDomain(r));
  }

  async findById(id: string): Promise<OccasionExpense | null> {
    const row = await this.ormRepo.findOne({
      where: { id, deletedAt: IsNull() },
      relations: { shares: true },
      order: { shares: { isMe: 'DESC', reference: 'ASC' } },
    });
    return row ? this.toDomain(row) : null;
  }

  async save(expense: OccasionExpense, manager: EntityManager): Promise<OccasionExpense> {
    const saved = await manager.save(OccasionExpenseOrmEntity, this.toOrm(expense));
    // The share set was not touched, so the caller's hydrated copy is still
    // the truth — `manager.save` returns the expense without its relation.
    return this.toDomain({ ...saved, shares: [] }, expense.shares);
  }

  async saveWithShares(expense: OccasionExpense, manager: EntityManager): Promise<OccasionExpense> {
    const saved = await manager.save(OccasionExpenseOrmEntity, this.toOrm(expense));

    // Delete-then-insert rather than a diff. A diff would have to decide which
    // existing share a given `(reference, amount)` corresponds to, and there is
    // no stable identity to match on — the client sends names, not ids. Worse,
    // a wrong match would keep a debt alive under a share whose amount changed.
    // Wiping is the only version that cannot silently mismatch, and the
    // cascade takes the stale debts with it.
    await manager.delete(OccasionShareOrmEntity, { expenseId: saved.id });

    if (expense.shares.length > 0) {
      await manager.insert(
        OccasionShareOrmEntity,
        expense.shares.map((share) => ({
          id: share.id,
          expenseId: saved.id,
          reference: share.reference,
          amount: share.amount,
          isMe: share.isMe,
        })),
      );
    }

    return this.toDomain({ ...saved, shares: [] }, expense.shares);
  }

  async softDeleteById(id: string, manager: EntityManager): Promise<void> {
    await manager.softDelete(OccasionExpenseOrmEntity, id);
  }

  private toOrm(expense: OccasionExpense) {
    return {
      id: expense.id,
      userId: expense.userId,
      occasionId: expense.occasionId,
      description: expense.description,
      amount: expense.amount,
      date: expense.date,
      categoryId: expense.categoryId,
      paidBy: expense.paidBy,
      createdAt: expense.createdAt,
      updatedAt: expense.updatedAt,
      deletedAt: expense.deletedAt,
    };
  }

  private toDomain(
    orm: OccasionExpenseOrmEntity,
    /** Overrides the ORM relation when the caller already holds the truth. */
    shares?: OccasionShare[],
  ): OccasionExpense {
    return new OccasionExpense(
      orm.id,
      orm.userId,
      orm.occasionId,
      orm.description,
      Number(orm.amount),
      orm.date,
      orm.categoryId,
      orm.paidBy,
      orm.createdAt,
      orm.updatedAt,
      orm.deletedAt,
      shares ?? (orm.shares ?? []).map((s) => this.shareToDomain(s)),
    );
  }

  private shareToDomain(orm: OccasionShareOrmEntity): OccasionShare {
    return new OccasionShare(orm.id, orm.expenseId, orm.reference, Number(orm.amount), orm.isMe);
  }
}
