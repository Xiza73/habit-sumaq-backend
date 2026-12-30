import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { OccasionShareOrmEntity } from './occasion-share.orm-entity';

/**
 * TypeORM entity for `occasion_expenses`. Mirrors migration
 * `1741000048000-CreateOccasions`.
 *
 * The `shares` relation exists so the list query can hydrate an expense with
 * its participants in one round trip instead of N+1. It is NOT cascaded:
 * writes go through `OccasionExpenseRepository.saveWithShares`, which replaces
 * the share set explicitly on the caller's manager. Cascade would hide that
 * write inside a `save()` the caller cannot see or order.
 */
@Entity('occasion_expenses')
@Index('IDX_occasion_expenses_occasionId_date', ['occasionId', 'date'])
export class OccasionExpenseOrmEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'uuid' })
  occasionId: string;

  @Column({ type: 'varchar', length: 200 })
  description: string;

  @Column({ type: 'numeric', precision: 15, scale: 2 })
  amount: number;

  @Column({ type: 'date' })
  date: string;

  @Column({ type: 'uuid', nullable: true })
  categoryId: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  paidBy: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ type: 'timestamptz' })
  deletedAt: Date | null;

  @OneToMany(() => OccasionShareOrmEntity, (share) => share.expense)
  shares: OccasionShareOrmEntity[];
}
