import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { type Currency } from '@common/enums/currency.enum';

/**
 * TypeORM entity for `occasions`. Mirrors the DDL of migration
 * `1741000048000-CreateOccasions` — the CHECK constraint on date ordering
 * lives there, since TypeORM cannot express it.
 *
 * `startDate` / `endDate` are typed `string`, not `Date`: postgres `date` is a
 * calendar day, and hydrating it into a `Date` lands on local midnight, which
 * shifts the day whenever server and user timezones differ. Same convention as
 * `chores.nextDueDate` and `habit_logs.date`.
 */
@Entity('occasions')
@Index('IDX_occasions_userId_startDate', ['userId', 'startDate'])
export class OccasionOrmEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'varchar', length: 120 })
  name: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  notes: string | null;

  @Column({ type: 'varchar', length: 3 })
  currency: Currency;

  @Column({ type: 'date', nullable: true })
  startDate: string | null;

  @Column({ type: 'date', nullable: true })
  endDate: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ type: 'timestamptz' })
  deletedAt: Date | null;
}
