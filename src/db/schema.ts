export const schemaV1 = {
  currencies: '++id, &code, isArchived, isPrimary, &primaryMarker, sortOrder',
  wallets: '++id, currencyId, isArchived, sortOrder',
  categories: '++id, type, isArchived, [type+sortOrder]',
  people: '++id, name, isArchived',
  settings: '&key',
  financialEvents:
    '++id, type, sourceWalletId, destinationWalletId, date, categoryId, debtId, eventGroupId, &initialBalanceMarker, [sourceWalletId+date], createdAt',
  debts: '++id, personId, type, status, isArchived, &creationEventId, currencyId',
  debtPayments: '++id, debtId, &financialEventId',
  financialPlans:
    '++id, type, status, isArchived, scheduleMethod, currencyId, personId',
  planPayments:
    '++id, planId, &financialEventId, expectedDate, isDeferred',
};

// 2.11.0 §1 — إضافة صرفة: جدول الميزانية الشهرية (ع5.3).
// لا جداول قائمة تُعدّل مخططها ولا هجرة صفوف — الإصدار 6 إضافي صرف.
export const schemaV6 = {
  ...schemaV1,
  budgets: '++id, categoryId, month, currencyId, &[categoryId+month]',
};

// 2.15.0 §3.2 — إضافة صرفة: جدول القوالب الخاصة للخطط (ع2).
// لا جداول قائمة تُعدّل مخططها ولا هجرة صفوف — الإصدار 7 إضافي صرف.
export const schemaV7 = {
  ...schemaV6,
  planTemplates: '++id, name',
};

// 2.17.0 §5.1 — إضافة صرفة: جدول القواعد المتكررة (ع1).
// لا جداول قائمة تُعدّل مخططها ولا هجرة صفوف — الإصدار 8 إضافي صرف.
export const schemaV8 = {
  ...schemaV7,
  recurringTransactions: '++id, isActive',
};

// 2.20.0 §8.1 — الوسوم: جدول إضافي صرف بلا جداول قائمة تُعدّل مخططها.
export const schemaV9 = {
  ...schemaV8,
  tags: '++id',
};
