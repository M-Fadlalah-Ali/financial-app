06_implementation_2.7.4.md — ملاحظات التنفيذ

الإصدار: 2.7.4
التاريخ: 12 أكتوبر 2026
الحالة: وثيقة عمل. لا تُعدُّ مصدر حقيقة. تصف بيئة PWA الحالية.

---

1. الغاية والحوكمة

هذه الوثيقة دفتر تنفيذ، لا مواصفة. وظيفتها تسجيل ما يظهر أثناء التنفيذ من فجوات أو تعارضات أو قيود فعلية، قبل حسمها.

قاعدة الحوكمة:

· ما يُسجَّل هنا لا يصبح قاعدة.
· أي نقل منه إلى 01 أو 02 أو 03 يمر باعتماد صاحب المشروع.
· التعديل البنيوي يُوثَّق في 04.
· لا يجوز الاعتماد على هذه الوثيقة لفهم سلوك التطبيق.

ملاحظة على الإصدارات السابقة: الوثيقة 06 بالإصدار 2.5.1 كانت تصف بيئة Kotlin، وتُحفَظ كما هي. عند العودة إلى Kotlin، تُستأنف تلك الوثيقة، وتُحفَظ هذه (نسخة PWA) إلى جانبها. لا تُفقد أي منهما.

---

2. بيئة التنفيذ

· المنصة: تطبيق ويب تقدّمي (Progressive Web App).
· الإطار: React 19 + TypeScript 5.
· أداة البناء: Vite 8.
· قاعدة البيانات: IndexedDB (خام في مسار Manus، عبر Dexie في مسار Gemini).
· إدارة الحالة: `useSyncExternalStore` (في مسار Manus)، أو `useLiveQuery` من `dexie-react-hooks` (في مسار Gemini).
· الاختبارات: Vitest + @testing-library/react + fake-indexeddb + jsdom.
· النشر (مسار Manus): Cloudflare Workers.
· الرابط: `money-manager.fadallah.workers.dev`.
· النشر (مسار Gemini): AI Studio (تجريبي).
· بلا خادم خلفي — كل العمليات محلية على الجهاز.

---

3. بنية المشروع

هناك مساران متوازيان للتطبيق، يشتركان في الوثائق، ويختلفان في التنفيذ:

**المسار A — منصة AI Studio (React + TypeScript + Dexie):**

    app/
    ├── src/
    │   ├── db/
    │   │   ├── schema.ts          (Dexie schema + الفهارس)
    │   │   └── connection.ts      (runInTransaction + Reactive)
    │   ├── types/
    │   │   ├── database.ts
    │   │   ├── domain.ts
    │   │   └── messages.ts
    │   ├── hooks/
    │   │   ├── useReactiveQuery.ts
    │   │   └── useWallets.ts
    │   ├── services/
    │   │   ├── mathService.ts
    │   │   ├── balanceService.ts
    │   │   ├── settingsService.ts
    │   │   ├── scheduleService.ts
    │   │   ├── planService.ts
    │   │   ├── transferMath.ts
    │   │   ├── transferService.ts
    │   │   ├── backupService.ts       (جديد في 2.7.4)
    │   │   └── initService.ts
    │   ├── features/
    │   │   ├── onboarding/
    │   │   ├── home/
    │   │   ├── plans/
    │   │   │   ├── PlanDialog.tsx
    │   │   │   ├── PlanDetailsScreen.tsx
    │   │   │   ├── PlanPaymentDialog.tsx
    │   │   │   ├── PlanPaymentActionsDialog.tsx
    │   │   │   └── PlanSettlementDialog.tsx
    │   │   ├── debts/
    │   │   │   └── PaymentDialog.tsx
    │   │   └── settings/
    │   │       ├── CurrenciesScreen.tsx
    │   │       ├── CurrencyModal.tsx
    │   │       ├── CurrencyPickerFullScreen.tsx
    │   │       ├── WalletsScreen.tsx
    │   │       ├── AddWalletModal.tsx
    │   │       ├── EditWalletModal.tsx
    │   │       ├── WalletAdjustmentModal.tsx
    │   │       ├── CategoriesScreen.tsx
    │   │       ├── CategoryModal.tsx
    │   │       ├── PeopleScreen.tsx
    │   │       ├── PersonModal.tsx
    │   │       └── BackupSection.tsx     (جديد في 2.7.4)
    │   ├── components/
    │   │   ├── layout/
    │   │   │   ├── AppShell.tsx
    │   │   │   ├── BottomNav.tsx
    │   │   │   └── ScreenHeader.tsx
    │   │   ├── ui/
    │   │   │   ├── Button.tsx
    │   │   │   ├── FloatingInput.tsx
    │   │   │   ├── Select.tsx
    │   │   │   ├── Modal.tsx
    │   │   │   ├── ConfirmDialog.tsx  (معتمد في 2.7.4)
    │   │   │   ├── AlertDialog.tsx    (جديد في 2.7.4)
    │   │   │   ├── Tabs.tsx
    │   │   │   ├── Card.tsx
    │   │   │   ├── FormField.tsx
    │   │   │   ├── Icon.tsx
    │   │   │   ├── EmptyState.tsx
    │   │   │   ├── SortableList.tsx
    │   │   │   ├── SortableItem.tsx
    │   │   │   ├── InlineWarning.tsx
    │   │   │   ├── StatusFilterRow.tsx
    │   │   │   ├── FloatingAddButton.tsx  (جديد في 2.7.4)
    │   │   │   └── ThemeApplier.tsx
    │   │   ├── categories/
    │   │   │   └── IconPicker.tsx
    │   │   └── wallets/
    │   │       ├── WalletCard.tsx
    │   │       └── CurrencyTotalRow.tsx
    │   ├── constants/
    │   │   ├── messages.ts
    │   │   └── iso4217.ts
    │   ├── utils/
    │   │   ├── formatters.ts
    │   │   ├── format.ts
    │   │   ├── amountInput.ts
    │   │   └── dateRange.ts          (جديد في 2.7.4)
    │   ├── styles/
    │   │   ├── global.css
    │   │   ├── sortable.css
    │   │   ├── plans.css
    │   │   ├── payment.css
    │   │   ├── filters.css
    │   │   ├── modal.css
    │   │   ├── settings.css
    │   │   ├── transaction.css
    │   │   ├── debts.css
    │   │   ├── main.css
    │   │   └── backup.css            (جديد في 2.7.4)
    │   ├── App.tsx
    │   └── main.tsx
    ├── package.json
    ├── vite.config.ts
    ├── tsconfig.json
    └── index.html

**المسار B — منصة Cloudflare (React + TypeScript + IndexedDB خام):**

    src/
    ├── app/
    │   ├── App.tsx
    │   ├── AppRoutes.tsx
    │   ├── AppBootstrap.ts
    │   └── app.css
    ├── data/
    │   ├── db/
    │   │   ├── schema.ts
    │   │   ├── database.ts
    │   │   ├── migrations.ts
    │   │   ├── seedCurrencies.ts
    │   │   └── seedCategories.ts
    │   └── repositories/
    │       ├── currencyRepository.ts
    │       ├── walletRepository.ts
    │       ├── categoryRepository.ts
    │       ├── financialEventRepository.ts
    │       ├── settingsRepository.ts
    │       └── personRepository.ts
    ├── domain/
    │   ├── engine/
    │   │   ├── effect.ts
    │   │   └── rounding.ts
    │   ├── enums/
    │   │   ├── EventType.ts
    │   │   ├── CategoryType.ts
    │   │   ├── EntityStatus.ts
    │   │   ├── ThemeMode.ts
    │   │   └── DateFilterValues.ts
    │   ├── models/
    │   │   ├── Currency.ts
    │   │   ├── Wallet.ts
    │   │   ├── Category.ts
    │   │   ├── FinancialEvent.ts
    │   │   ├── Person.ts
    │   │   └── Settings.ts
    │   └── services/
    │       ├── financialEventService.ts
    │       ├── historicalRecalculation.ts
    │       ├── negativeBalance.ts
    │       ├── walletService.ts
    │       ├── currencyManagementService.ts
    │       ├── categoryManagementService.ts
    │       ├── onboardingService.ts
    │       └── personService.ts
    ├── features/
    │   ├── onboarding/
    │   ├── home/
    │   ├── events/
    │   ├── movements/
    │   ├── reports/
    │   └── settings/
    ├── state/
    │   ├── appState.ts
    │   └── navigation.ts
    ├── lib/
    │   ├── amount.ts
    │   └── dateFilters.ts
    ├── main.tsx
    └── vite-env.d.ts
    ├── tests/
    ├── package.json
    ├── vite.config.ts
    ├── vitest.config.ts
    └── tsconfig.json

القاعدة المشتركة: `domain` لا يعتمد على `data` ولا على `ui`. الطبقة الداخلية نقية.

### قاعدة المحرك المالي

لكل حركة مالية، دالة واحدة `effect(event, walletId)` تُحسَب منها كل الأرصدة.
لا تقرير ولا شاشة تعيد حساب الأثر بنفسها. الاختلاف في الأرصدة بين شاشتين
هو خطأ برمجي، لا اختيار تصميمي.

`effect(event, walletId)` هي المصدر الوحيد للرصيد. `getWalletBalance()`،
`getWalletTransactions()`، `getReport()` تناديها، ولا تستنسخ منطقها.

المرجع: 03 §6.13.

### نمذجة الأنواع

في TypeScript: تُنمذَج أنواع الحركات كـDiscriminated Union أو `enum` + `switch`
حصري، لا كنص حر:

    export enum EventType {
      INCOME = 'INCOME',
      EXPENSE = 'EXPENSE',
      RETURN_EXPENSE = 'RETURN_EXPENSE',
      RETURN_INCOME = 'RETURN_INCOME',
      TRANSFER = 'TRANSFER',
      INITIAL_BALANCE = 'INITIAL_BALANCE',
      // ... بقية الأنواع
    }

السبب: يفرض الصحة وقت الترجمة، ويُسهّل المعالجة الحصرية، ويمنع القيم الشاذّة.

القيم النصية تبقى في IndexedDB كما هي (03 §3.5).

### دقة المبالغ

· كل المبالغ تُخزَّن كأعداد صحيحة (Number)، بوحدة 10^4.
· لا تُستخدم `Number` العشرية في أي حساب.
· دالة `toStoredAmount` من `mathService.ts` تحوّل المدخل إلى وحدة 10^4 مع التقريب نحو +∞ عند النصف (Half Up Toward +∞).
· **يُمنع استخدام `Math.round` مباشرةً لتحويل المبالغ.** يُستخدَم `toStoredAmount` دائماً.
· في IndexedDB، الأعداد الصحيحة تُخزَّن كـNumber حتى 2^53. سقف آمن: `MAX_SAFE_STORED_AMOUNT = 900,719,925,474`.

### التحديث الفوري (Reactive)

**في مسار Gemini:**
· `useLiveQuery` من `dexie-react-hooks`.
· عند أي تغيير في نطاق معيَّن، يُعاد الاستعلام تلقائياً.

**في مسار Manus:**
· `useSyncExternalStore` مع `publishAppChange`.
· عدّاد عام (`revision`) يزداد عند كل تعديل محلي، وكل شاشة تعيد الجلب عند تغيّره.

### نمط التسمية العائمة

في 2.7.1، اعتُمد نمط التسمية العائمة (Floating Label) في 02 §3.1. عند التنفيذ:

· يُستخدَم مكوّن `<FloatingInput>` موحَّد، يطبّق النمط تلقائياً.
· لا تُكرَّر التسمية فوق الحقل؛ النص الإرشادي داخل الحقل يطفو إلى عنوان صغير عند التركيز أو إدخال قيمة.
· للحقول التي لها قيمة افتراضية (كاسم المحفظة الأولى «الصندوق»)، تُعرَض القيمة كمدخَل حقيقي، ويطفو النص إلى أعلى بمجرد عرضه.
· حقول المجموع للقراءة لا تخضع للنمط؛ تبقى أسطراً ثابتة.
· **في الحقول الرقمية:** عند `onFocus`، يُحدَّد المحتوى كاملاً تلقائياً.

### صيغة التاريخ الموحَّدة

في 2.7.3، اعتُمد الشكل `اسم اليوم: DD-MM-YYYY` بدون أقواس.

· يُنشأ مكوّن `<DateDisplay>` موحَّد يستقبل `date` (بصيغة `YYYY-MM-DD`)، ويعرض:
  · اسم اليوم بالعربية (السبت… الجمعة)، مشتقّ من التاريخ عبر `date-fns` أو `Intl.DateTimeFormat('ar-EG', {weekday: 'long'})`.
  · التاريخ بصيغة `DD-MM-YYYY` للعرض.
· **التخزين يبقى `YYYY-MM-DD`.** لا يمسّ هذا حقل `date` في قاعدة البيانات.
· يُستخدَم هذا المكوّن في كل مكان يظهر فيه تاريخ.
· **تنفيذ حقل التاريخ:** في Firefox/Safari، `input[type=date]` الشفاف لا يعمل بشكل موثوق. الحل المُعتمَد: `<input>` مرئي + `<span>` مع `pointer-events: none` لعرض النص المنسَّق.

### المكوّنات الموحَّدة (UI Kit)

معتمد في 2.7.4:

| المكوّن | الغرض |
|---|---|
| `<Modal>` | النافذة المنبثقة الموحَّدة. |
| `<ConfirmDialog>` | حوار التأكيد (بدل `window.confirm`). |
| `<AlertDialog>` | نافذة التنبيه الموحَّدة (بدل `window.alert`). |
| `<FloatingInput>` | حقل الإدخال بالتسمية العائمة. |
| `<ScreenHeader>` | شريط علوي موحَّد. |
| `<Tabs>` | تبويبات موحَّدة. |
| `<SortableList>` و`<SortableItem>` | للسحب والإفلات. |
| `<InlineWarning>` | التنبيهات بخلفية معكوسة. |
| `<StatusFilterRow>` | صفّ التصفية الثلاثي. |
| `<FloatingAddButton>` | زر «إضافة» العائم أسفل يسار الشاشة. |
| `<ThemeApplier>` | تطبيق الوضع النهاري/الليلي. |

**استبدال `window.confirm` و`window.alert` (جديد في 2.7.4):**

· `<ConfirmDialog>` يُستخدم لكل تأكيدات الحذف والأرشفة والإجراءات غير القابلة للتراجع. زراه: «تأكيد» و«إلغاء».
· `<AlertDialog>` يُستخدم للتنبيهات التي لا تتطلب قراراً. زره الوحيد: «حسنًا».
· كلاهما بمظهر التطبيق.

**السبب:** `window.confirm` كان موثَّقاً في 05_backlog كبند مؤجَّل (رقم 8.2). عند تنفيذه، ظهر أن `window.alert` يعاني المشكلة نفسها. استُبدلا معاً.

### التنبيهات (`.inline-warning`)

خلفية معكوسة (خلفية = لون النص، نص = لون الخلفية) + أيقونة تحذير.

**النطاق:**
· `modal-error-bar` داخل النوافذ.
· `InlineWarning` تحت الرؤوس في `PlanDialog`.
· التنبيهات أسفل حقول المبلغ.

**السبب:** الرمادي لا يكفي للتحذير، والأصفر خارج المبدأ أحادي اللون.

### السحب والإفلات

**مدّة اللمس الطويل:**
· 150ms للّمس.
· 3px للماوس.

**المقبض:** أيقونة `drag_indicator` (ستّ نقاط)، **16px + حشو 14px = 44×44** (صُغِّر في 2.7.4). السحب يبدأ من المقبض فقط.

**الحساسات (dnd-kit):** `MouseSensor` + `TouchSensor` منفصلان، لا `PointerSensor` وحده.

**السبب:** `PointerSensor` وحده لا يعمل بشكل موثوق على اللمس.

### `modal-error-bar`

رسالة الخطأ في النوافذ فوق أزرار الحفظ مباشرة.

**السبب:** قرب الرسالة من الأزرار يربطها بالفعل الذي يحاول المستخدم تنفيذه.

**مسح تلقائي:** عند أي تغيير في أي حقل، تُمسَح الرسالة.

### `amountInput.ts`

معالج موحَّد للمبالغ في حقول الإدخال:

· `formatAmountInput(value)` — يُضيف فاصلة الألوف للعرض.
· `parseAmountInput(str)` — يُزيل الفواصل ويُعيد رقماً.

### `dateRange.ts` (جديد في 2.7.4)

في `src/app/utils/dateRange.ts`.

**الوظيفة:** المصدر الوحيد لتصفية التاريخ في كل التطبيق.

**الواجهات:**

· `quickRangeFullLabel(range)` — التسمية الكاملة: «الكل»، «هذا اليوم»، «هذا الأسبوع»، «هذا الشهر»، «هذا العام»، «مخصص».
· `quickRangeShortLabel(range)` — التسمية المختصرة للزر: «الكل»، «اليوم»، «الأسبوع»، «الشهر»، «السنة»، «مخصص».
· `resolveQuickRange(range)` — يُعيد `{ from, to }`.
· `WEEK_START_DAY = 6` — السبت.

**قاعدة:** لا تُعرِّف أي شاشة تصفية تاريخ بنفسها.

### `backupService.ts` (جديد في 2.7.4)

في `services/backupService.ts`.

**الواجهات:**

· `exportBackup()` — يُجمِّع كل الجداول، ويُنتج ملف JSON باسم `financial-backup-YYYY-MM-DD.json`.
· `importBackup(file)` — يقرأ ملف JSON، يتحقق من صحته، ثم يستبدل كل البيانات في معاملة ذرية واحدة.

**حقوق الملف:** `schemaVersion`، `appVersion`، `exportedAt`، ثم كل جدول بمفاتيحه.

**الاستيراد ذرّي:** لكل جدول: `clear()` ثم `bulkAdd` من ملف النسخة. لا استبدال جزئي.

**دين تقني:** `BACKUP_APP_VERSION` في الملف لا يزال `'2.7.1'`؛ يُحدَّث إلى `'2.7.4'` عند الإصدار.

### شريط الرجوع

· أيقونة SVG بلا كلمة.
· أعلى اليمين (RTL)، السهم يشير إلى اليمين.
· `main-topbar` أُلغي، واستُبدل بـ`ScreenHeader` في كل الشاشات الداخلية.

### `formatWalletOption(name, balance, currency)`

في `utils/format.ts`.

**الوظيفة:** تُنتج نصاً موحَّداً لعرض المحفظة في القوائم المنسدلة، مع عزل اتجاه النص (Bidi Isolation).

    function formatWalletOption(name, balance, currency) {
      const formatted = `${name} — ${balance} ${currency.symbol}`;
      return `\u2068${formatted}\u2069`;
    }

**السبب:** في القوائم المنسدلة ذات الاتجاه RTL، قد تختلط الأرقام والعملة والاسم.

### الشاشة الرئيسية (جديد في 2.7.4)

**بنية جديدة ببطاقتين:**

· البطاقة العلوية «المحافظ»: عنوان قابل للنقر يفتح شاشة المحافظ الكاملة. المحافظ النشطة + صف مجموع لكل عملة.
· البطاقة السفلية «حركات اليوم»: عنوان + «عرض الكل ←» (يفتح سجل الحركات). قائمة حركات اليوم (بحدّ 5، عرض فقط، النقر يفتح التعديل). حالات فراغ.
· كل بطاقة مُحاطة بإطار بلون `--color-fg`، بحافة مستديرة 8px، حشو 12px.
· **الزر العائم ➕** في المنتصف، نصفه السفلي داخل الشريط، على مسافة 8px من أسفل الشاشة.

**التابان السابقان (المحافظ / الحركات) أُلغيَا.** السبب: كانا نسخة مكرّرة من العناوين.

### الشريط السفلي (جديد في 2.7.4)

· أربعة عناصر (الإعدادات، الديون، الخطط، التقارير).
· **الزر العائم ➕** فوق الشريط، في منتصف عرض الشاشة تماماً، بقطر 64px. نصفه السفلي داخل الشريط.
· موضعه: `position: fixed` على مسافة 8px من أسفل الشاشة.
· يظهر في الشاشة الرئيسية فقط.

### الزر العائم للإضافة في شاشات الإعدادات (جديد في 2.7.4)

· زر عائم ثابت في الزاوية السفلية **اليسرى** من الشاشة (16px من الحافتين).
· بنصّ صريح («+ إضافة محفظة»، «+ إضافة عملة»، «+ إضافة تصنيف»، «+ إضافة شخص»).
· بحواف مستديرة كاملة، خلفية `--color-fg`، نص `--color-bg`.
· يُطبَّق في: المحافظ، العملات، التصنيفات، الأشخاص.
· **لا يُسبَق بفاصل بصري داخل القائمة.**

**السبب (لاختلاف الموضع):** في الشاشة الرئيسية، الزر العائم في المنتصف (لأن الشريط السفلي بأربعة عناصر، والمنتصف فارغ). في شاشات الإعدادات، الزر أسفل **يسار** (لأن التبويبات علوية، ولا شريط سفلي). التوحيد الداخلي لكل سياق.

### صندوق القسم (جديد في 2.7.4)

في تبويب التصنيفات:

· كل قسم (مصروف، إيراد، مشترك) داخل إطار بلون `--color-fg`.
· حافة مستديرة 8px، حشو داخلي 12px، فراغ 12px بين الصناديق.
· عنوان الصندوق: خط 15px عريض، بلون `--color-fg`، مع فاصل أفقي تحته بلون `--color-border`.

**السبب:** فصل الكتل البصرية في شاشة متعددة الأقسام.

### استثناءات أحادية اللون الجديدة (2.7.4)

· **الثالث:** إطار صندوق قسم التصنيفات. بلون `--color-fg`.
· **الرابع:** إطار بطاقتي الشاشة الرئيسية. بلون `--color-fg`.

**التبرير:** الإطار ليس «لوناً» بمعنى دلالي، بل لون نصّ (`--color-fg`)، وهو في الوضع الليلي أبيض، وفي النهاري أسود.

---

4. خطة المراحل المُنجَزة

### الموجات المُنجَزة (Gemini)

| # | الموضوع | الحالة |
|---|---|---|
| 0 | قرار الترحيل | ✅ |
| 1 | Schema + Reactive | ✅ |
| 2 | محرك الحسابات + محرك الأرصدة | ✅ |
| 3 | الإعدادات + الرسائل | ✅ |
| 4 | Onboarding | ✅ |
| 5 | AppShell + BottomNav + مكونات UI | ✅ |
| 6 | الرئيسية + إدارة العملات + إدارة المحافظ | ✅ |
| 7 | إدارة التصنيفات + IconPicker + قواعد رسوم التحويل | ✅ |
| 8 | إدارة الأشخاص | ✅ |
| 9 | السحب والإفلات (عملات + محافظ + تصنيفات) | ✅ |
| 10 | تسوية المحفظة + إكمال شاشة العملات (ISO 4217 + الوحدات) | ✅ |
| 11 | نافذة تسجيل الحركة (الجزء الأول) | ✅ |
| 12 | FX + رسوم التحويل | ✅ |
| 13 | الخطط المالية: إضافة، تفاصيل، دفعات، تسوية، إغلاق | ✅ |
| 14 | الديون: نافذة الدفعة، تفاصيل الدين | ✅ |
| 15 | السحب والإفلات بالتبويبات الثلاثة | ✅ |
| 16 | (2.7.4) توحيد تصفية التاريخ + إعادة بناء الرئيسية + حوارات موحَّدة + نسخ احتياطي | ✅ |

### الموجات المُنجَزة (Manus)

| # | الموضوع | الحالة |
|---|---|---|
| 0 | قرار الترحيل (إعادة تعيين) | ✅ |
| 1 | Wave 1: Schema (5 جداول) + Math + Balance + Settings + Onboarding + Home | ✅ |
| 2 | Wave 2: تصحيحات 2.6.1 | ✅ |
| 3 | الأشخاص + السحب والإفلات + التسوية + إكمال العملات | قيد التنفيذ |

### الموجات المُتبقّية

**Gemini:** لا موجات متبقّية معروفة. جاهز لاستلام 2.7.4.

**Manus:** إكمال Wave 3، ثم Wave 4 (نافذة تسجيل الحركة)، ثم بقية الموجات.

**الموجات المشتركة المُتبقّية:**
- Task 10 (سجل الحركات).
- Task 13 (التقارير).
- Task 14 (الإعدادات العامة الكاملة).

---

5. المكتبات المعتمدة

| المكتبة | الغرض | ملاحظات |
|---|---|---|
| `react`, `react-dom` | الإطار | الإصدار 19. |
| `typescript` | اللغة | `strict: true`, `noUncheckedIndexedAccess: true`. |
| `vite` | أداة البناء | الإصدار 8. |
| `vite-plugin-pwa` | PWA + Service Worker | — |
| `@fontsource/material-icons` أو `material-icons` | أيقونات محلية | بديل CDN. |
| `dexie` (مسار Gemini) | غلاف IndexedDB | — |
| `dexie-react-hooks` (مسار Gemini) | `useLiveQuery` | — |
| `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities` | السحب والإفلات | — |
| `date-fns` | معالجة التواريخ | — |
| `vitest`, `@testing-library/*`, `fake-indexeddb`, `jsdom` | الاختبارات | devDependencies. |

**قيود:** لا مكتبات جديدة بلا مبرِّر.

---

6. قاعدة الاختبار

· كل مرحلة تُختبَر عند اكتمالها.
· عدد الاختبارات التراكمي في مسار Gemini: **401 اختبار** (كان 387، زاد 14 في 2.7.4 لـ`getIncomeExpenseDetailedReport`).
· عدد الاختبارات التراكمي في مسار Manus: 113 اختبار.
· كل ميزة جديدة تُضاف إليها اختباراتها قبل الاعتماد.
· **قاعدة إفصاح:** التسليم يجب أن يتضمَّن الكود كاملاً، لا وصفاً فقط.

**قاعدة الاختبارات مع المبالغ:** كل الأرقام في الاختبارات بوحدة التخزين (10^4)، لا بوحدة العرض.

**قاعدة اختبار `verno`:** عند ترقية Data version، تُحدَّث اختبارات `db.verno` و`migrations`. (راجع `database.test.ts`.)

**قاعدة اختبار IndexedDB (جديد في 2.7.4):** السطر الأول في كل ملف اختبار يجب أن يكون:

    import 'fake-indexeddb/auto';

بدونه، يظهر خطأ `MissingAPIError IndexedDB API missing`.

---

7. المكتشفات (Findings)

تُسجَّل هنا أثناء التنفيذ. الصيغة:

التاريخ | المرحلة | الوصف | التصنيف | الحالة

### من مسار Gemini (Wave 1–Wave 15)

(المكتشفات محفوظة في الإصدارات السابقة، كما هي.)

### من مسار Manus

(كما هي في الإصدار السابق.)

### من مسار Gemini (Wave 16 — جديد في 2.7.4)

| # | التاريخ | الوصف | الحالة |
|---|---|---|---|
| 1 | 12 أكتوبر 2026 | `MissingAPIError IndexedDB API missing` عند تشغيل اختبار مستقل بلا `fake-indexeddb/auto`. الحل: السطر الأول في كل ملف اختبار. | مُصلَح |
| 2 | 12 أكتوبر 2026 | إطار حول زر «المحافظ ←» في الشاشة الرئيسية. الحل: `outline: none; box-shadow: none; appearance: none` على `.main-card-header`. | مُصلَح |
| 3 | 12 أكتوبر 2026 | الفرق بين «هذا العام» و«هذه السنة» في التسميات. اتُّخذ «هذا العام». | مُصلَح |

### قرارات تنفيذية معتمدة في 2.7.4

| # | القرار | التصنيف |
|---|---|---|
| 1 | توحيد تصفية التاريخ في `dateRange.ts` — مصدر واحد. | بنية |
| 2 | الافتراضي لتصفية التاريخ: «هذا الشهر» (سجل الحركات)، «هذا العام» (التقارير)، «الكل» (الديون). | واجهة |
| 3 | «هذا الأسبوع» يبدأ من السبت. | واجهة |
| 4 | حذف «آخر 7 أيام». | واجهة |
| 5 | الشاشة الرئيسية ببطاقتين بإطار. | واجهة |
| 6 | الزر العائم في المنتصف (الرئيسية)، أسفل يسار (الإعدادات). | واجهة |
| 7 | التقرير المفصَّل بقسمين (إيرادات ثم مصروفات). | واجهة |
| 8 | «كتلة لكل عملة» بدل تبويبات عند «الكل». | واجهة |
| 9 | نافذة إلغاء التجميد بثلاثة أزرار. | واجهة |
| 10 | `<ConfirmDialog>` و`<AlertDialog>` بدل `window.confirm` و`window.alert`. | بنية |
| 11 | `backupService.ts` للتصدير والاستيراد. | بنية |
| 12 | حفظ المحفظة تلقائياً عند أول تنفيذ لخطة بلا محفظة. | منطق |
| 13 | تصغير مقبض السحب إلى 44×44. | واجهة |
| 14 | `getIncomeExpenseDetailedReport` يُعيد قسمين + كتلاً لكل عملة. | منطق |
| 15 | استثناءان جديدان على أحادية اللون (إطار صندوق التصنيفات + إطار بطاقتي الرئيسية). | واجهة |

### قرارات سابقة معتمدة (من 2.7.0–2.7.3)

(محفوظة في الإصدارات السابقة، كما هي.)

---

8. الأسئلة التنفيذية المفتوحة

### في مسار Gemini

· أداء إعادة الحساب التاريخي للأرصدة مع نمو عدد الحركات (لم يُقَس بعد).
· التعامل مع الاختلافات بين المتصفحات في القوائم المنسدلة الأصلية (`<select>`) — القيد الحالي خاص بـChromium. (مسجَّل كبند 8.2 في 05_backlog.)
· كيف يُختبَر RTL في React بشكل شامل؟ (لم يُنفَّذ بعد.)

### في مسار Manus

· إكمال Wave 3 (الأشخاص + السحب والإفلات + التسوية + إكمال العملات).
· ترقية قاعدة البيانات عبر إصدارات متعددة (`onupgradeneeded` + `migrateDatabase`).

---

9. ملاحظات عامة

· **مبدأ المسار المستقل:** كل مسار يعمل مستقلاً عن الآخر، ويشترك في الوثائق.
· **لا حكم مسبق:** المقارنة النهائية بين المسارين تُحدَّد عند اكتمال المشروع في كليهما.
· **مبدأ الإفصاح الصريح:** عند إرسال أي تقرير تسليم، تُرفَق مقتطفات كود حرفية من كل ملف ذكره التقرير.
· **مرشح المحتوى في AI Studio:** قد يقتطع الردود الطويلة التي تحوي كوداً كثيفاً. الحل: التسليم على دفعات ملف-بملف.

---

10. ديون تقنية

| # | الدين | الإجراء |
|---|---|---|
| 1 | `BACKUP_APP_VERSION` في `backupService.ts` لا يزال `'2.7.1'`. | يُحدَّث إلى `'2.7.4'` عند الإصدار. |
| 2 | الجدولة اليدوية للخطط موثَّقة في 01/02/03 كأنها متاحة، لكنها غير منفَّذة في PWA. | مسجَّلة في 05_backlog §2.2 بوصف محدَّث. |

---

نهاية 06_implementation_2.7.4.md — الإصدار 2.7.4.