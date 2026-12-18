# المواصفة التقنية 2.18.0 — «ركن التنبيهات»

القاعدة الحاكمة: أعداد صحيحة موحدة الدقة، ولا مصدر رقم ثانٍ، ولا مخزن تنبيهات — المنظور يُحسب من مصادره لحظة الطلب.

## §6.1 خدمة التنبيهات (ع2)

جديدة: `src/services/notificationsService.ts` — قراءة صرف:

```ts
listNotifications(todayISO): Promise<NotificationsBundle>
// dueRecurring:      recurringTransactions نشطة && nextDate <= اليوم، بترتيب nextDate،
//                    منضمة باسم المحفظة وعملتها (رمز + دقة عشرية).
// overdueDebts:      debts غير مؤرشفة && status === 'active' && remainingAmount > 0
//                    && dueDate !== undefined && dueDate <= اليوم،
//                    منضمة باسم الشخص وعملة الدين وoverdueDays (فرق الأيام بالتقويم).
// duePlanPayments:   planPayments بfinancialEventId === undefined && expectedDate <= اليوم
//                    && خطرتها status === 'active' && !isArchived،
//                    منضمة باسم الخطة وdaysOverdue.
```

- لا كتابة في أي جدول؛ الربط بالأسماء والعملات من جداولها الأصلية.
- فرق الأيام بالتقويم دالة نقيّة `daysBetweenISO` في الخدمة (فرق تقويمي بلا ساعات: 2026-12-01 → 2026-12-18 = 17).

## §6.2 جراحة خدمة التكرار (ع1)

- **حذف** `materializeDueRecurring` و`nextOccurrenceProbe` و`MATERIALIZE_MAX_OCCURRENCES` من `recurringService.ts` وحذف الاستدعاء والتأثير من `App.tsx` — لا شفرة ميتة.
- **إضافة**: `listDueRecurring(todayISO)` (نشطة && nextDate ≤ اليوم، بترتيب nextDate).
- **إضافة**: `recordDueRecurring(id, todayISO)` — التحقق: القاعدة موجودة ونشطة وnextDate ≤ اليوم (وإلا ValidationError صريح)؛ ثم عبر `createStandardEvent` بتاريخ الاستحقاق المستحق نفسه وبnotes القاعدة؛ ثم تقدم «التالي» بالمولد القائم (`generateScheduleDates({count:1, startDate: الاستحقاق+يوم})[0]` بنمط `computeRegenerationStart` حرفياً) وتحديث `lastCreatedDate` و`nextDate` داخل معاملة ذرية؛ تعيد معرف الحركة.
- تسجيل واحد = استحقاق واحد — القاعدة الفائتة شهرين تُسجل مرتين بقرارين، وهذا مقصود (القراءة قبل كل قيد).

## §6.3 الواجهة (ع3)

- `App.tsx`: نوع شاشة `{kind: 'notifications'}` ورجوعه للرئيسية في `parentOf`، وتمديد `from` في `debtDetails` و`planDetails` بـ`'notifications'` في النوع والتحويل و`parentOf`.
- `MainScreen.tsx`: صف الجرس فوق مدخل البحث — أيقونة + شارة عدّ محسوبة بـuseLiveQuery على `listNotifications` (عند غياب البيانات لا شارة).
- جديدة: `src/app/screens/NotificationsScreen.tsx` بالأقسام الثلاثة وحالاتها وأزرار التسجيل والروابط، وخصائصها `onBack/onOpenRecurring/onOpenDebt/onOpenPlan`.
- أنماط في ملف جديد `notifications.css` (الجرس والشارة والصفوف والأقسام) — لا مساس بأنماط قائمة.

## §6.4 الاختبارات الذهبية واللقطات والتوثيق (ع4)

- الذهبية (تُكتب أولاً على شجرة 5bc591f فتتحمر):
  - tests/services/notificationsService.test.ts — 4 حالات: الأقسام الثلاثة من بذر حقيقي بأسمائها وأيامها، المستبعدات تُستبعد (قاعدة مستقبلية/موقوفة، دين مسدد/مؤرشف/بلا استحقاق، دفعة منفَّذة/مؤجلة بميعاد قادم/خطة مجمّدة)، `daysBetweenISO` بالحدود (يوم واحد، نهاية شهر، سنة كبيسة)، تعادل العدّ الكلي لمجموع الأقسام.
  - tests/services/recurringService.test.ts — استبدال حالات التمويل الصامت: العرض `listDueRecurring` (مستحقة/مستقبلية/موقوفة)، التسجيل يُنشئ بتاريخ الاستحقاق ويقدّم «التالي» بمطابقة المولد حرفياً، التسجيل الثاني لقاعدة فائتة يسجل الشهر التالي، الرفض الصريح (غير موجودة/موقوفة/ليست مستحقة)، فشل المحفظة المؤرشفة يمر من مسار إنشاء الحركة برسالته.
- اللقطات: البذر يحتاج ديناً متأخراً ودفعة خطة مستحقة (تعديل مواعيد بذر قائم بلا إضافة بيانات جديدة حيث أمكن) + لقطة notifications.png وتجدد main.png بالجرس وتجدد recurring.png ب«التالي» الجديد (لم يعد يتقدم آلياً).
- التوثيق: 04_changelog + release_notes يعلنان تغيير سلوك 2.17.0 بقرار المالك نصاً + README (سطر الحركات يعدل بالعرض-للتأكيد + جدول اللقطات + أرقام الاختبارات + الذيل) + الدليل (قسم 9 يعاد صياغته: عرض للتأكيد لا إدراج صامت + قسم جديد للركن) + بلافتة قرار المالك في خطة الميزات فوق النص المجمد.
- الترقيم 2.17.0 → 2.18.0 (versionCode 21800 وفق أ3).
