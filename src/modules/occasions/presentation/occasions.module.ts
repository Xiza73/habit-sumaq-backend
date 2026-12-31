import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DebtsLoansModule } from '@modules/debts-loans/presentation/debts-loans.module';

import { OccasionDebtGenerator } from '../application/services/occasion-debt-generator';
import { CreateOccasionUseCase } from '../application/use-cases/create-occasion.use-case';
import { CreateOccasionExpenseUseCase } from '../application/use-cases/create-occasion-expense.use-case';
import { DeleteOccasionUseCase } from '../application/use-cases/delete-occasion.use-case';
import { DeleteOccasionExpenseUseCase } from '../application/use-cases/delete-occasion-expense.use-case';
import { GetOccasionUseCase } from '../application/use-cases/get-occasion.use-case';
import { ListOccasionExpensesUseCase } from '../application/use-cases/list-occasion-expenses.use-case';
import { ListOccasionsUseCase } from '../application/use-cases/list-occasions.use-case';
import { UpdateOccasionUseCase } from '../application/use-cases/update-occasion.use-case';
import { UpdateOccasionExpenseUseCase } from '../application/use-cases/update-occasion-expense.use-case';
import { OccasionRepository } from '../domain/occasion.repository';
import { OccasionExpenseRepository } from '../domain/occasion-expense.repository';
import { OccasionOrmEntity } from '../infrastructure/persistence/occasion.orm-entity';
import { OccasionRepositoryImpl } from '../infrastructure/persistence/occasion.repository.impl';
import { OccasionExpenseOrmEntity } from '../infrastructure/persistence/occasion-expense.orm-entity';
import { OccasionExpenseRepositoryImpl } from '../infrastructure/persistence/occasion-expense.repository.impl';
import { OccasionShareOrmEntity } from '../infrastructure/persistence/occasion-share.orm-entity';

import { OccasionsController } from './occasions.controller';

/**
 * Occasions — shared expenses tied to a trip, a dinner, a plan.
 *
 * Imports `DebtsLoansModule` for three things: `DebtLoanSettlementComposer`
 * (creates the linked debts inside this module's own transaction),
 * `DebtLoanRepository` (finds and closes them), and
 * `DebtLoanPaymentRepository` (read-only — refuses to regenerate a debt that
 * real money already moved against).
 *
 * One-directional, so no `forwardRef`: `DebtsLoansModule` imports only
 * `CurrencyPoolsModule` and knows nothing about occasions.
 *
 * No `CurrencyPoolsModule` here, unlike monthly-service-payments. Registering
 * an occasion expense does NOT move money: it records who owes whom, and the
 * pool only changes when one of those debts is actually settled — which happens
 * in the debts module, through its own endpoints.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([OccasionOrmEntity, OccasionExpenseOrmEntity, OccasionShareOrmEntity]),
    DebtsLoansModule,
  ],
  controllers: [OccasionsController],
  providers: [
    { provide: OccasionRepository, useClass: OccasionRepositoryImpl },
    { provide: OccasionExpenseRepository, useClass: OccasionExpenseRepositoryImpl },
    OccasionDebtGenerator,
    ListOccasionsUseCase,
    GetOccasionUseCase,
    CreateOccasionUseCase,
    UpdateOccasionUseCase,
    DeleteOccasionUseCase,
    ListOccasionExpensesUseCase,
    CreateOccasionExpenseUseCase,
    UpdateOccasionExpenseUseCase,
    DeleteOccasionExpenseUseCase,
  ],
  exports: [OccasionRepository],
})
export class OccasionsModule {}
