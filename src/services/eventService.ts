import { db } from '../db/database';
import { listEventsTouchingWallet } from '../db/walletEventsQuery';
import type {
  AdjustmentDirection,
  Category,
  EventSource,
  EventType,
  FinancialEvent,
  Wallet,
} from '../db/types';
import {
  ArchivedEntityError,
  ConcurrencyError,
  ValidationError,
} from '../db/errors';
import { runInTransaction } from '../db/transaction';
import { validateHistoricalBalance } from '../domain/balanceService';
import { reconcilePlanLinksForDeletedEvents } from './planService';
import {
  getCategoryRequired,
  recordLastEventType,
} from './settingsService';

/* ---------- Types ---------- */

export type StandardEventType =
  | 'INCOME'
  | 'EXPENSE'
  | 'RETURN_EXPENSE'
  | 'RETURN_INCOME';

export interface CreateStandardEventInput {
  type: StandardEventType;
  walletId: number;
  amountStored: number;
  date: string;
  categoryId?: number;
  notes?: string;
  /**
   * 2.30.0 — مصدر الحركة: «يدوي» ما لم يُذكر غير ذلك؛ ويذكره مسار
   * تولّد الحركة من قاعدة متكررة بـ«generated».
   */
  source?: EventSource;
}

export interface CreateAdjustmentInput {
  walletId: number;
  amountStored: number;
  direction: AdjustmentDirection;
  adjustmentNote: string;
  date: string;
  notes?: string;
}

export interface UpdateStandardEventInput {
  type?: StandardEventType;
  walletId?: number;
  amountStored?: number;
  date?: string;
  categoryId?: number | null;
  notes?: string;
  /**
   * 2.38.0 — حارس التعديل المتزامن: قيمة updatedAt كما رأتها الشاشة
   * عند الفتح. إن تغيّر الصف بعدها (تحرير من نافذة/تبويب آخر) رُفض
   * التعديل قبل كتابة أي شيء بدل الكتابة فوق نسخة أحدث بصمت.
   * اختياري عمداً: من لا يمرره (المسارات الداخلية) لا يتأثر إطلاقاً.
   */
  expectedUpdatedAt?: number;
}

export interface UpdateAdjustmentInput {
  walletId?: number;
  amountStored?: number;
  direction?: AdjustmentDirection;
  adjustmentNote?: string;
  date?: string;
  notes?: string;
  /** 2.38.0 — حارس التعديل المتزامن (انظر UpdateStandardEventInput). */
  expectedUpdatedAt?: number;
}

/* ---------- Helpers ---------- */

function todayLocalISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function assertNotFuture(date: string): void {
  if (date > todayLocalISO()) {
    throw new ValidationError('Future dates are not allowed.');
  }
}

async function loadWallet(id: number): Promise<Wallet> {
  const w = await db.table('wallets').get(id);
  if (!w) throw new ValidationError(`Wallet ${id} not found.`);
  return w;
}

async function loadEventsForWallet(
  walletId: number,
): Promise<FinancialEvent[]> {
  // R4 (2.23.0): استعلام مفهرس بدل سحب الجدول كاملاً — عقد الترتيب
  // مسؤولية sortEventsChronologically كما كان (انظر walletEventsQuery).
  return listEventsTouchingWallet(walletId);
}

async function validateWalletAfter(
  walletId: number,
  excludeEventIds: number[],
  include: FinancialEvent[],
): Promise<void> {
  const wallet = await loadWallet(walletId);
  const exclude = new Set(excludeEventIds);
  const existing = (await loadEventsForWallet(walletId)).filter(
    (e) => !exclude.has(e.id),
  );
  validateHistoricalBalance(wallet, [...existing, ...include]);
}

async function resolveCategoryForEvent(
  type: StandardEventType,
  categoryId: number | undefined,
  enforceRequired: boolean,
): Promise<number | undefined> {
  const required = enforceRequired && (await getCategoryRequired());

  if (categoryId === undefined) {
    if (required) {
      throw new ValidationError(
        'Category is required for this event type.',
      );
    }
    return undefined;
  }

  const cat = (await db
    .table('categories')
    .get(categoryId)) as Category | undefined;
  if (!cat) {
    throw new ValidationError(`Category ${categoryId} not found.`);
  }
  if (cat.isArchived) {
    throw new ArchivedEntityError('Category is archived.');
  }

  const expectedBase: 'INCOME' | 'EXPENSE' =
    type === 'INCOME' || type === 'RETURN_INCOME' ? 'INCOME' : 'EXPENSE';

  if (cat.type !== 'BOTH' && cat.type !== expectedBase) {
    throw new ValidationError(
      `Category type ${cat.type} does not match event type ${type}.`,
    );
  }

  return categoryId;
}

/* ---------- Queries ---------- */

export async function getEvent(
  id: number,
): Promise<FinancialEvent | undefined> {
  return db.table('financialEvents').get(id);
}

export async function listEvents(): Promise<FinancialEvent[]> {
  return db.table('financialEvents').toArray();
}

export async function listEventsForWallet(
  walletId: number,
): Promise<FinancialEvent[]> {
  return loadEventsForWallet(walletId);
}

/* ---------- Create standard event ---------- */

export async function createStandardEvent(
  input: CreateStandardEventInput,
): Promise<number> {
  if (input.amountStored <= 0) {
    throw new ValidationError('Amount must be positive.');
  }
  assertNotFuture(input.date);

  return runInTransaction(async () => {
    const wallet = await loadWallet(input.walletId);
    if (wallet.isArchived) {
      throw new ArchivedEntityError('Wallet is archived.');
    }

    const categoryId = await resolveCategoryForEvent(
      input.type,
      input.categoryId,
      true,
    );

    const now = Date.now();
    const candidate: FinancialEvent = {
      id: Number.MAX_SAFE_INTEGER,
      type: input.type,
      sourceWalletId: input.walletId,
      amount: input.amountStored,
      destinationAmount: undefined,
      exchangeRateValue: undefined,
      exchangeRateScale: undefined,
      date: input.date,
      categoryId,
      notes: input.notes,
      relatedEventId: undefined,
      debtId: undefined,
      eventGroupId: undefined,
      debtType: undefined,
      adjustmentDirection: undefined,
      adjustmentNote: undefined,
      initialBalanceMarker: undefined,
      source: input.source ?? 'manual',
      createdAt: now,
      updatedAt: now,
    };

    await validateWalletAfter(input.walletId, [], [candidate]);

    const { id: _ignore, ...insert } = candidate;
    void _ignore;

    const eventId = (await db
      .table('financialEvents')
      .add(insert)) as number;

    await recordLastEventType(input.type as EventType);

    return eventId;
  });
}

/* ---------- Create adjustment ---------- */

export async function createAdjustment(
  input: CreateAdjustmentInput,
): Promise<number> {
  if (input.amountStored <= 0) {
    throw new ValidationError('Amount must be positive.');
  }
  if (!input.adjustmentNote.trim()) {
    throw new ValidationError('Adjustment note is required.');
  }
  assertNotFuture(input.date);

  return runInTransaction(async () => {
    const wallet = await loadWallet(input.walletId);
    if (wallet.isArchived) {
      throw new ArchivedEntityError('Wallet is archived.');
    }

    const now = Date.now();
    const candidate: FinancialEvent = {
      id: Number.MAX_SAFE_INTEGER,
      type: 'ADJUSTMENT',
      sourceWalletId: input.walletId,
      amount: input.amountStored,
      destinationAmount: undefined,
      exchangeRateValue: undefined,
      exchangeRateScale: undefined,
      date: input.date,
      categoryId: undefined,
      notes: input.notes,
      relatedEventId: undefined,
      debtId: undefined,
      eventGroupId: undefined,
      debtType: undefined,
      adjustmentDirection: input.direction,
      adjustmentNote: input.adjustmentNote,
      initialBalanceMarker: undefined,
      source: 'manual',
      createdAt: now,
      updatedAt: now,
    };

    await validateWalletAfter(input.walletId, [], [candidate]);

    const { id: _ignore, ...insert } = candidate;
    void _ignore;

    return (await db
      .table('financialEvents')
      .add(insert)) as number;
  });
}

/* ---------- Update standard event ---------- */

export async function updateStandardEvent(
  eventId: number,
  patch: UpdateStandardEventInput,
): Promise<void> {
  if (patch.date !== undefined) assertNotFuture(patch.date);
  if (patch.amountStored !== undefined && patch.amountStored <= 0) {
    throw new ValidationError('Amount must be positive.');
  }

  return runInTransaction(async () => {
    const existing = await db
      .table('financialEvents')
      .get(eventId);
    if (!existing) {
      throw new ValidationError(`Event ${eventId} not found.`);
    }

    // 2.38.0 — حارس التعديل المتزامن (03 §6.16): إن كان الصف تغيّر بعد
    // أن فتحت الشاشة نسختها، فالرفض قبل أي كتابة — لا كتابة فوق الأحدث
    // بصمت. في الاستعمال العادي بنافذة واحدة لا يشتعل أبداً: القيمة
    // الممرَّرة تُقرأ من الصف نفسه لحظة الفتح.
    if (
      patch.expectedUpdatedAt !== undefined &&
      patch.expectedUpdatedAt !== existing.updatedAt
    ) {
      throw new ConcurrencyError(
        'Event was modified elsewhere. Reopen it to edit the latest version.',
      );
    }

    if (
      existing.type !== 'INCOME' &&
      existing.type !== 'EXPENSE' &&
      existing.type !== 'RETURN_EXPENSE' &&
      existing.type !== 'RETURN_INCOME'
    ) {
      throw new ValidationError(
        'Event type does not support this operation.',
      );
    }

    await rejectIfManagedElsewhere(existing);

    // ج7 (01 §559): حركة مرتبطة بدفعة خطة منفَّذة (وجود
    // financialEventId في الدفعة يعني أنها نُفِّذت) لا تُنقَل بين
    // المحافظ من سجل الحركات — نقلها يفسد أثر الدفعة المنفَّذة؛
    // التعديل يكون من شاشة الخطة.
    if (
      patch.walletId !== undefined &&
      patch.walletId !== existing.sourceWalletId
    ) {
      const linkedPayment = await db
        .table('planPayments')
        .where('financialEventId')
        .equals(eventId)
        .first();
      if (linkedPayment) {
        throw new ValidationError(
          'Cannot move an event linked to a plan payment. Edit it from the plan screen.',
        );
      }
    }

    const newType: StandardEventType = (patch.type ??
      existing.type) as StandardEventType;

    let categoryId: number | undefined = existing.categoryId;
    if (patch.categoryId === null) {
      categoryId = undefined;
    } else if (patch.categoryId !== undefined) {
      categoryId = patch.categoryId;
    }

    const resolvedCategoryId = await resolveCategoryForEvent(
      newType,
      categoryId,
      patch.type !== undefined || patch.categoryId !== undefined,
    );

    const newWalletId = patch.walletId ?? existing.sourceWalletId;
    const newWallet = await loadWallet(newWalletId);
    if (newWallet.isArchived) {
      throw new ArchivedEntityError('New wallet is archived.');
    }

    const now = Date.now();
    const candidate: FinancialEvent = {
      ...existing,
      type: newType,
      sourceWalletId: newWalletId,
      amount: patch.amountStored ?? existing.amount,
      date: patch.date ?? existing.date,
      categoryId: resolvedCategoryId,
      notes: patch.notes ?? existing.notes,
      updatedAt: now,
    };

    const exclude = [eventId];

    if (newWalletId !== existing.sourceWalletId) {
      await validateWalletAfter(existing.sourceWalletId, exclude, []);
    }

    await validateWalletAfter(newWalletId, exclude, [candidate]);

    await db.table('financialEvents').update(eventId, {
      type: newType,
      sourceWalletId: newWalletId,
      amount: candidate.amount,
      date: candidate.date,
      categoryId: candidate.categoryId,
      notes: candidate.notes,
      updatedAt: now,
    });
  });
}

/* ---------- Update adjustment ---------- */

export async function updateAdjustment(
  eventId: number,
  patch: UpdateAdjustmentInput,
): Promise<void> {
  if (patch.date !== undefined) assertNotFuture(patch.date);
  if (patch.amountStored !== undefined && patch.amountStored <= 0) {
    throw new ValidationError('Amount must be positive.');
  }

  return runInTransaction(async () => {
    const existing = await db
      .table('financialEvents')
      .get(eventId);
    if (!existing) {
      throw new ValidationError(`Event ${eventId} not found.`);
    }
    if (existing.type !== 'ADJUSTMENT') {
      throw new ValidationError('Event is not an adjustment.');
    }

    // 2.38.0 — حارس التعديل المتزامن: نفس عقد updateStandardEvent.
    if (
      patch.expectedUpdatedAt !== undefined &&
      patch.expectedUpdatedAt !== existing.updatedAt
    ) {
      throw new ConcurrencyError(
        'Event was modified elsewhere. Reopen it to edit the latest version.',
      );
    }

    await rejectIfManagedElsewhere(existing);

    const newWalletId = patch.walletId ?? existing.sourceWalletId;
    const newWallet = await loadWallet(newWalletId);
    if (newWallet.isArchived) {
      throw new ArchivedEntityError('New wallet is archived.');
    }

    const newDirection =
      patch.direction ?? existing.adjustmentDirection ?? 'INCREASE';
    const newNote =
      patch.adjustmentNote ?? existing.adjustmentNote ?? '';
    if (!newNote.trim()) {
      throw new ValidationError('Adjustment note is required.');
    }

    const now = Date.now();
    const candidate: FinancialEvent = {
      ...existing,
      sourceWalletId: newWalletId,
      amount: patch.amountStored ?? existing.amount,
      date: patch.date ?? existing.date,
      notes: patch.notes ?? existing.notes,
      adjustmentDirection: newDirection,
      adjustmentNote: newNote,
      updatedAt: now,
    };

    const exclude = [eventId];
    if (newWalletId !== existing.sourceWalletId) {
      await validateWalletAfter(existing.sourceWalletId, exclude, []);
    }
    await validateWalletAfter(newWalletId, exclude, [candidate]);

    await db.table('financialEvents').update(eventId, {
      sourceWalletId: candidate.sourceWalletId,
      amount: candidate.amount,
      date: candidate.date,
      notes: candidate.notes,
      adjustmentDirection: candidate.adjustmentDirection,
      adjustmentNote: candidate.adjustmentNote,
      updatedAt: now,
    });
  });
}

/* ---------- Delete event ---------- */

export async function deleteEvent(eventId: number): Promise<void> {
  return runInTransaction(async () => {
    const existing = await db
      .table('financialEvents')
      .get(eventId);
    if (!existing) {
      throw new ValidationError(`Event ${eventId} not found.`);
    }

    if (existing.type === 'TRANSFER' || existing.type === 'TRANSFER_FEE') {
      throw new ValidationError(
        'Delete transfer events through the transfer service.',
      );
    }
    if (
      existing.type === 'DEBT_CREATION' ||
      existing.type === 'DEBT_PAYMENT' ||
      existing.type === 'DEBT_RECEIPT'
    ) {
      throw new ValidationError(
        'Delete debt events through the debt service.',
      );
    }

    // أ2: فصل دفعات الخطط المرتبطة قبل الشطب — نفس المنطق المعتمد
    // في transferService: رفض خطة مؤرشفة، تفريغ الربط، وإعادة فتح.
    await reconcilePlanLinksForDeletedEvents([eventId]);

    await validateWalletAfter(existing.sourceWalletId, [eventId], []);

    await db.table('financialEvents').delete(eventId);
  });
}

/* ---------- Initial balance: create / update / delete ---------- */

/**
 * Creates a new INITIAL_BALANCE event for a wallet.
 * Reference: 01 §3.1
 */
export async function createInitialBalance(
  walletId: number,
  amountStored: number,
): Promise<number> {
  if (amountStored <= 0) {
    throw new ValidationError('Amount must be positive.');
  }

  return runInTransaction(async () => {
    await loadWallet(walletId);

    const existing = await db
      .table('financialEvents')
      .where('initialBalanceMarker')
      .equals(walletId)
      .first();
    if (existing) {
      throw new ValidationError(
        'Wallet already has an initial balance event.',
      );
    }

    const now = Date.now();
    const candidate: FinancialEvent = {
      id: Number.MAX_SAFE_INTEGER,
      type: 'INITIAL_BALANCE',
      sourceWalletId: walletId,
      amount: amountStored,
      destinationAmount: undefined,
      exchangeRateValue: undefined,
      exchangeRateScale: undefined,
      date: undefined,
      categoryId: undefined,
      notes: undefined,
      relatedEventId: undefined,
      debtId: undefined,
      eventGroupId: undefined,
      debtType: undefined,
      adjustmentDirection: undefined,
      adjustmentNote: undefined,
      initialBalanceMarker: walletId,
      source: 'manual',
      createdAt: now,
      updatedAt: now,
    };

    await validateWalletAfter(walletId, [], [candidate]);

    const { id: _ignore, ...insert } = candidate;
    void _ignore;

    return (await db
      .table('financialEvents')
      .add(insert)) as number;
  });
}

/**
 * Updates the INITIAL_BALANCE event of a wallet.
 * Reference: 01 §3.1, 03 §6.6
 */
export async function updateInitialBalance(
  walletId: number,
  newAmountStored: number,
  notes?: string,
): Promise<void> {
  if (newAmountStored <= 0) {
    throw new ValidationError('Amount must be positive.');
  }

  return runInTransaction(async () => {
    await loadWallet(walletId);
    const existing = await db
      .table('financialEvents')
      .where('initialBalanceMarker')
      .equals(walletId)
      .first();
    if (!existing) {
      throw new ValidationError(
        'Wallet has no initial balance event.',
      );
    }

    const now = Date.now();
    const candidate: FinancialEvent = {
      ...existing,
      amount: newAmountStored,
      notes: notes ?? existing.notes,
      updatedAt: now,
    };

    await validateWalletAfter(walletId, [existing.id], [candidate]);

    await db.table('financialEvents').update(existing.id, {
      amount: newAmountStored,
      notes: candidate.notes,
      updatedAt: now,
    });
  });
}

/**
 * Deletes the INITIAL_BALANCE event of a wallet.
 * Reference: 01 §3.1, 03 §6.6
 */
export async function deleteInitialBalance(
  walletId: number,
): Promise<void> {
  return runInTransaction(async () => {
    await loadWallet(walletId);
    const existing = await db
      .table('financialEvents')
      .where('initialBalanceMarker')
      .equals(walletId)
      .first();
    if (!existing) {
      throw new ValidationError(
        'Wallet has no initial balance event.',
      );
    }

    await validateWalletAfter(walletId, [existing.id], []);
    await db.table('financialEvents').delete(existing.id);
  });
}

/* ---------- Guard ---------- */

async function rejectIfManagedElsewhere(
  event: FinancialEvent,
): Promise<void> {
  if (event.type === 'DEBT_CREATION') {
    throw new ValidationError(
      'Edit debt creation through the debt service.',
    );
  }
  if (event.type === 'DEBT_PAYMENT' || event.type === 'DEBT_RECEIPT') {
    throw new ValidationError(
      'Edit debt payments through the debt service.',
    );
  }
  if (event.type === 'TRANSFER' || event.type === 'TRANSFER_FEE') {
    throw new ValidationError(
      'Edit transfers through the transfer service.',
    );
  }

  const planPayment = await db
    .table('planPayments')
    .where('financialEventId')
    .equals(event.id)
    .first();
  if (planPayment) {
    const plan = await db
      .table('financialPlans')
      .get(planPayment.planId);
    if (plan?.isArchived) {
      throw new ArchivedEntityError(
        'Cannot edit an event linked to an archived plan.',
      );
    }
  }
}