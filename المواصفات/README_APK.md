# دليل إخراج APK — التطبيق المالي

هذا الملف يشرح كيف يُبنى ملف APK للتطبيق ويعمل على الهاتف **بلا اتصال بالإنترنت**.
لا يحتوي أي قاعدة عمل؛ المرجع الأساس يبقى مجلد `الوثائق/2.7.4/`.

---

## 1. الوضع الحالي

| البند | الحالة |
|---|---|
| التطبيق كـPWA | **مكتمل** (manifest + أيقونات + Service Worker) |
| مشروع أندرويد (Capacitor) | **مكتمل** في مجلد `android/` |
| أيقونة التطبيق وشاشة البداية | **مكتملة** (مولَّدة آلياً) |
| زر الرجوع في أندرويد | **مُنفَّذ** |
| مناطق الأمان (شريط الحالة وشريط التنقّل) | **مُنفَّذة** |
| أدوات البناء على هذا الجهاز | **غير مثبّتة** (لا JDK ولا Android SDK) |
| ملف APK | **جاهز ومُجرَّب البناء ✓** — 4.03 ميجا (انظر أدناه) |

**ملف APK الجاهز** (بُني على خوادم GitHub في 2026-10-17):

- على سطح المكتب: `C:\Users\mfdla\Desktop\app-debug.apk`
- داخل المشروع: `apk\app-debug.apk`
- من الإنترنت: تبويب **Actions** ← التشغيل «بناء APK» ← قسم **Artifacts** ← `app-debug`.

بصمة الملف (SHA-256): `F736EAD8C576689EEF071BB3DEC0B7FB9898C73BFB1FB91A1C11B517B881B710`


**لماذا لم يُبنَ APK هنا؟** لأن إنتاج APK يتطلّب إلزاماً JDK و Android SDK
و Gradle وتبعيات Maven، ولا يوجد بديل محلي عنها. حجمها ~0.5–1.1 جيجابايت.
المسار (أ) يُنتج الملف باستهلاك ~12 ميجا فقط من باقتك.

---

## 2. المسار (أ): بناء سحابي على GitHub — الأقل استهلاكاً للإنترنت

البناء يحدث على خوادم GitHub مجاناً، وأنت ترفع الشيفرة (~2 ميجا) وتنزّل APK (~10 ميجا).

> **المستودع أُنشئ فعلاً في هذه الجلسة:** <https://github.com/mfadlalah/financial-app>
> **صفحة البناء:** <https://github.com/mfadlalah/financial-app/actions>
> ويعمل البناء تلقائياً عند كل رفع إلى الفرع `main`.

### الخطوة 1 — أنشئ رمز وصول شخصي
1. افتح: GitHub ← **Settings** ← **Developer settings** ← **Personal access tokens** ← **Tokens (classic)**.
2. **Generate new token (classic)**.
3. اختر الصلاحيتين: **`repo`** و **`workflow`**.
   - `workflow` ضرورية لأن المستودع يحتوي ملف بناء في `.github/workflows/`.
4. انسخ الرمز (يظهر مرّة واحدة فقط).

### الخطوة 2 — ارفع المشروع
من مجلد المشروع:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\push-to-github.ps1 -Repo financial-app -Token <الرمز>
```

> لتجنّب ظهور الرمز في سجل الأوامر، اضبطه في متغيّر بيئة ثم استدعِ السكربت بلا `-Token`:
>
> ```powershell
> $env:GITHUB_TOKEN = '<الرمز>'
> powershell -ExecutionPolicy Bypass -File scripts\push-to-github.ps1 -Repo financial-app
> ```
>
> وبعد انتهاء الرفع احذفه: `Remove-Item Env:\GITHUB_TOKEN`

السكربت:
- ينشئ المستودع (خاصاً افتراضياً) إن لم يكن موجوداً.
- يرفع كل الملفات **ما عدا** `node_modules` و`dist` ومخرجات بناء أندرويد.
- لا يحتاج تثبيت Git إطلاقاً (يستعمل GitHub REST API).

> بديل بلا رمز: أنشئ المستودع من الواجهة، ثم ارفع المجلد بالسحب والإفلات
> (تأكّد من عدم سحب `node_modules`). هذا أبطأ وأكثر عرضة للخطأ.

### الخطوة 3 — تابع البناء
- افتح: <https://github.com/mfadlalah/financial-app/actions>.
- يعمل البناء تلقائياً عند كل رفع. مدّته ~5 دقائق.
- للتشغيل اليدوي: تبويب **Actions** ← «بناء APK» ← **Run workflow**.

### الخطوة 4 — نزّل APK
في أسفل صفحة التشغيل: قسم **Artifacts** ← **app-debug** ← ملف مضغوط داخله
`app-debug.apk`.

### الخطوة 5 — ثبّته على الهاتف
1. انقل الملف إلى الهاتف (USB أو Google Drive أو Telegram).
2. فعّل «تثبيت التطبيقات من مصادر غير معروفة» لتطبيق الملفات/المتصفح الذي تفتح منه.
3. اضغط الملف ← تثبيت.

> **ملاحظات مهمة عند أول تشغيل:**
> - إن ظهر تحذير من «Play Protect» فاختر **تثبيت على أي حال** — طبيعي لأي APK تجريبي.
> - التطبيق يعمل **بلا إنترنت تماماً**: كل ملفاته داخل الـAPK، وService Worker يخدمها محلياً.
> - بياناتك تُخزَّن داخل التطبيق نفسه (IndexedDB) ولا تُفقد عند إغلاقه، لكنها **معزولة**
>   عن المتصفح وعن أي تطبيق آخر. لنقلها إلى جهاز آخر أو لأخذ نسخة احتياطية:
>   استخدم **تصدير JSON** من داخل التطبيق.
> - هذا إصدار **debug** بموقّع تجريبي: يصلح للاستعمال الشخصي، ولا يصلح للنشر على Google Play.

---

## 3. المسار (ب): بناء محلي على الجهاز

### الخطوة 1 — ثبّت الأدوات (مرّة واحدة)

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-android-tools.ps1
```

يُنزّل ويثبّت **داخل مجلد المستخدم** (بلا صلاحيات مدير ولا تعديل لمتغيّرات النظام):

| المكوّن | الحجم التقريبي |
|---|---|
| JDK 21 (Eclipse Temurin) | ~200 ميجا |
| Android Command-line Tools | ~150 ميجا |
| platform-tools + Platform 36 + Build-Tools 36 | ~130 ميجا |

> لماذا 21 تحديداً؟ لأن Capacitor 8 يضبط `sourceCompatibility`/`targetCompatibility`
> على 21 في `android/app/capacitor.build.gradle`، فلا يكفي JDK 17.

### الخطوة 2 — ابنِ

```powershell
powershell -ExecutionPolicy Bypass -File scripts\build-apk.ps1
```

**المخرج:** `apk/app-debug.apk`

> ملاحظة: أول بناء محلي يُنزّل أيضاً توزيعة Gradle (~130 ميجا) وتبعيات
> Maven (~200–400 ميجا)، فيصبح إجمالي الاستهلاك ~0.9–1.1 جيجابايت.
> عُدّلت توزيعة Gradle في `gradle-wrapper.properties` من `-all` إلى `-bin`
> لتوفير ~100 ميجا (لا حاجة إلى المصادر والوثائق المضمّنة في `-all`).

---

## 4. مسار ثالث: بناء على جهاز آخر

انسخ المشروع كاملاً (بلا `node_modules`) إلى جهاز فيه Android Studio، ثم:

```powershell
npm install
npm run build
npx cap sync android
cd android
.\gradlew.bat assembleDebug
```

المخرج نفسه: `android\app\build\outputs\apk\debug\app-debug.apk`.

---

## 5. تفاصيل تقنية للبناء

| البند | القيمة | المصدر |
|---|---|---|
| معرّف الحزمة | `com.mfdla.financialapp` | `capacitor.config.ts` |
| اسم التطبيق | التطبيق المالي | `android/app/src/main/res/values/strings.xml` |
| أقل إصدار أندرويد | 7.0 (API 24) | `android/variables.gradle` |
| إصدار البناء والهدف | 36 (أندرويد 16) | `android/variables.gradle` |
| Android Gradle Plugin | 8.13.0 | `android/build.gradle` |
| Gradle | 8.14.3 | `android/gradle/wrapper/gradle-wrapper.properties` |
| JDK | 21+ | `android/app/capacitor.build.gradle` |
| Capacitor | 8.5.3 | `package.json` |

### الأوامر الأربعة الأساسية

```
npm run build            # يبني ملفات الويب إلى dist/ (يتضمّن tsc + Vite + PWA)
npx cap sync android     # ينسخ dist/ إلى مشروع أندرويد
cd android
gradlew assembleDebug    # ينتج APK
```

---

## 6. الأيقونة

الأيقونات مولَّدة آلياً بسكربت بلا أي مكتبة خارجية:

```powershell
node scripts\make-icons.mjs            # أيقونات الويب في public/
node scripts\make-icons.mjs --android  # أيقونات أندرويد + شاشة البداية
```

لتغيير الأيقونة: عدّل الألوان والشكل في `scripts/make-icons.mjs` ثم أعِد
التوليد، أو استبدل الملفات يدوياً:

| الملف | الموضع |
|---|---|
| `pwa-192x192.png` و`pwa-512x512.png` و`maskable-512x512.png` و`apple-touch-icon.png` و`favicon.png` | `public/` |
| `ic_launcher.png` و`ic_launcher_round.png` و`ic_launcher_foreground.png` | `android/app/src/main/res/mipmap-*/` |
| `splash.png` | `android/app/src/main/res/drawable*/` |
| لون خلفية الأيقونة التكيّفية | `android/app/src/main/res/values/ic_launcher_background.xml` |

---

## 7. تحديث التطبيق لاحقاً

1. ارفع `versionCode` و`versionName` في `android/app/build.gradle`
   (الأول عدد صحيح يتزايد أبداً، والثاني رقم معروض للمستخدم).
2. أعِد البناء بالتوقيع نفسه.
3. ثبّت فوق النسخة القديمة — **لا تفقد البيانات** لأن قاعدة IndexedDB تبقى.

> إن اختلف مفتاح التوقيع، يرفض أندرويد التحديث ويطلب حذف التطبيق أولاً
> (وهذا يُفقد البيانات). التزم المفتاح نفسه.

### نسخة الإصدار (Release) للنشر أو للتوزيع الدائم

```powershell
keytool -genkey -v -keystore release.keystore -alias financialapp -keyalg RSA -keysize 2048 -validity 10000
```

ثم أضف في `android/app/build.gradle` كتلة `signingConfigs` واربطها بـ
`buildTypes.release`، وابنِ بـ `gradlew assembleRelease`.
**احفظ ملف `release.keystore` وكلمة مروره** — بدونهما لا يمكن تحديث التطبيق أبداً.
ملفات `*.keystore` مستثناة في `.gitignore`.

---

## 8. ملاحظات تشغيلية مهمة

### البيانات معزولة داخل التطبيق
يستخدم التطبيق IndexedDB. النسخة المثبَّتة على الهاتف **لا تتزامن** مع نسخة
المتصفح على الجهاز. الوسيلة الوحيدة لنقل البيانات هي **تصدير نسخة احتياطية
(JSON)** من داخل التطبيق ثم استيرادها في النسخة الأخرى.

### زر الرجوع في أندرويد
- نافذة مفتوحة ← يُغلقها.
- شاشة داخلية ← يرجع إلى شاشتها الأب.
- في الشاشة الرئيسية ← تظهر رسالة «اضغط رجوع مرة أخرى للخروج»، وضغطة ثانية
  خلال ثانيتين تُغلق التطبيق (منعاً للخروج المفاجئ).

### شريط الحالة وشريط التنقّل
`#root` مُزاح بمقدار مناطق الأمان، وخلفية الصفحة تمتد خلف الشريطين. لون
أيقونات شريط الحالة يتبع الوضع الفعلي (نهاري/ليلي) عبر `SystemBars`.

### Service Worker
مُسجَّل **في المتصفح فقط**. داخل APK ملفات الأصول مُضمَّنة في الحزمة، وتشغيل
Service Worker هناك قد يخدم نسخة قديمة بعد تحديث التطبيق، فلا فائدة منه مقابل
هذا الخطر.

### الشبكة
التطبيق لا يجري أي اتصال شبكي: لا خادم خلفي ولا تنزيل خطوط أو صور من الإنترنت.
خط العرض المعتمد (ساحل) **مضمَّن داخل الحزمة** (`public/fonts/`)، ولذلك يعمل
كاملاً في وضع الطيران — وتمنع سياسة CSP أي مصدر خارجي ولو حُقن بالخطأ.

### الصلاحيات: بلا إنترنت (منذ 2.13.0)
بناء الإصدار **لا يطلب إذن الإنترنت إطلاقاً** — أُزيل من AndroidManifest
الرئيسي فصارت صلاحيات الحزمة صامتة تاماً، شاهداً بذاتها على «لا يتصل بأي
شيء». نُسخ التطوير فقط تمنح الإذن عبر `android/app/src/debug/AndroidManifest.xml`
(إعادة التحميل الحي عبر خادم Vite على الشبكة المحلية)، ولا يدخل بناء
الإصدار لأن الملف الرئيسي لا يطلبه أصلاً. للتحقق بعد البناء:
`aapt dump permissions app-release.apk` أو `apkanalyzer manifest permissions` —
لن يظهر INTERNET في الإصدار.

### بطء البناء على هذا الجهاز
البناء على هذا الجهاز بطيء جداً لأسباب بيئية لا علاقة لها بالشيفرة
(المعالج i3-6100U، الذاكرة الحرة ~2.4 جيجا، فحص Defender الفوري، عميل VPN).
البناء الفعلي يستغرق ثوانيَ، لكن البيئة تُطيله إلى دقائق. عند «تجمّد» الظاهر في
مرحلة `transforming` فالأرجح أنه ما زال يعمل — اتركه يكمل أو استعمل البناء السحابي.

### النسخ الاحتياطي التلقائي لأندرويد
**أُغلقت فعلاً في الإصدار 2.8.0**: `android:allowBackup="false"` و
`android:fullBackupContent="false"` في AndroidManifest. لماذا؟ لأن أندرويد
كان يرفع بيانات التطبيق (بما فيها قاعدة بياناتك المالية) إلى حساب Google
السحابي بلا تشفير يضاهي تصدير JSON المشفر، وهذا يناقض فلسفة «محلي بالكامل».
وسيلة النقل الوحيدة الآن هي تصدير JSON من داخل التطبيق.

### توقيع الإصدار الرسمي (ع5 — جديد في 2.8.0)
حتى الإصدار 2.7.5 كانت ملفات APK تُبنى **بمفتاح debug** (مفتاح عام يعرفه كل
الناس): أي جهاز يقبل تثبيتها، لكن لا ضمانة من هو بانيها. منذ 2.8.0 جاهز
مسار التوقيع الرسمي بمفتاحك الخاص:

1. أنشئ المفتاح **مرة واحدة** على جهازك واحتفظ به في مكانين آمنين:
   ```
   keytool -genkeypair -v -keystore financial-release.keystore \
     -alias financial -keyalg RSA -keysize 2048 -validity 10000
   ```
2. انسخ `android/keystore.properties.template` إلى `android/keystore.properties`
   واملأ كلمات المرور ومسار المفتاح (الملف مُحجوب عن git افتراضياً).
3. ابنِ: `cd android && ./gradlew assembleRelease`
   الناتج: `app/build/outputs/apk/release/app-release.apk` **موقَّعاً بك**.
4. انشر مع كل إصدار بصمة الملف: `sha256sum app-release.apk` — فيبني كل
   مستخدم تحققه قبل التثبيت، ويعرف أن الملف منك لم يُبدَّل.

⚠️ من دون الخطوتين 1–2 يبقى البناء الرسمي غير موقّع (كما في السحابة) — لا
يتغير شيء في سلوك المشروع، فقط لا تُنشر نسخة رسمية إلا بعد إنشاء المفتاح.

---

## 9. استكشاف الأخطاء

| العَرَض | السبب المرجّح | العلاج |
|---|---|---|
| `لم يُعثر على JDK 21` | لم تُثبَّت الأدوات، أو JDK قديم (17) | `scripts\install-android-tools.ps1` |
| `Failed to find target with hash string android-36` | Platform 36 غير مثبّت | تأكّد من نجاح خطوة تثبيت الحِزم |
| `SDK location not found` | `ANDROID_HOME` غير مضبوط | السكربت يضبطه تلقائياً؛ شغّل البناء بالسكربت لا يدوياً |
| `/bin/sh^M: bad interpreter` في GitHub Actions | `gradlew` بنهايات أسطر CRLF | موجود في سير العمل (`sed`) |
| رفض التثبيت: «التطبيق غير مثبَّت» | توقيع مختلف عن نسخة سابقة | احذف النسخة القديمة ثم ثبّت |
| التطبيق يعرض نسخة قديمة في المتصفح | Service Worker مخزَّن | تحديث قسري (Ctrl+Shift+R) أو إلغاء تسجيل SW |
