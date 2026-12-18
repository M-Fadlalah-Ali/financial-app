# المواصفة التقنية 2.21.0 — «تذكير الديون والإشعارات»

القاعدة الحاكمة: الجوهر القابل للاختبار يفصل عن القناة بحقن، ولا مسار إنشاء ثانٍ، والنصوص كلها مفاتيح قاموس بنصين منذ اليوم الأول.

## §9.1 نظام الإشعارات — المحوّل (ع1)

- واجهة `ReminderChannel` في `src/services/reminderChannel.ts`:
  - `requestPermission(): Promise<'granted' | 'denied' | 'default'>`
  - `checkPermission(): Promise<'granted' | 'denied' | 'default'>`
  - `schedule(items: ReminderItem[]): Promise<void>` — ReminderItem { id, title, body }
  - `cancel(ids: number[]): Promise<void>`
  - `isAvailable(): Promise<boolean>`
- ثلاثة تنفيذات:
  - `createCapacitorChannel()` — يستورد `@capacitor/local-notifications` **ديناميكياً** داخل الدوال (فشل الاستيراد = إتاحة false)؛ الأصل في الأندرويد عبر sync القائم.
  - `createWebChannel()` — واجهة Notification القياسية عبر استيراد حي للـAPI (يستخدمها المتصفح فقط؛ الجدولة الفورية عند الفتح بلا توقيتات مستقبلية).
  - `createNoopChannel()` — يسجل ولا يفعل؛ للبيئات بلا قناة والاختبارات.

## §9.2 محرّك التذكير (ع2) — `debtReminderService.ts`

- `computeDebtReminders(todayISO: string, opts: { daysBefore: number }): Promise<DebtReminderRow[]>` — الديون النشطة غير المؤرشفة بـ`dueDate` حاضرة و`remainingAmount > 0` وفرق الأيام (بـ`daysBetweenISO` القائمة — حتمية بلا مناطق) ∈ [0..daysBefore]، مرتبة بأقرب استحقاق. المتأخرة (سالبة) خارجها عمداً (الركن مسؤولها).
- `getSentMap(): Promise<Record<string, string>>` و`setSentMap(...)` — مفتاح الإعدادات `debt_reminder_sent_v1` (JSON: debtId → dueDateISO عند آخر تذكير) و`debt_reminders_last_run` (ISO آخر يوم فحص).
- `composeReminderText(row, locale)` — العنوان والجسم بكلتا اللغتين: اسم الشخص + المتبقي برمز العملة + «يستحق اليوم / بعد N يوم».
- `runDailyCheck(channel: ReminderChannel, todayISO: string): Promise<RunResult>` — التنسيق النهاضي المُحقَن: إذا المفتاح موقوف أو الإذن غير ممنوح → قف بأمانة؛ إذا آخر فحص = اليوم → قف (عديم الازدواج)؛ احسب، استبعد ما في خريطة «أُذكِر» بتاريخ استحقاقه نفسه، جدول عبر القناة، سجل المذكَّرين واليوم، وأعد RunResult { scheduled, skippedBySentMap, blocked }.

## §9.3 الإعدادات والواجهة (ع3)

- `SETTINGS_KEYS.DEBT_REMINDERS_ENABLED = 'debt_reminders_enabled'` ('1'/'0' — الغياب يعني مفعّلاً بنمط الوسوم) و`DEBT_REMINDER_DAYS = 'debt_reminder_days'` ('1'|'3'|'7' — الغياب '3'؛ قيمة غير معروفة تُطبَّع إلى '3' عند القراءة).
- `settingsService`: `isDebtRemindersEnabled` / `setDebtRemindersEnabled` / `getDebtReminderDays` / `setDebtReminderDays(days)` (تحقق من المجموعة الثلاثية فقط).
- قسم جديد في SettingsScreen بعد قسم الوسوم: «تذكير الديون والإشعارات» — مفتاح التفعيل بنمط مفاتيح التبديل، منتقي النافذة (1/3/7)، وصف حالة الإذن بنصه الصادق (ممنوح/مرفوض/لم يُطلب بعد) وزر «طلب الإذن» عبر القناة المناسبة للبيئة (Capacitor في الأصل، المتصفح في الويب، البديل الصامت غيره) — والرد بعد الطلب يُعرض فوراً.

## §9.4 التكامل التشغيلي (ع4)

- عند تحميل التطبيق (نقطة واحدة في App.tsx): استدعاء `runDailyCheck` بنقطة الإطلاق الموحدة `bootstrapDebtReminders()` في الخدمة نفسها (تبني القناة المناسبة للبيئة بنفسها) — fire-and-forget مع التقاط أخطاء صامت وموثق، فلا يسقط الإقلاع إن غابت القناة.
- عند العودة إلى التطبيق في الأصل: مستمع resume عبر استيراد ديناميكي لـ`@capacitor/app` داخل `bootstrapDebtReminders` نفسها (غير موجود في الويب فلا مستمع) — والفحص اليومي يحرس التكرار في كل الأحوال.
- `@capacitor/local-notifications` تُضاف إلى package.json — سير الأندرويد يلتقطها عبر `npx cap sync android` القائم، وصلاحيات الأندرويد تندمج من حزمة الإضافة نفسها.

## §9.5 اللقطات والتوثيق والترقيم (ع5)

- بذر اللقطات: دين بحكم استحقاقه بعد 3 أيام من اليوم (دالة تاريخ حية في البذر) ليظهر في حالة الإذن والقسم الجديد — settings.png يُجدَّد بقسم تذكير الديون، والقيم الافتراضية معروضة (مفعّل، 3 أيام، إذن «لم يُطلب بعد» بأمانة — المتصفح الرأسَي لا يمنح إشعارات).
- التوثيق: 04_changelog + release_notes + README (سطر التذكيرات بجدول الميزات + الأرقام ×3 + الذيل) + الدليل (قسم جديد: إذن النظام أولاً ثم النافذة) + خطة الميزات ببلافتة إغلاق البند 10.
- الترقيم 2.20.0 → 2.21.0 (versionCode 22100 وفق أ3).
