import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

import { OccasionExpenseOrmEntity } from './occasion-expense.orm-entity';

/**
 * TypeORM entity for `occasion_shares`. Mirrors migration
 * `1741000048000-CreateOccasions`.
 *
 * No `deletedAt`: a share has no life of its own. It dies with its expense,
 * which the FK already handles via `ON DELETE CASCADE`, and the partial unique
 * index `UQ_occasion_shares_one_mine` would be defeated by soft-deleted rows
 * lingering in the table.
 */
@Entity('occasion_shares')
export class OccasionShareOrmEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  expenseId: string;

  @Column({ type: 'varchar', length: 100 })
  reference: string;

  @Column({ type: 'numeric', precision: 15, scale: 2 })
  amount: number;

  @Column({ type: 'boolean', default: false })
  isMe: boolean;

  @ManyToOne(() => OccasionExpenseOrmEntity, (expense) => expense.shares, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'expenseId' })
  expense: OccasionExpenseOrmEntity;
}
