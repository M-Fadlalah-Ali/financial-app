# المواصفة التقنية 2.17.0 — «الحركات المتكررة»

القاعدة الحاكمة: أعداد صحيحة موحدة الدقة، معاملات ذرية، ولا مصدر رقم ثانٍ — حساب «التالي» من مولّد التواريخ القائم نفسه، وإنشاء الحركة من مسار إنشاء الحركة القائم نفسه.

## §5.1 التخزين والخدمة (ع1)

- `db/types.ts`: `RecurringTransaction { id, name, type: 'INCOME' | 'EXPENSE', amount, currencyId, walletSourceId, categoryId, frequency, position, startDate, weekStart?, nextDate, lastCreatedDate?, isActive, notes?, createdAt, updatedAt }` — بإحالة مواصفة 2.17.0.
- `db/schema.ts`: `schemaV8` إضافي صرف بجدول `recurringTransactions: '++id, isActive'` فوق v7 — لا جداول قائمة تُعدّل مخططها ولا هجرة صفوف.
- جديدة: `src/services/recurringService.ts`:
  - `createRecurringTransaction(input)`: التحقق المجمد (الاسم ≤ 40 غير فارغ، المبلغ موجب، المحفظة موجودة غير مؤرشفة، التصنيف مطابق للنوع، التردد والموضع صالحان، weekStart للأسبوعي حصراً [0,6]، startDate صالح بصيغة ISO) داخل معاملة ذرية، و`nextDate` الابتدائية = أول استحقاق on/after startDate من المولد القائم.
  - `updateRecurringTransaction(id, input)`: تعديل الحقول والجدولة المستقبلية — يعيد حساب nextDate من تاريخ البدء الجديد إذا تغير الإيقاع، ولا مساس بالمنشأ سابقاً.
  - `setRecurringActive(id, active)` — التعطيل يوقف التمويل حصراً.
  - `deleteRecurringTransaction(id)` — لا يمس الحركات المُنشأة سابقاً.
  - `listRecurringTransactions()` — مرتبة بالإنشاء تصاعدياً.
- حساب «التالي» (`nextOccurrenceAfter`) يُنفَّذ بـ`generateScheduleDates({frequency, position, count: 1, startDate: probe, weekStart})[0]` حيث probe = آخر استحقاق + يوم — النمط الحرفي لـ`computeRegenerationStart` (01 §9.9) — لا دالة تواريخ ثانية.

## §5.2 التمويل الآلي عند الإقلاع (ع2)

- `materializeDueRecurring(todayISO)` في الخدمة نفسها: داخل معاملة واحدة — لكل قاعدة نشطة: بينما `nextDate <= today`:
  1. `createStandardEvent({type, walletId: walletSourceId, amountStored: amount, date: nextDate, categoryId, notes})` — مسار إنشاء الحركة القائم بكل قيوده (رصيد المحفظة، عدم المستقبل، التصنيف) — فلا مسار إنشاء ثانٍ.
  2. `lastCreatedDate = nextDate` و`nextDate = nextOccurrenceAfter(nextDate)`.
- القواعد الموقوفة والمستقبلية لا تُلمس؛ وبلا قواعد لا شيء يحدث (توافق خلفي كامل).
- الاستدعاء في `App.tsx` بعد تحقق الإعداد والقفل (`onboardingDone && !lockRequired`) مرة لكل جلسة، باليوم من `todayISO`، وفشله يُبتلع بإتقان: المعاملة الذرية تضمن عدم التمويل الناقص والمحاولة تعاد في الفتح التالي — لا يُسقط الإقلاع.

## §5.3 الواجهة (ع3)

- App: نوع شاشة جديد `{kind: 'recurring'}` بمدخل من صف أعلى شاشة الأحداث، وEventLogScreen يقبل `onOpenRecurring` اختيارياً (لا مساس بسلوكه القائم).
- جديدة: `src/app/screens/RecurringScreen.tsx` (القائمة + فتح الحوار) وجديدة: `src/app/components/RecurringDialog.tsx` (إنشاء/تعديل بنمط حوار الحركة: FloatingInput + AmountField + form-select + منتقي تصنيف مصفى بالنوع، وحذف مؤكد وتعطيل من الحوار).
- الحوار يقرأ المحافظ غير المؤرشفة والتصنيفات من القاعدة كما تفعل الشاشات القائمة، والمبلغ بعشرية المحفظة المختارة.

## §5.4 النسخ الاحتياطي واللقطات والتوثيق (ع4)

- `recurringTransactions` بنمط الإضافة حرفياً (2.11.0 §5 و2.15.0 §3.5): في `BackupData` والتصدير دائماً؛ غياب المفتاح في ملفات ≤ 2.16.0 يُطبَّع إلى [] ويُقبل، ووجوده بغير مصفوفة يُرفض؛ `upgradeLegacyBackup` و`importBackup` (المسح ثم الإدخال) و`getBackupCounts` اكتملت — `BACKUP_SCHEMA_VERSION` يبقى 1.
- الاختبارات الذهبية (تُكتب أولاً على شجرة ce3b6f3 فتتحمر):
  - tests/services/recurringService.test.ts — 9 حالات: إنشاء سعيد وnextDate الابتدائية، رفض الاسم الفارغ/المبلغ غير الموجب/التصنيف المخالف/weekStart بغير أسبوعي، تعديل يحدّث التالي، تعطيل يوقف التمويل، حذف لا يمس المنشأ، التمويل الآلي: المستحققة تنشأ وتتقدم والفائت المتعدد كله والموقوفة والمستقبلية لا تُلمس، تقريب مستدير للنسخة الاحتياطية، الملف القديم بلا المفتاح يُقبل.
  - المولد يُعاد استخدامه فلا اختبار تواريخ مكرر — يكفي اختبار التكامل مع حالات الشهر القصير عبر القائم.
- سكربت اللقطات بذر قاعدة «راتب شهري» نشطة (إيراد، محفظة رئيسية، تصنيف راتب، شهري/أول المدة، بدء الشهر الحالي، التالي ظاهر) ولقطة جديدة recurring.png، والمجموعة 23 لقطة من البذر نفسه بأمر واحد.
- التوثيق: 04_changelog + release_notes + README (سطر الميزات + أرقام الاختبارات + الذيل) + الدليل (قسم جديد: الحركات المتكررة — الآلية عند الإقلاع والفصح عن التحويلات) + بلافتة إغلاق البند 6 فوق النص المجمد.
- الترقيم 2.16.0 → 2.17.0 (versionCode 21700 وفق أ3).
