03_technical_spec_2.11.0.md — عقد البيانات والخدمات للإصدار 2.11.0

هذا العقد يجمّد قرارات البيانات والخدمات قبل الكود. المرجع الجاري
مجموعة 2.7.5 (03 §3.1–§6.17)؛ ما يلي يُلحق فوقه ولا يلغيه إلا ما نصّ
عليه صراحةً.

---

## §1 المخطط — إصدار البيانات 6 (verno 5 → 6)

جدول جديد واحد:

```
budgets: '++id, categoryId, month, currencyId, &[categoryId+month]'
```

- الواجهة النوعية `Budget`:

| الحقل | النوع | العقد |
|---|---|---|
| id | number | مفتاح تلقائي |
| categoryId | number | تصنيف نوعه EXPENSE أو BOTH وقت الإنشاء |
| month | string | 'YYYY-MM' بصرامة: /^\d{4}-(0[1-9]|1[0-2])$/ |
| currencyId | number | عملة نشطة وقت الإنشاء — لا تحويل لاحق بين العملات |
| amount | number | صحيح موحّد الدقة عبر toStoredAmount (scale = STORAGE_DECIMAL_PLACES = 4) مثل كل مبالغ النظام |
| createdAt / updatedAt | number | Date.now() عند الإنشاء/التحديث |

- قيد التفرد `&[categoryId+month]`: سقف واحد لكل (تصنيف، شهر). تغيير
  العملة أو التصنيف بعد الإنشاء غير متاح — يُحذف ويُنشأ (02 §3).
- لا جداول قائمة تُعدّل مخططها؛ لا هجرة صفوف — الإصدار 6 إضافي صرف.

## §2 حماية المفاتيح المرجعية

- حذف تصنيف له ميزانية **يُرفض** حتى لو لم تستعمله حركات: حرس جديد في
  deleteCategory يفحص budgets بعدها على categoryId، وبنفس ArchivedEntityError
  برسالة تشمل الحالتين (events/budgets). الأرشفة تبقى المسار المعتاد.
- أرشفة التصنيف لا تمس ميزانياته: صفوفها تبقى وتظهر بعلامة «· مؤرشف»،
  والإضافة الجديدة على تصنيف مؤرشف مرفوضة.
- الميزانية لا تشير إلى محفظة أصلاً — لا حرس محافظ جديد مطلوب.

## §3 عقد budgetService

```
setBudget({categoryId, month, amount, currencyId}) → Promise<number>
updateBudgetAmount(id, amount) → Promise<void>
deleteBudget(id) → Promise<void>
listBudgetsForMonth(month) → Promise<Budget[]>
getBudgetStatus(month) → Promise<BudgetStatusRow[]>
getMonthSummary(month) → Promise<MonthSummaryRow[]>
```

- التحقق المرفوض بـValidationError:
  - شهر غير مطابق للصيغة؛ مبلغ ≤ 0 أو غير صحيح بعد التحويل؛
  - تصنيف غير موجود، أو من نوع INCOME، أو مؤرشف (عند الإنشاء)؛
  - عملة غير موجودة أو مؤرشفة.
- setBudget = upsert على (categoryId، month): إن وُجد صف تُحدَّث قيمتا
  amount وcurrencyId وتوقيت updatedAt، وإلا أُنشئ صف — داخل معاملة
  runInTransaction.
- BudgetStatusRow: {budget, category, currency, spent, remaining,
  percent, hasOtherCurrencySpending}. العقد الحسابي للإنفاق **المجمّد**:
  - المجموعة: حركات financialEvents التي categoryId = تصنيف الميزانية،
    وdate غير ناقصة وdate.startsWith(month)، وعملة محفظة المصدر =
    currencyId.
  - الأثر: EXPENSE وTRANSFER_FEE تُضاف، RETURN_EXPENSE تُطرح — مطابقة
    لدلالة netExpense في تقرير الإيراد والمصروف (01 §10.1) بلا أي
    ابتعاد؛ ما عداها من الأنواع لا يدخل.
  - remaining = amount − spent (سالب = تجاوز)، percent = spent/amount×100
    (amount = 0 مستحيل بالتحقق).
  - hasOtherCurrencySpending = true إن وُجدت حركات مطابقة للتصنيف
    والشهر بعملة مصدر أخرى — تُستبعد من spent ولا تُخمَّن.
- MonthSummaryRow: {currencyId, totalBudget, totalSpent} لكل عملة
  فيها ميزانيات الشهر، بترتيب العملة الأساسية ثم sortOrder.

## §4 عقد searchService — البحث بالكلمة (ع4.1)

### §4.1 التطبيع (normalizeArabicText)

تُطبَّق على نص البحث وعلى النصوص المبحوثة معاً:

1. تحويل الحروف إلى lower-case (اللاتيني).
2. إزالة التشكيل والتنوين U+064B–U+065F وU+0670، وإزالة التطويل U+0640.
3. توحيد الألف: أ إ آ ٱ → ا.
4. توحيد التاء المربوطة: ة → ه.
5. توحيد الألف المقصورة: ى → ي.
6. توحيد الهمزات المتوسطة: ؤ → و، ئ → ي.
7. طي المسافات المتكررة إلى مسافة واحدة وقص الطرفين.

المطابقة substring بعد التطبيع على الجهتين. الاستعلام متعدد الكلمات =
AND: كل كلمة تُطابق واحداً على الأقل من حقول الكيان (OR بين الحقول).

### §4.2 النطاق المبحوث (مجمّد)

| القسم | الكيانات | الحقول المبحوثة |
|---|---|---|
| الحركات | financialEvents | notes فقط |
| المحافظ | wallets | name، notes |
| الأشخاص | people | name |
| التصنيفات | categories | name |
| الخطط | financialPlans | name، notes، وnotes دفعاتها planPayments (تُدمج تحت أبيها) |
| الديون | debts | notes، وnotes سداداتها debtPayments (تُدمج تحت أبيها)، واسم الشخص يظهر عرضاً لا بحثاً مستقلاً |

- الأرقام مستبعدة صراحةً: المبالغ والتواريخ حقول عددية لا تدخل البحث
  (توجيه قائمة الانتظار «يُرجَّح استبعاده»).
- المؤرشف مشمول بعلامة — ما كتبه المستخدم يبقى قابلاً للإيجاد.
- الكيان يظهر مرة واحدة في قسمه بحد أقصى (dedupe بالمعرف).

### §4.3 شكل النتيجة والترتيب

```
searchAll(query) → {
  events: EventHit[];    wallets: WalletHit[];   people: PersonHit[];
  categories: CategoryHit[]; plans: PlanHit[];   debts: DebtHit[];
  totals: { events, wallets, people, categories, plans, debts }
}
```

- الاستعلام الفارغ أو الأبيض: كل الأقسام فارغة وtotals أصفار — لا
  «كل الصفوف» مكشوفة.
- الترتيب: الحركات (date نازلة ثم createdAt نازل ثم id نازل — عرف
  التقارير)؛ والبقية createdAt نازل ثم id نازل.
- السقف: SECTION_LIMIT = 50 صف معروضاً لكل قسم، وtotals تُبقي العدد
  الكلي لتظهر «+n إضافية» (02 §4.2). كل النتائج enriched بسياق العرض
  (اسم المحفظة والعملة والتصنيف واسم الشخص…) من الاستعلام نفسه.

## §5 النسخة الاحتياطية — التوافق الخلفي إلزامي

- BackupData يضيف `budgets: Budget[]` ويُصدَّر دائماً (حتى لو فارغاً).
- **ملفات ≤ 2.10.0 لا تحمل budgets**: validateBackup يقبل غيابه ويطبّعه
  إلى [] (أمان خلفي بعقد ع12 نفسه — الحقول الناقصة تُستكمل ولا يُرفض
  الملف)، ولا يزال يرفض الحقل الموجود غير المصفوفة. BACKUP_SCHEMA_VERSION
  يبقى 1 — القرار: حقل إضافي اختياري يحمي التوافق؛ رفع رقم المخطط يرفض
  كل الملفات القديمة رفضاً غير ضروري.
- importBackup يمسح budgets ضمن نفس المعاملة ويعيد إدخالها، والترتيب:
  مسحها قبل categories وإدخالها بعدها (الأبناء قبل الآباء عكساً).
- getBackupCounts وupgradeLegacyBackup يشملان budgets (التطبيع: غياب
  الحقل → []، والمصفوفة تمر كما هي بلا أعلام ثنائية).
- بصمة integrity تُحسب على التمثيل الكانوني الجديد تلقائياً — لا مساس
  بخوارزميةها.

## §6 الترقيم والتوثيق المتجدد

- package.json: 2.10.0 → **2.11.0**؛ versionCode مشتق آلياً = **21100**
  وفق أ3 (build.gradle يقرأ package.json — لا تعديل يدوي).
- BACKUP_APP_VERSION يتبع package.json عبر حاقن vite — لا مساس.
- لقطتان جديدتان عبر scripts/take-screenshots.mjs: budget.png (شاشة
  الميزانية بشهر مُبذَّر فيه ميزانيات وحالة تجاوز)، search.png (شاشة
  البحث باستعلام مبذور ونتائج ظاهرة) — جدول README يصير 18 لقطة.

## §7 قواعد الاختبار الجديدة

- tests/services/budgetService.test.ts: الإنشاء والتحقق (شهر خاطئ، مبلغ
  غير موجب، تصنيف INCOME، تصنيف مؤرشف، عملة مؤرشفة)، التفرد (upsert لا
  صف مزدوج)، حساب الإنفاق (EXPENSE، TRANSFER_FEE، RETURN_EXPENSE طرح،
  استبعاد عملة أخرى، حدود الشهر: آخر يوم بالشهر داخل وأول يوم بالشهر
  التالي خارج، حركة بلا تاريخ مستبعدة، حركة تصنيف آخر مستبعدة)،
  getMonthSummary، ورفض حذف تصنيف له ميزانية.
- tests/services/searchService.test.ts: التطبيع (أ إ آ → ا، ة → ه، ى →
  ي، ؤ → و، التشكيل، التطويل، اللاتيني upper/lower)، AND متعدد الكلمات،
  الاستعلام الفارغ، حصريّة الأقسام، الإثراء (اسم المحفظة/التصنيف/الشخص)،
  دمج ملاحظات الدفعات تحت أبيها بلا تكرار، الترتيب الأحدث أولاً، السقف
  50 وtotals، وإدخال المؤرشف بعلامة، واستبعاد الأرقام.
- tests/db/database.test.ts: verno = 6 و11 جدولاً وتسمية budgets.
- tests/services/backupService.test.ts: مدوّرة budgets كاملة (تصدير ←
  استيراد)، وملف قديم بلا budgets يُستورد وينتج صفر ميزانية، وحقل
  budgets غير مصفوفة يُرفض.
- i18n: مفتاحان ar وen لكل نص جديد (اختبار الكتالوج القائم حارس).

## §8 ما لا تغيّره هذه الموجة

لا مساس بخدمات الديون والخطط والمحافظ والعملات والتقارير القائمة ولا
ببوابات الجودة ولا بسياسة CSP — الخدمتان الجديدتان والواجهتان
الجديدتان فقط، إضافة الحرس الواحد في deleteCategory وامتداد النسخة
الاحتياطية المذكور في §5.
