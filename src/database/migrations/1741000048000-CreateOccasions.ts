import { type MigrationInterface, type QueryRunner } from 'typeorm';

/**
 * Occasions: shared expenses tied to a trip, a dinner, a plan.
 *
 * Three tables and one column. The column is the interesting part:
 * `debt_loans.sourceOccasionShareId` is the SECOND nullable origin on that
 * table, beside `sourceMonthlyServicePaymentId`. Two nullable foreign keys
 * rather than a polymorphic `sourceType` + `sourceId`, because a polymorphic
 * pair cannot be a foreign key at all — it would trade real referential
 * integrity for a flexibility nobody asked for, and there are going to be two
 * origins, not twenty.
 *
 * `occasion_shares` holds FIXED amounts, never percentages. Percentages would
 * have to be recomputed on every read, and rounding would stop the parts adding
 * up to the total: 100 split three ways is not three equal numbers, and someone
 * has to keep the cent. The CHECK constraints here guard the pieces; the sum
 * itself is a domain invariant, because a CHECK cannot see sibling rows.
 */
export class CreateOccasions1741000048000 implements MigrationInterface {
  name = 'CreateOccasions1741000048000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "occasions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "userId" uuid NOT NULL,
        "name" character varying(120) NOT NULL,
        "notes" character varying(500),
        "currency" character varying(3) NOT NULL,
        "startDate" date,
        "endDate" date,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deletedAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_occasions" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_occasions_dates_ordered"
          CHECK ("endDate" IS NULL OR "startDate" IS NULL OR "endDate" >= "startDate")
      )
    `);

    await queryRunner.query(`
      ALTER TABLE "occasions"
      ADD CONSTRAINT "FK_occasions_users"
      FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE
    `);

    // The list is always "my occasions, newest first".
    await queryRunner.query(`
      CREATE INDEX "IDX_occasions_userId_startDate"
      ON "occasions" ("userId", "startDate")
    `);

    await queryRunner.query(`
      CREATE TABLE "occasion_expenses" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "userId" uuid NOT NULL,
        "occasionId" uuid NOT NULL,
        "description" character varying(200) NOT NULL,
        "amount" NUMERIC(15,2) NOT NULL,
        "date" date NOT NULL,
        "categoryId" uuid,
        "paidBy" character varying(100),
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deletedAt" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_occasion_expenses" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_occasion_expenses_amount_positive" CHECK ("amount" > 0)
      )
    `);

    await queryRunner.query(`
      ALTER TABLE "occasion_expenses"
      ADD CONSTRAINT "FK_occasion_expenses_users"
      FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE
    `);

    await queryRunner.query(`
      ALTER TABLE "occasion_expenses"
      ADD CONSTRAINT "FK_occasion_expenses_occasions"
      FOREIGN KEY ("occasionId") REFERENCES "occasions"("id") ON DELETE CASCADE
    `);

    // A category is a label, not an owner: dropping one must not take the
    // expense with it, same as elsewhere in the finance modules.
    await queryRunner.query(`
      ALTER TABLE "occasion_expenses"
      ADD CONSTRAINT "FK_occasion_expenses_categories"
      FOREIGN KEY ("categoryId") REFERENCES "categories"("id") ON DELETE SET NULL
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_occasion_expenses_occasionId_date"
      ON "occasion_expenses" ("occasionId", "date")
    `);

    await queryRunner.query(`
      CREATE TABLE "occasion_shares" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "expenseId" uuid NOT NULL,
        "reference" character varying(100) NOT NULL,
        "amount" NUMERIC(15,2) NOT NULL,
        "isMe" boolean NOT NULL DEFAULT false,
        CONSTRAINT "PK_occasion_shares" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_occasion_shares_amount_positive" CHECK ("amount" > 0)
      )
    `);

    await queryRunner.query(`
      ALTER TABLE "occasion_shares"
      ADD CONSTRAINT "FK_occasion_shares_expenses"
      FOREIGN KEY ("expenseId") REFERENCES "occasion_expenses"("id") ON DELETE CASCADE
    `);

    // No functional index on `LOWER(unaccent("reference"))`, for the same
    // reason CreateDebtsLoansTable gave: `unaccent` is STABLE, not IMMUTABLE,
    // so postgres refuses it in an index expression. Duplicate participants
    // are caught in the domain (OCCS_010) instead, and nothing is lost by it:
    // a whole expense's shares are written by one request in one transaction,
    // so there is no concurrent insert for a unique index to catch that the
    // domain check would miss.

    // At most one share per expense can be the user's own.
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_occasion_shares_one_mine"
      ON "occasion_shares" ("expenseId")
      WHERE "isMe" = true
    `);

    await queryRunner.query(`
      ALTER TABLE "debts_loans"
      ADD COLUMN "sourceOccasionShareId" uuid
    `);

    // The debt dies with the share that created it. ON DELETE CASCADE rather
    // than SET NULL: a debt whose share is gone is not an orphan worth keeping,
    // it is a row nothing can explain.
    await queryRunner.query(`
      ALTER TABLE "debts_loans"
      ADD CONSTRAINT "FK_debts_loans_occasion_shares"
      FOREIGN KEY ("sourceOccasionShareId") REFERENCES "occasion_shares"("id") ON DELETE CASCADE
    `);

    // One debt per share, and only where there is a share — a partial unique
    // index, so the thousands of rows with no occasion origin cost nothing.
    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_debts_loans_sourceOccasionShareId"
      ON "debts_loans" ("sourceOccasionShareId")
      WHERE "sourceOccasionShareId" IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "UQ_debts_loans_sourceOccasionShareId"`);
    await queryRunner.query(
      `ALTER TABLE "debts_loans" DROP CONSTRAINT "FK_debts_loans_occasion_shares"`,
    );
    await queryRunner.query(`ALTER TABLE "debts_loans" DROP COLUMN "sourceOccasionShareId"`);

    await queryRunner.query(`DROP INDEX "UQ_occasion_shares_one_mine"`);
    await queryRunner.query(
      `ALTER TABLE "occasion_shares" DROP CONSTRAINT "FK_occasion_shares_expenses"`,
    );
    await queryRunner.query(`DROP TABLE "occasion_shares"`);

    await queryRunner.query(`DROP INDEX "IDX_occasion_expenses_occasionId_date"`);
    await queryRunner.query(
      `ALTER TABLE "occasion_expenses" DROP CONSTRAINT "FK_occasion_expenses_categories"`,
    );
    await queryRunner.query(
      `ALTER TABLE "occasion_expenses" DROP CONSTRAINT "FK_occasion_expenses_occasions"`,
    );
    await queryRunner.query(
      `ALTER TABLE "occasion_expenses" DROP CONSTRAINT "FK_occasion_expenses_users"`,
    );
    await queryRunner.query(`DROP TABLE "occasion_expenses"`);

    await queryRunner.query(`DROP INDEX "IDX_occasions_userId_startDate"`);
    await queryRunner.query(`ALTER TABLE "occasions" DROP CONSTRAINT "FK_occasions_users"`);
    await queryRunner.query(`DROP TABLE "occasions"`);
  }
}
