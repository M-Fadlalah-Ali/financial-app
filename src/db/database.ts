import Dexie from 'dexie';
import { schemaV1, schemaV6 } from './schema';

export class AppDatabase extends Dexie {
  constructor() {
    super('AppDatabase');
    this.version(1).stores(schemaV1);

    // Data version 5 — matches 03 §6.17.
    // No structural change (schema string identical), and no rows to
    // migrate. Bump only, to keep IndexedDB and the documentation aligned.
    this.version(5).stores(schemaV1);

    // Data version 6 — 2.11.0 §1: جدول budgets (ع5.3) إضافةً صرفة.
    // الجداول القائمة بمخططها نفسه، ولا صفوف تُهاجر.
    this.version(6).stores(schemaV6);
  }
}

export const db = new AppDatabase();