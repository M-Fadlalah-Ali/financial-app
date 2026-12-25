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
  createTransfer,
  deleteTransfer,
  getTransfer,
  getTransferFee,
  listTransfers,
  updateTransfer,
} from '../../src/services/transferService';
import { createWallet } from '../../src/services/walletService';

/* ---------- Helpers ---------- */

interface Fixture {
  usdId: number;
  lydId: number;
  walletUsdA: number;
  walletUsdB: number;
  walletLydA: number;
  walletLydB: number;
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

  const walletUsdA = await createWallet({
    name: 'USD-A',
    currencyId: usdId,
    initialBalance: 1000,
  });
  const walletUsdB = await createWallet({
    name: 'USD-B',
    currencyId: usdId,
    initialBalance: 500,
  });
  const walletLydA = await createWallet({
    name: 'LYD-A',
    currencyId: lydId,
    initialBalance: 1000,
  });
  const walletLydB = await createWallet({
    name: 'LYD-B',
    currencyId: lydId,
    initialBalance: 500,
  });

  const feeCategoryId = await createCategory({
    name: 'Fees',
    type: 'EXPENSE',
  });

  return {
    usdId,
    lydId,
    walletUsdA,
    walletUsdB,
    walletLydA,
    walletLydB,
    feeCategoryId,
  };
}

const DATE = '2026-10-07';

/* ---------- Tests ---------- */

describe('transferService', () => {
  beforeEach(async () => {
    await db.open();
  });

  afterEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()));
  });

  describe('createTransfer — same currency — 01 §6.4', () => {
    it('creates a transfer without fee', async () => {
      const f = await setupFixture();

      const id = await createTransfer({
        sourceWalletId: f.walletUsdA,
        destinationWalletId: f.walletUsdB,
        date: DATE,
        amountStored: 100_000, // 10 USD
        feeEnabled: false,
      });

      const t = await getTransfer(id);
      expect(t?.amount).toBe(100_000);
      expect(t?.destinationAmount).toBe(100_000);
      expect(t?.eventGroupId).toBe(id);

      const fee = await getTransferFee(id);
      expect(fee).toBeUndefined();
    });

    it('creates a transfer with fee, in the same group', async () => {
      const f = await setupFixture();

      const id = await createTransfer({
        sourceWalletId: f.walletUsdA,
        destinationWalletId: f.walletUsdB,
        date: DATE,
        amountStored: 100_000,
        destinationAmountStored: 95_000,
        feeEnabled: true,
        feeCategoryId: f.feeCategoryId,
      });

      const fee = await getTransferFee(id);
      expect(fee).toBeDefined();
      expect(fee?.amount).toBe(5_000);
      expect(fee?.eventGroupId).toBe(id);
      expect(fee?.type).toBe('TRANSFER_FEE');
    });

    it('rejects source = destination', async () => {
      const f = await setupFixture();

      await expect(
        createTransfer({
          sourceWalletId: f.walletUsdA,
          destinationWalletId: f.walletUsdA,
          date: DATE,
          amountStored: 100_000,
          feeEnabled: false,
        }),
      ).rejects.toThrow(ValidationError);
    });

    it('rejects future date', async () => {
      const f = await setupFixture();

      await expect(
        createTransfer({
          sourceWalletId: f.walletUsdA,
          destinationWalletId: f.walletUsdB,
          date: '2099-01-01',
          amountStored: 100_000,
          feeEnabled: false,
        }),
      ).rejects.toThrow(ValidationError);
    });

    it('rejects fee without category when fee > 0', async () => {
      const f = await setupFixture();

      await expect(
        createTransfer({
          sourceWalletId: f.walletUsdA,
          destinationWalletId: f.walletUsdB,
          date: DATE,
          amountStored: 100_000,
          destinationAmountStored: 95_000,
          feeEnabled: true,
        }),
      ).rejects.toThrow(ValidationError);
    });

    it('rejects transfer exceeding source balance', async () => {
      const f = await setupFixture();

      await expect(
        createTransfer({
          sourceWalletId: f.walletUsdB, // has 500 USD
          destinationWalletId: f.walletUsdA,
          date: DATE,
          amountStored: 100_000_000, // 10,000 USD
          feeEnabled: false,
        }),
      ).rejects.toThrow(HistoricalNegativeBalanceError);
    });

    it('rejects archived wallets', async () => {
      const f = await setupFixture();
      await db.table('wallets').update(f.walletUsdB, {
        isArchived: true,
      });

      await expect(
        createTransfer({
          sourceWalletId: f.walletUsdA,
          destinationWalletId: f.walletUsdB,
          date: DATE,
          amountStored: 100_000,
          feeEnabled: false,
        }),
      ).rejects.toThrow(ArchivedEntityError);
    });
  });

  describe('createTransfer — different currencies — 01 §6.4', () => {
    it('creates a cross-currency transfer with rate', async () => {
      const f = await setupFixture();

      // 100 USD → LYD at rate 13000 → 1,300,000 LYD
      const id = await createTransfer({
        sourceWalletId: f.walletUsdA,
        destinationWalletId: f.walletLydA,
        date: DATE,
        amountStored: 1_000_000, // 100 USD
        rateValue: 13000,
        rateScale: 0,
        feeEnabled: false,
      });

      const t = await getTransfer(id);
      expect(t?.amount).toBe(1_000_000);
      expect(t?.destinationAmount).toBe(13_000_000_000);
      expect(t?.exchangeRateValue).toBe(13000);
      expect(t?.exchangeRateScale).toBe(0);
    });

    it('creates a cross-currency transfer with fee', async () => {
      const f = await setupFixture();

      // 100 USD → LYD at 13000, fee 5 USD.
      // destination = (100 - 5) × 13000 = 1,235,000 LYD → stored 12,350,000,000.
      const id = await createTransfer({
        sourceWalletId: f.walletUsdA,
        destinationWalletId: f.walletLydA,
        date: DATE,
        amountStored: 1_000_000, // 100 USD
        rateValue: 13000,
        rateScale: 0,
        feeEnabled: true,
        feeStored: 50_000, // 5 USD
        feeCurrency: 'source',
        feeCategoryId: f.feeCategoryId,
      });

      const t = await getTransfer(id);
      expect(t?.destinationAmount).toBe(12_350_000_000);
      const fee = await getTransferFee(id);
      expect(fee?.amount).toBe(50_000);
    });
  });

  describe('updateTransfer — 01 §6.5', () => {
    it('updates amount and destination', async () => {
      const f = await setupFixture();
      const id = await createTransfer({
        sourceWalletId: f.walletUsdA,
        destinationWalletId: f.walletUsdB,
        date: DATE,
        amountStored: 100_000,
        feeEnabled: false,
      });

      await updateTransfer(id, {
        sourceWalletId: f.walletUsdA,
        destinationWalletId: f.walletUsdB,
        date: DATE,
        amountStored: 200_000,
        feeEnabled: false,
      });

      const t = await getTransfer(id);
      expect(t?.amount).toBe(200_000);
    });

    it('2.32.0: تعديل تحويل بعيداً عن محفظة سبق تمويلها يُفحص تركُها', async () => {
      const f = await setupFixture();
      // محفظة USD ثالثة لاستقبال التحويل المعدَّل.
      const walletUsdC = await createWallet({
        name: 'USD-C',
        currencyId: f.usdId,
        initialBalance: 0,
      });
      // B تبدأ بـ500: يستقبل تحويل 5.00 ثم مصروف 502.00 — يبقى 3.00.
      // وبعد تعديل التحويل بعيداً عنها: 500 - 502 سالب فيُرفض التعديل.
      const id = await createTransfer({
        sourceWalletId: f.walletUsdA,
        destinationWalletId: f.walletUsdB,
        date: DATE,
        amountStored: 50_000, // 5.00 USD
        feeEnabled: false,
      });
      await db.table('financialEvents').add({
        type: 'EXPENSE',
        sourceWalletId: f.walletUsdB,
        amount: 5_020_000, // 502.00 USD
        categoryId: f.feeCategoryId,
        date: DATE,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      } as never);
      await expect(
        updateTransfer(id, {
          sourceWalletId: f.walletUsdA,
          destinationWalletId: walletUsdC,
          date: DATE,
          amountStored: 50_000,
          feeEnabled: false,
        }),
      ).rejects.toThrow();
      // التحويل لم يتغير — الرفض قبل أي كتابة.
      const t = await getTransfer(id);
      expect(t?.destinationWalletId).toBe(f.walletUsdB);
    });

    it('adds a fee on update', async () => {
      const f = await setupFixture();
      const id = await createTransfer({
        sourceWalletId: f.walletUsdA,
        destinationWalletId: f.walletUsdB,
        date: DATE,
        amountStored: 100_000,
        feeEnabled: false,
      });

      await updateTransfer(id, {
        sourceWalletId: f.walletUsdA,
        destinationWalletId: f.walletUsdB,
        date: DATE,
        amountStored: 100_000,
        destinationAmountStored: 95_000,
        feeEnabled: true,
        feeCategoryId: f.feeCategoryId,
      });

      const fee = await getTransferFee(id);
      expect(fee?.amount).toBe(5_000);
    });

    it('ج3: retains the old fee category when the fee amount changes and no category is passed', async () => {
      const f = await setupFixture();
      const id = await createTransfer({
        sourceWalletId: f.walletUsdA,
        destinationWalletId: f.walletUsdB,
        date: DATE,
        amountStored: 100_000,
        destinationAmountStored: 95_000,
        feeEnabled: true,
        feeCategoryId: f.feeCategoryId,
      });

      // تغيّر مقدار الرسوم (5000 → 2000) دون تمرير تصنيف جديد —
      // كان يُرفض قديماً بـ«category required» رغم وجود تصنيف سابق.
      await updateTransfer(id, {
        sourceWalletId: f.walletUsdA,
        destinationWalletId: f.walletUsdB,
        date: DATE,
        amountStored: 100_000,
        destinationAmountStored: 98_000,
        feeEnabled: true,
      });

      const fee = await getTransferFee(id);
      expect(fee?.amount).toBe(2_000);
      expect(fee?.categoryId).toBe(f.feeCategoryId);
    });

    it('removes a fee when it becomes zero', async () => {
      const f = await setupFixture();
      const id = await createTransfer({
        sourceWalletId: f.walletUsdA,
        destinationWalletId: f.walletUsdB,
        date: DATE,
        amountStored: 100_000,
        destinationAmountStored: 95_000,
        feeEnabled: true,
        feeCategoryId: f.feeCategoryId,
      });

      await updateTransfer(id, {
        sourceWalletId: f.walletUsdA,
        destinationWalletId: f.walletUsdB,
        date: DATE,
        amountStored: 100_000,
        destinationAmountStored: 100_000,
        feeEnabled: true,
        feeCategoryId: f.feeCategoryId,
      });

      const fee = await getTransferFee(id);
      expect(fee).toBeUndefined();
    });

    it('rejects a transfer that does not exist', async () => {
      const f = await setupFixture();

      await expect(
        updateTransfer(9999, {
          sourceWalletId: f.walletUsdA,
          destinationWalletId: f.walletUsdB,
          date: DATE,
          amountStored: 100_000,
          feeEnabled: false,
        }),
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('deleteTransfer — 01 §12.2', () => {
    it('deletes transfer and fee together', async () => {
      const f = await setupFixture();
      const id = await createTransfer({
        sourceWalletId: f.walletUsdA,
        destinationWalletId: f.walletUsdB,
        date: DATE,
        amountStored: 100_000,
        destinationAmountStored: 95_000,
        feeEnabled: true,
        feeCategoryId: f.feeCategoryId,
      });

      await deleteTransfer(id);

      expect(await getTransfer(id)).toBeUndefined();
      expect(await getTransferFee(id)).toBeUndefined();
    });

    it('rejects a transfer that does not exist', async () => {
      await expect(deleteTransfer(9999)).rejects.toThrow(
        ValidationError,
      );
    });

    it('rejects deletion that creates a historical negative balance', async () => {
      const f = await setupFixture();

      const id = await createTransfer({
        sourceWalletId: f.walletUsdA,
        destinationWalletId: f.walletUsdB,
        date: DATE,
        amountStored: 4_000_000, // 400 USD
        feeEnabled: false,
      });

      await db.table('financialEvents').add({
        type: 'EXPENSE',
        sourceWalletId: f.walletUsdB,
        amount: 8_000_000, // 800 USD
        date: '2026-10-08',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });

      await expect(deleteTransfer(id)).rejects.toThrow(
        HistoricalNegativeBalanceError,
      );
    });
  });

  describe('listTransfers — 01 §6.7', () => {
    it('returns only transfers, not fees', async () => {
      const f = await setupFixture();
      await createTransfer({
        sourceWalletId: f.walletUsdA,
        destinationWalletId: f.walletUsdB,
        date: DATE,
        amountStored: 100_000,
        destinationAmountStored: 95_000,
        feeEnabled: true,
        feeCategoryId: f.feeCategoryId,
      });

      const list = await listTransfers();
      expect(list).toHaveLength(1);
      expect(list[0].type).toBe('TRANSFER');
    });
  });
});