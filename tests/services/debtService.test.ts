import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { db } from '../../src/db/database';
import {
  ArchivedEntityError,
  HistoricalNegativeBalanceError,
  ValidationError,
} from '../../src/db/errors';
import { createCategory } from '../../src/services/categoryService';
import { createCurrency } from '../../src/services/currencyService';
import {
  addPayment,
  archiveDebt,
  createDebt,
  deleteDebt,
  deletePayment,
  getDebt,
  listDebtsForPerson,
  listPaymentsForDebt,
  unarchiveDebt,
  updateDebt,
  updatePayment,
} from '../../src/services/debtService';
import { createPerson } from '../../src/services/personService';
import { createWallet } from '../../src/services/walletService';

/* ---------- Fixture ---------- */

interface Fixture {
  usdId: number;
  lydId: number;
  walletUsd: number;
  walletLyd: number;
  personId: number;
  feeCategoryId: number;
}

async function setupFixture(): Promise<Fixture> {
  const usdId = await createCurrency({
    name: 'USD',
    code: 'USD',
    decimalPlaces: 2,
  });
  const lydId = await createCurrency({
    name: 'LYD',
    code: 'LYD',
    decimalPlaces: 2,
  });

  const walletUsd = await createWallet({
    name: 'USD-Main',
    currencyId: usdId,
    initialBalance: 1000,
  });
  const walletLyd = await createWallet({
    name: 'LYD-Main',
    currencyId: lydId,
    initialBalance: 2_000_000,
  });

  const personId = await createPerson({ name: 'Ali' });
  const feeCategoryId = await createCategory({
    name: 'Fees',
    type: 'EXPENSE',
  });

  return { usdId, lydId, walletUsd, walletLyd, personId, feeCategoryId };
}

const DATE = '2026-10-07';

/* ---------- Tests ---------- */

describe('debtService', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  /* ---------- createDebt ---------- */

  describe('createDebt — 01 §7.1, §7.2, 03 §3.6', () => {
    it('creates a PAYABLE debt that adds to the wallet balance', async () => {
      const f = await setupFixture();

      const id = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletUsd,
        amountStored: 1_000_000, // 100 USD
        date: DATE,
      });

      const debt = await getDebt(id);
      expect(debt?.type).toBe('PAYABLE');
      expect(debt?.originalAmount).toBe(1_000_000);
      expect(debt?.remainingAmount).toBe(1_000_000);
      expect(debt?.status).toBe('active');
      expect(debt?.currencyId).toBe(f.usdId);
      expect(debt?.creationEventId).toBeDefined();

      const ev = await db
        .table('financialEvents')
        .get(debt!.creationEventId!);
      expect(ev?.type).toBe('DEBT_CREATION');
      expect(ev?.debtType).toBe('PAYABLE');
      expect(ev?.sourceWalletId).toBe(f.walletUsd);
    });

    it('creates a RECEIVABLE debt that subtracts from the wallet balance', async () => {
      const f = await setupFixture();

      const id = await createDebt({
        personId: f.personId,
        type: 'RECEIVABLE',
        walletId: f.walletUsd,
        amountStored: 1_000_000, // 100 USD
        date: DATE,
      });

      const debt = await getDebt(id);
      expect(debt?.type).toBe('RECEIVABLE');

      const ev = await db
        .table('financialEvents')
        .get(debt!.creationEventId!);
      expect(ev?.debtType).toBe('RECEIVABLE');
    });

    it('stores wallet currency as debt currency', async () => {
      const f = await setupFixture();

      const id = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletLyd,
        amountStored: 1_000_000,
        date: DATE,
      });

      const debt = await getDebt(id);
      expect(debt?.currencyId).toBe(f.lydId);
    });

    it('rejects future date', async () => {
      const f = await setupFixture();

      await expect(
        createDebt({
          personId: f.personId,
          type: 'PAYABLE',
          walletId: f.walletUsd,
          amountStored: 1_000_000,
          date: '2099-01-01',
        }),
      ).rejects.toThrow(ValidationError);
    });

    it('rejects non-positive amount', async () => {
      const f = await setupFixture();

      await expect(
        createDebt({
          personId: f.personId,
          type: 'PAYABLE',
          walletId: f.walletUsd,
          amountStored: 0,
          date: DATE,
        }),
      ).rejects.toThrow(ValidationError);
    });

    it('rejects a missing person', async () => {
      const f = await setupFixture();

      await expect(
        createDebt({
          personId: 9999,
          type: 'PAYABLE',
          walletId: f.walletUsd,
          amountStored: 1_000_000,
          date: DATE,
        }),
      ).rejects.toThrow(ValidationError);
    });

    it('rejects RECEIVABLE that would make the wallet negative', async () => {
      const f = await setupFixture();

      await expect(
        createDebt({
          personId: f.personId,
          type: 'RECEIVABLE',
          walletId: f.walletUsd,
          amountStored: 100_000_000_000, // huge
          date: DATE,
        }),
      ).rejects.toThrow(HistoricalNegativeBalanceError);
    });
  });

  /* ---------- updateDebt ---------- */

  describe('updateDebt — 01 §7.4', () => {
    it('without payments: updates amount', async () => {
      const f = await setupFixture();
      const id = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletUsd,
        amountStored: 1_000_000,
        date: DATE,
      });

      await updateDebt(id, { amountStored: 2_000_000 });

      const debt = await getDebt(id);
      expect(debt?.originalAmount).toBe(2_000_000);
      expect(debt?.remainingAmount).toBe(2_000_000);
    });

    it('without payments: flips effect when type changes', async () => {
      const f = await setupFixture();
      const id = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletUsd,
        amountStored: 1_000_000,
        date: DATE,
      });

      await updateDebt(id, { type: 'RECEIVABLE' });

      const debt = await getDebt(id);
      expect(debt?.type).toBe('RECEIVABLE');
      const ev = await db
        .table('financialEvents')
        .get(debt!.creationEventId!);
      expect(ev?.debtType).toBe('RECEIVABLE');
    });

    it('with payments: rejects type change', async () => {
      const f = await setupFixture();
      const id = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletUsd,
        amountStored: 1_000_000,
        date: DATE,
      });

      await addPayment({
        debtId: id,
        walletId: f.walletUsd,
        date: DATE,
        destinationAmountStored: 200_000,
        feeEnabled: false,
      });

      await expect(
        updateDebt(id, { type: 'RECEIVABLE' }),
      ).rejects.toThrow(ValidationError);
    });

    it('with payments: rejects amount smaller than sum of payments', async () => {
      const f = await setupFixture();
      const id = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletUsd,
        amountStored: 1_000_000,
        date: DATE,
      });

      await addPayment({
        debtId: id,
        walletId: f.walletUsd,
        date: DATE,
        destinationAmountStored: 300_000,
        feeEnabled: false,
      });

      await expect(
        updateDebt(id, { amountStored: 200_000 }),
      ).rejects.toThrow(ValidationError);
    });

    it('archived: allows only descriptive fields', async () => {
      const f = await setupFixture();
      const id = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletUsd,
        amountStored: 1_000_000,
        date: DATE,
      });
      await archiveDebt(id);

      await updateDebt(id, {
        dueDate: '2026-12-01',
        notes: 'updated',
        amountStored: 5_000_000,
        type: 'RECEIVABLE',
      });

      const debt = await getDebt(id);
      expect(debt?.dueDate).toBe('2026-12-01');
      expect(debt?.notes).toBe('updated');
      expect(debt?.originalAmount).toBe(1_000_000);
      expect(debt?.type).toBe('PAYABLE');
    });
  });

  /* ---------- deleteDebt ---------- */

  describe('deleteDebt — 01 §7.5', () => {
    it('deletes debt and creation event', async () => {
      const f = await setupFixture();
      const id = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletUsd,
        amountStored: 1_000_000,
        date: DATE,
      });
      const debt = await getDebt(id);

      await deleteDebt(id);

      expect(await getDebt(id)).toBeUndefined();
      expect(
        await db.table('financialEvents').get(debt!.creationEventId!),
      ).toBeUndefined();
    });

    it('rejects deletion when payments exist', async () => {
      const f = await setupFixture();
      const id = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletUsd,
        amountStored: 1_000_000,
        date: DATE,
      });

      await addPayment({
        debtId: id,
        walletId: f.walletUsd,
        date: DATE,
        destinationAmountStored: 200_000,
        feeEnabled: false,
      });

      await expect(deleteDebt(id)).rejects.toThrow(ValidationError);
    });
  });

  /* ---------- archiveDebt ---------- */

  describe('archiveDebt — 01 §7.5', () => {
    it('sets isArchived without changing status or remaining', async () => {
      const f = await setupFixture();
      const id = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletUsd,
        amountStored: 1_000_000,
        date: DATE,
      });

      await archiveDebt(id);

      const debt = await getDebt(id);
      expect(debt?.isArchived).toBe(true);
      expect(debt?.status).toBe('active');
      expect(debt?.remainingAmount).toBe(1_000_000);
    });

    it('unarchive restores visibility without status change', async () => {
      const f = await setupFixture();
      const id = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletUsd,
        amountStored: 1_000_000,
        date: DATE,
      });
      await archiveDebt(id);
      await unarchiveDebt(id);

      expect((await getDebt(id))?.isArchived).toBe(false);
    });
  });

  /* ---------- addPayment ---------- */

  describe('addPayment — 01 §7.3', () => {
    it('same currency: adds payment and reduces remaining', async () => {
      const f = await setupFixture();
      const id = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletUsd,
        amountStored: 1_000_000,
        date: DATE,
      });

      await addPayment({
        debtId: id,
        walletId: f.walletUsd,
        date: DATE,
        destinationAmountStored: 300_000,
        feeEnabled: false,
      });

      const debt = await getDebt(id);
      expect(debt?.remainingAmount).toBe(700_000);

      const payments = await listPaymentsForDebt(id);
      expect(payments).toHaveLength(1);
    });

    it('same currency with fee', async () => {
      const f = await setupFixture();
      const id = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletUsd,
        amountStored: 1_000_000,
        date: DATE,
      });

      await addPayment({
        debtId: id,
        walletId: f.walletUsd,
        date: DATE,
        destinationAmountStored: 300_000,
        feeEnabled: true,
        feeStored: 50_000,
        feeCurrency: 'source',
        feeCategoryId: f.feeCategoryId,
      });

      const debt = await getDebt(id);
      expect(debt?.remainingAmount).toBe(700_000);

      const payments = await listPaymentsForDebt(id);
      const ev = await db
        .table('financialEvents')
        .get(payments[0].financialEventId);
      expect(ev?.amount).toBe(350_000); // 300_000 + 50_000
      expect(ev?.destinationAmount).toBe(300_000);
    });

    it('cross-currency: pays using different wallet currency', async () => {
      const f = await setupFixture();

      // Debt in LYD (from LYD wallet), payment from USD wallet.
      const id = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletLyd,
        amountStored: 13_000_000_000, // 1,300,000 LYD
        date: DATE,
      });

      // Pay 100 USD → 1,300,000 LYD (rate 13000).
      await addPayment({
        debtId: id,
        walletId: f.walletUsd,
        date: DATE,
        destinationAmountStored: 13_000_000_000, // 1,300,000 LYD
        rateValue: 13000,
        rateScale: 0,
        feeEnabled: false,
      });

      const debt = await getDebt(id);
      expect(debt?.remainingAmount).toBe(0);
      expect(debt?.status).toBe('settled');

      const payments = await listPaymentsForDebt(id);
      const ev = await db
        .table('financialEvents')
        .get(payments[0].financialEventId);
      expect(ev?.amount).toBe(1_000_000); // 100 USD
      expect(ev?.destinationAmount).toBe(13_000_000_000);
    });

    it('rejects payment exceeding remaining amount', async () => {
      const f = await setupFixture();
      const id = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletUsd,
        amountStored: 500_000,
        date: DATE,
      });

      await expect(
        addPayment({
          debtId: id,
          walletId: f.walletUsd,
          date: DATE,
          destinationAmountStored: 600_000,
          feeEnabled: false,
        }),
      ).rejects.toThrow(ValidationError);
    });

    it('rejects adding payment to an archived debt', async () => {
      const f = await setupFixture();
      const id = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletUsd,
        amountStored: 1_000_000,
        date: DATE,
      });
      await archiveDebt(id);

      await expect(
        addPayment({
          debtId: id,
          walletId: f.walletUsd,
          date: DATE,
          destinationAmountStored: 100_000,
          feeEnabled: false,
        }),
      ).rejects.toThrow(ArchivedEntityError);
    });

    it('rejects payment that makes wallet balance negative', async () => {
      const f = await setupFixture();

      const id = await createDebt({
        personId: f.personId,
        type: 'RECEIVABLE',
        walletId: f.walletUsd,
        amountStored: 1_000_000,
        date: DATE,
      });

      await expect(
        addPayment({
          debtId: id,
          walletId: f.walletUsd,
          date: DATE,
          destinationAmountStored: 100_000_000_000, // huge, exceeds debt too
          feeEnabled: false,
        }),
      ).rejects.toThrow();
    });

    it('marks debt settled when remaining reaches zero', async () => {
      const f = await setupFixture();
      const id = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletUsd,
        amountStored: 500_000,
        date: DATE,
      });

      await addPayment({
        debtId: id,
        walletId: f.walletUsd,
        date: DATE,
        destinationAmountStored: 500_000,
        feeEnabled: false,
      });

      const debt = await getDebt(id);
      expect(debt?.status).toBe('settled');
      expect(debt?.remainingAmount).toBe(0);
    });
  });

  /* ---------- updatePayment ---------- */

  describe('updatePayment — 01 §7.4', () => {
    it('updates payment amount and recomputes remaining', async () => {
      const f = await setupFixture();
      const id = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletUsd,
        amountStored: 1_000_000,
        date: DATE,
      });

      await addPayment({
        debtId: id,
        walletId: f.walletUsd,
        date: DATE,
        destinationAmountStored: 300_000,
        feeEnabled: false,
      });

      const payments = await listPaymentsForDebt(id);

      await updatePayment(payments[0].id, {
        walletId: f.walletUsd,
        date: DATE,
        destinationAmountStored: 500_000,
        feeEnabled: false,
      });

      const debt = await getDebt(id);
      expect(debt?.remainingAmount).toBe(500_000);
    });

    it('reopens a settled debt when payment is reduced', async () => {
      const f = await setupFixture();
      const id = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletUsd,
        amountStored: 500_000,
        date: DATE,
      });

      await addPayment({
        debtId: id,
        walletId: f.walletUsd,
        date: DATE,
        destinationAmountStored: 500_000,
        feeEnabled: false,
      });
      expect((await getDebt(id))?.status).toBe('settled');

      const payments = await listPaymentsForDebt(id);
      await updatePayment(payments[0].id, {
        walletId: f.walletUsd,
        date: DATE,
        destinationAmountStored: 300_000,
        feeEnabled: false,
      });

      const debt = await getDebt(id);
      expect(debt?.status).toBe('active');
      expect(debt?.remainingAmount).toBe(200_000);
    });

    it('rejects update that would exceed debt original amount', async () => {
      const f = await setupFixture();
      const id = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletUsd,
        amountStored: 500_000,
        date: DATE,
      });

      await addPayment({
        debtId: id,
        walletId: f.walletUsd,
        date: DATE,
        destinationAmountStored: 300_000,
        feeEnabled: false,
      });

      const payments = await listPaymentsForDebt(id);
      await expect(
        updatePayment(payments[0].id, {
          walletId: f.walletUsd,
          date: DATE,
          destinationAmountStored: 900_000,
          feeEnabled: false,
        }),
      ).rejects.toThrow(ValidationError);
    });
  });

  /* ---------- deletePayment ---------- */

  describe('deletePayment — 03 §3.7', () => {
    it('deletes payment, event, and recomputes debt', async () => {
      const f = await setupFixture();
      const id = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletUsd,
        amountStored: 1_000_000,
        date: DATE,
      });

      await addPayment({
        debtId: id,
        walletId: f.walletUsd,
        date: DATE,
        destinationAmountStored: 300_000,
        feeEnabled: false,
      });

      const payments = await listPaymentsForDebt(id);
      const eventId = payments[0].financialEventId;

      await deletePayment(payments[0].id);

      expect(await listPaymentsForDebt(id)).toHaveLength(0);
      expect(
        await db.table('financialEvents').get(eventId),
      ).toBeUndefined();
      expect((await getDebt(id))?.remainingAmount).toBe(1_000_000);
    });

    it('reopens a settled debt after deleting its payment', async () => {
      const f = await setupFixture();
      const id = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletUsd,
        amountStored: 500_000,
        date: DATE,
      });

      await addPayment({
        debtId: id,
        walletId: f.walletUsd,
        date: DATE,
        destinationAmountStored: 500_000,
        feeEnabled: false,
      });
      expect((await getDebt(id))?.status).toBe('settled');

      const payments = await listPaymentsForDebt(id);
      await deletePayment(payments[0].id);

      const debt = await getDebt(id);
      expect(debt?.status).toBe('active');
      expect(debt?.remainingAmount).toBe(500_000);
    });

    it('rejects deleting payment of an archived debt', async () => {
      const f = await setupFixture();
      const id = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletUsd,
        amountStored: 1_000_000,
        date: DATE,
      });

      await addPayment({
        debtId: id,
        walletId: f.walletUsd,
        date: DATE,
        destinationAmountStored: 300_000,
        feeEnabled: false,
      });

      const payments = await listPaymentsForDebt(id);
      await archiveDebt(id);

      await expect(deletePayment(payments[0].id)).rejects.toThrow(
        ArchivedEntityError,
      );
    });
  });

  /* ---------- Queries ---------- */

  describe('queries', () => {
    it('listDebtsForPerson returns only that person debts', async () => {
      const f = await setupFixture();
      const otherPerson = await createPerson({ name: 'Sara' });

      const id1 = await createDebt({
        personId: f.personId,
        type: 'PAYABLE',
        walletId: f.walletUsd,
        amountStored: 100_000,
        date: DATE,
      });
      await createDebt({
        personId: otherPerson,
        type: 'PAYABLE',
        walletId: f.walletUsd,
        amountStored: 100_000,
        date: DATE,
      });

      const list = await listDebtsForPerson(f.personId);
      expect(list.map((d) => d.id)).toEqual([id1]);
    });
  });
});