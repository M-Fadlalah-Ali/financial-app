import Dexie from 'dexie';
import {
  schemaV1,
  schemaV6,
  schemaV7,
  schemaV8,
  schemaV9,
} from './schema';

export class AppDatabase extends Dexie {
  constructor() {
    super('AppDatabase', { chromeTransactionDurability: 'strict' });
    this.version(1).stores(schemaV1);

    // Data version 5 — matches 03 §6.17.
    // No structural change (schema string identical), and no rows to
    // migrate. Bump only, to keep IndexedDB and the documentation aligned.
    this.version(5).stores(schemaV1);

    // Data version 6 — 2.11.0 §1: جدول budgets (ع5.3) إضافةً صرفة.
    // الجداول القائمة بمخططها نفسه، ولا صفوف تُهاجر.
    this.version(6).stores(schemaV6);

    // Data version 7 — 2.15.0 §3.2: جدول planTemplates (ع2) إضافةً صرفة.
    // الجداول القائمة بمخططها نفسه، ولا صفوف تُهاجر — بياناتك قائمة.
    this.version(7).stores(schemaV7);

    // Data version 8 — 2.17.0 §5.1: جدول recurringTransactions (ع1)
    // إضافةً صرفة. الجداول القائمة بمخططها نفسه، ولا صفوف تُهاجر.
    this.version(8).stores(schemaV8);
    // 2.20.0 §8.1 — الوسوم.
    this.version(9).stores(schemaV9);
  }
}

export const db = new AppDatabase();