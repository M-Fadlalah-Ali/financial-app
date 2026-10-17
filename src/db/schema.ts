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