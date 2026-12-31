import { Injectable } from '@nestjs/common';

import { type EntityManager } from 'typeorm';

import { DebtLoanSettlementComposer } from '@modules/debts-loans/application/services/debt-loan-settlement-composer';
import { DebtLoanType } from '@modules/debts-loans/domain/enums/debt-loan-type.enum';

import { type Occasion } from '../../domain/occasion.entity';
import { type OccasionExpense } from '../../domain/occasion-expense.entity';

/**
 * Turns an expense's shares into real `debts_loans` rows.
 *
 * Its own service because create and update both need it, and because the
 * mapping from "a share" to "a debt" is the one piece of this module that has
 * to be exactly right: get the direction or the reference wrong and the user's
 * debt list says someone owes them money they actually owe.
 *
 * Always writes through the caller's `manager` — the expense and its debts land
 * in one transaction or neither does.
 */
@Injectable()
export class OccasionDebtGenerator {
  constructor(private readonly composer: DebtLoanSettlementComposer) {}

  /**
   * Creates one PENDING debt per share that generates one.
   *
   * Created PENDING, never settled on the spot, unlike the shared-service-payment
   * flow: there the user ticks "already paid back" at the moment of paying the
   * bill. Here, settling happens later and from the debts module — which is the
   * whole reason this module links to real rows instead of keeping its own
   * ledger.
   *
   * @returns how many debts it created, for the caller's log line.
   */
  async generate(
    manager: EntityManager,
    occasion: Occasion,
    expense: OccasionExpense,
  ): Promise<number> {
    const paidByOther = expense.paidByOther;
    let created = 0;

    for (const share of expense.shares) {
      if (!share.generatesDebt(paidByOther)) continue;

      await this.composer.createLinked(manager, {
        userId: occasion.userId,
        // The OTHER person, always. When the user paid, that is the
        // participant whose share this is. When someone else paid, the user's
        // own share is the only one that generates a debt, and the other
        // person is the payer — NOT the share's own reference, which is the
        // user themselves.
        reference: paidByOther ? expense.paidBy! : share.reference,
        currency: occasion.currency,
        amount: share.amount,
        // The user fronted it → they are owed (LOAN). Someone else fronted it
        // → the user owes (DEBT).
        type: paidByOther ? DebtLoanType.DEBT : DebtLoanType.LOAN,
        source: { kind: 'occasion-share' as const, id: share.id },
        description: `${occasion.name} · ${expense.description}`,
      });
      created += 1;
    }

    return created;
  }
}
