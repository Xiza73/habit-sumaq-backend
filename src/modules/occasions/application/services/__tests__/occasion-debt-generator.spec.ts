import { type EntityManager } from 'typeorm';

import { Currency } from '@common/enums/currency.enum';
import { type DebtLoanSettlementComposer } from '@modules/debts-loans/application/services/debt-loan-settlement-composer';
import { DebtLoanType } from '@modules/debts-loans/domain/enums/debt-loan-type.enum';

import {
  buildExpense,
  buildOccasion,
  buildShare,
} from '../../../domain/__tests__/occasion.factory';
import { OccasionDebtGenerator } from '../occasion-debt-generator';

describe('OccasionDebtGenerator', () => {
  let composer: jest.Mocked<Pick<DebtLoanSettlementComposer, 'createLinked'>>;
  let generator: OccasionDebtGenerator;

  const FAKE_MGR = { tx: true } as unknown as EntityManager;

  beforeEach(() => {
    composer = { createLinked: jest.fn().mockResolvedValue(undefined) };
    generator = new OccasionDebtGenerator(composer as unknown as DebtLoanSettlementComposer);
  });

  describe('the user paid (paidBy = null)', () => {
    it('creates one LOAN per participant and nothing for the user', async () => {
      const occasion = buildOccasion({ name: 'Cusco 2026', currency: Currency.PEN });
      const expense = buildExpense({
        description: 'Cena del viernes',
        amount: 300,
        paidBy: null,
        shares: [
          buildShare({ id: 's-me', reference: 'Mateo', amount: 100, isMe: true }),
          buildShare({ id: 's-ana', reference: 'Ana', amount: 100 }),
          buildShare({ id: 's-luis', reference: 'Luis', amount: 100 }),
        ],
      });

      const created = await generator.generate(FAKE_MGR, occasion, expense);

      expect(created).toBe(2);
      expect(composer.createLinked).toHaveBeenCalledTimes(2);
      for (const reference of ['Ana', 'Luis']) {
        expect(composer.createLinked).toHaveBeenCalledWith(
          FAKE_MGR,
          expect.objectContaining({ reference, type: DebtLoanType.LOAN, amount: 100 }),
        );
      }
      // The user's own share owes nobody.
      expect(composer.createLinked).not.toHaveBeenCalledWith(
        FAKE_MGR,
        expect.objectContaining({ reference: 'Mateo' }),
      );
    });

    it('links each debt to the share that produced it', async () => {
      const expense = buildExpense({
        paidBy: null,
        shares: [
          buildShare({ id: 's-me', reference: 'Mateo', amount: 100, isMe: true }),
          buildShare({ id: 's-ana', reference: 'Ana', amount: 100 }),
        ],
      });

      await generator.generate(FAKE_MGR, buildOccasion(), expense);

      expect(composer.createLinked).toHaveBeenCalledWith(
        FAKE_MGR,
        expect.objectContaining({ source: { kind: 'occasion-share', id: 's-ana' } }),
      );
    });
  });

  describe('someone else paid', () => {
    it("creates a single DEBT toward the payer, for the user's own share", async () => {
      const expense = buildExpense({
        amount: 300,
        paidBy: 'Ana',
        shares: [
          buildShare({ id: 's-me', reference: 'Mateo', amount: 100, isMe: true }),
          buildShare({ id: 's-ana', reference: 'Ana', amount: 100 }),
          buildShare({ id: 's-luis', reference: 'Luis', amount: 100 }),
        ],
      });

      const created = await generator.generate(FAKE_MGR, buildOccasion(), expense);

      expect(created).toBe(1);
      expect(composer.createLinked).toHaveBeenCalledTimes(1);
      expect(composer.createLinked).toHaveBeenCalledWith(
        FAKE_MGR,
        expect.objectContaining({
          // The OTHER person is the payer, NOT the share's own reference —
          // which here is the user themselves.
          reference: 'Ana',
          type: DebtLoanType.DEBT,
          amount: 100,
          source: { kind: 'occasion-share', id: 's-me' },
        }),
      );
    });

    it('creates nothing when the user took no share', async () => {
      // Third parties' shares would be debts between two third parties, and
      // `DebtLoan.reference` means "the other person" — there is nowhere
      // honest to put them.
      const expense = buildExpense({
        amount: 200,
        paidBy: 'Ana',
        shares: [
          buildShare({ id: 's-ana', reference: 'Ana', amount: 100 }),
          buildShare({ id: 's-luis', reference: 'Luis', amount: 100 }),
        ],
      });

      const created = await generator.generate(FAKE_MGR, buildOccasion(), expense);

      expect(created).toBe(0);
      expect(composer.createLinked).not.toHaveBeenCalled();
    });
  });

  it("inherits the occasion's currency and user, never the expense's", async () => {
    const occasion = buildOccasion({ userId: 'user-42', currency: Currency.USD });
    await generator.generate(FAKE_MGR, occasion, buildExpense({ userId: 'user-42' }));

    expect(composer.createLinked).toHaveBeenCalledWith(
      FAKE_MGR,
      expect.objectContaining({ userId: 'user-42', currency: Currency.USD }),
    );
  });

  it('labels the debt with the occasion and the expense', async () => {
    const occasion = buildOccasion({ name: 'Cusco 2026' });
    const expense = buildExpense({ description: 'Cena del viernes' });

    await generator.generate(FAKE_MGR, occasion, expense);

    expect(composer.createLinked).toHaveBeenCalledWith(
      FAKE_MGR,
      expect.objectContaining({ description: 'Cusco 2026 · Cena del viernes' }),
    );
  });

  it('writes through the caller-supplied manager, never opening its own', async () => {
    // The expense and its debts land in one transaction or neither does.
    const other = { tx: 'other' } as unknown as EntityManager;
    await generator.generate(other, buildOccasion(), buildExpense());
    expect(composer.createLinked).toHaveBeenCalledWith(other, expect.anything());
  });
});
