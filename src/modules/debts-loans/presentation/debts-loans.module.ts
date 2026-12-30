import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CurrencyPoolsModule } from '@modules/currency-pools/presentation/currency-pools.module';

import { DebtLoanSettlementComposer } from '../application/services/debt-loan-settlement-composer';
import { BulkSettleByReferenceUseCase } from '../application/use-cases/bulk-settle-by-reference.use-case';
import { CreateDebtLoanUseCase } from '../application/use-cases/create-debt-loan.use-case';
import { DeleteDebtLoanUseCase } from '../application/use-cases/delete-debt-loan.use-case';
import { DeleteDebtLoanPaymentUseCase } from '../application/use-cases/delete-debt-loan-payment.use-case';
import { GetDebtLoanUseCase } from '../application/use-cases/get-debt-loan.use-case';
import { GetDebtsSummaryUseCase } from '../application/use-cases/get-debts-summary.use-case';
import { ListDebtLoanPaymentsUseCase } from '../application/use-cases/list-debt-loan-payments.use-case';
import { ListDebtsLoansUseCase } from '../application/use-cases/list-debts-loans.use-case';
import { SettleAmountByReferenceUseCase } from '../application/use-cases/settle-amount-by-reference.use-case';
import { SettleDebtLoanUseCase } from '../application/use-cases/settle-debt-loan.use-case';
import { UpdateDebtLoanUseCase } from '../application/use-cases/update-debt-loan.use-case';
import { UpdateDebtLoanPaymentUseCase } from '../application/use-cases/update-debt-loan-payment.use-case';
import { DebtLoanRepository } from '../domain/debt-loan.repository';
import { DebtLoanPaymentRepository } from '../domain/debt-loan-payment.repository';
import { DebtLoanOrmEntity } from '../infrastructure/persistence/debt-loan.orm-entity';
import { DebtLoanRepositoryImpl } from '../infrastructure/persistence/debt-loan.repository.impl';
import { DebtLoanPaymentOrmEntity } from '../infrastructure/persistence/debt-loan-payment.orm-entity';
import { DebtLoanPaymentRepositoryImpl } from '../infrastructure/persistence/debt-loan-payment.repository.impl';

import { DebtsLoansController } from './debts-loans.controller';

/**
 * Native `debts_loans` module. Replaza el subset DEBT/LOAN del módulo
 * legacy `transactions` durante el refactor v1.0.0
 * `accounts-to-modular-finance` (Phase A3-B).
 *
 * Importa `CurrencyPoolsModule` para usar `CurrencyPoolService` en los
 * settle real-payment. Exporta `DebtLoanRepository` (consumido por
 * `reports` para Phase A5) y `DebtLoanSettlementComposer`
 * (shared-service-payments slice 2 — consumido por
 * `MonthlyServicePaymentsModule` para generar/liquidar `LOAN`s dentro de
 * la misma tx del pago compartido).
 *
 * `DebtLoanPayment*` (Fase 1 de payment-history) viven dentro de este
 * mismo módulo — son child del parent `DebtLoan` y no tienen sentido
 * fuera del flujo de settle.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([DebtLoanOrmEntity, DebtLoanPaymentOrmEntity]),
    CurrencyPoolsModule,
  ],
  controllers: [DebtsLoansController],
  providers: [
    { provide: DebtLoanRepository, useClass: DebtLoanRepositoryImpl },
    { provide: DebtLoanPaymentRepository, useClass: DebtLoanPaymentRepositoryImpl },
    ListDebtsLoansUseCase,
    GetDebtLoanUseCase,
    GetDebtsSummaryUseCase,
    CreateDebtLoanUseCase,
    UpdateDebtLoanUseCase,
    DeleteDebtLoanUseCase,
    SettleDebtLoanUseCase,
    BulkSettleByReferenceUseCase,
    SettleAmountByReferenceUseCase,
    ListDebtLoanPaymentsUseCase,
    UpdateDebtLoanPaymentUseCase,
    DeleteDebtLoanPaymentUseCase,
    DebtLoanSettlementComposer,
  ],
  // `DebtLoanPaymentRepository` is exported for Occasions: regenerating or
  // deleting an occasion expense must refuse when real money already moved
  // against the debts it generated, and payment rows are the only record of
  // that. Read-only use — occasions never writes payment history.
  exports: [DebtLoanRepository, DebtLoanPaymentRepository, DebtLoanSettlementComposer],
})
export class DebtsLoansModule {}
