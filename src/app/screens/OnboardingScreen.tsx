import { useEffect, useMemo, useState } from 'react';
import '../styles/onboarding.css';
import { AmountField } from '../components/AmountField';
import { FloatingInput } from '../components/FloatingInput';
import { Modal } from '../components/Modal';
import {
  CURRENCY_CATALOG,
  searchCatalogCurrencies,
  type CatalogCurrency,
} from '../../domain/currencyCatalog';
import {
  completeOnboarding,
  CompleteOnboardingInput,
} from '../../services/onboardingService';
import { setLanguage } from '../../services/settingsService';
import { parseAmountInput } from '../utils/amountInput';
import { useLanguage, useT, type AppLanguage } from '../i18n';
import { WEEK_START_OPTIONS } from '../weekDays';

interface Props {
  onDone: () => void;
}

/**
 * مسودة اختيارات الترحيب (الموجة 5 — د5): اختيار اللغة يعيد تركيب شجرة
 * التطبيق كلها (مفتاح اللغة في App) فتفقد الشاشة حالتها؛ المسودة تُبقي
 * ما اختاره المستخدم عبر ذلك التركيب. في ذاكرة الجلسة فقط، كما كانت
 * الحالة نفسها من قبل: لا تُكتب في قاعدة البيانات إلا مع إتمام الترحيب.
 */
interface OnboardingDraft {
  firstDay: number | null;
  currencyCode: string | null;
  walletName: string;
  /** عدّل المستخدم اسم المحفظة بيده فيبقى نصه، وإلا اتبع لغة العرض. */
  walletNameTouched: boolean;
  balance: string;
}

const draft: OnboardingDraft = {
  firstDay: null,
  currencyCode: null,
  walletName: '',
  walletNameTouched: false,
  balance: '',
};

/** يفرّغ المسودة (بعد إتمام الترحيب، وفي الاختبارات). */
export function resetOnboardingDraft(): void {
  draft.firstDay = null;
  draft.currencyCode = null;
  draft.walletName = '';
  draft.walletNameTouched = false;
  draft.balance = '';
}

/**
 * شاشة الدخول الأولى (02 §4.0 مع إضافتيَن من صاحب المشروع ب5،
 * وتعديلات ع1/ع4/ع7 من مواصفة 2.13.0، والموجة 5 — د5):
 * — الصف الأعلى: صف اللغة «العربية | English» — ضغطة تنقل الترحيب
 *   كله (والتطبيق بعده) إلى اللغة المختارة فوراً، ويُحفظ الاختيار في
 *   الإعدادات في اللحظة نفسها (لا سبيل لقلب الشجرة إلا من هناك). من
 *   لم يختر تبقى العربية. كل زر بلغته الأصلية كما هي عادة منتقيات اللغة.
 * — حقل الرصيد الابتدائي ظاهر دائماً: زر «المزيد من الخيارات» أُزيل
 *   بأمر المالك، واختيار وضع العرض (النهاري/الليلي) انتقل إلى الإعدادات
 *   حيث يوجد أصلاً.
 * — خريطة أول الأسبوع من الوحدة المشتركة (اصطلاح getDay الموحد).
 * — سطر الثقة في الذيل: «بياناتك على هذا الجهاز فقط».
 * — قائمة عملات مضبوطة مسبقاً مع بحث عبر اسم العملة أو الدولة أو الرمز.
 */
export function OnboardingScreen({ onDone }: Props) {
  const [firstDay, setFirstDay] = useState<number | null>(draft.firstDay);
  const [currency, setCurrency] = useState<CatalogCurrency | null>(
    () =>
      draft.currencyCode === null
        ? null
        : CURRENCY_CATALOG.find((c) => c.code === draft.currencyCode) ?? null,
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  // نص المستخدم فقط ('' إن لم يكتب)؛ الاسم الافتراضي مشتق أدناه من لغة العرض
  const [walletName, setWalletName] = useState(draft.walletName);
  const [walletNameTouched, setWalletNameTouched] = useState(
    draft.walletNameTouched,
  );
  const [balance, setBalance] = useState(draft.balance);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // لغة العرض والنصوص من الاستعلام الحي لا من متغير الذاكرة: قلب الشجرة
  // وتحديث الذاكرة قد يقعان في دفعتين مختلفتين، والقراءة الحية هي التي
  // تجعل هذه الرسمة صحيحة أيّاً كان ترتيب الدفعات.
  const lang = useLanguage();
  const t = useT();

  // الاسم الافتراضي يتبع لغة العرض ما لم يكتب المستخدم اسماً بيده
  const displayedWalletName = walletNameTouched
    ? walletName
    : t('onboarding.defaultWalletName');

  const groupTitles = (key: CatalogCurrency['group']): string => ({
    pinned: t('common.mostUsed'),
    arabic: t('currency.arabicOnes'),
    world: t('tx.otherCountries'),
  })[key];

  // كتابة المسودة بعد كل رسم: تحفظ آخر اختيار قبل أي إعادة تركيب
  useEffect(() => {
    draft.firstDay = firstDay;
    draft.currencyCode = currency?.code ?? null;
    draft.walletName = walletName;
    draft.walletNameTouched = walletNameTouched;
    draft.balance = balance;
  });

  const results = useMemo(() => searchCatalogCurrencies(query), [query]);

  const requiredComplete =
    firstDay !== null && currency !== null && displayedWalletName.trim() !== '';

  // يُحفظ في الإعدادات (مصدر الحقيقة)؛ الاستعلام الحي يقلب الشاشة
  const chooseLanguage = async (next: AppLanguage) => {
    if (next === lang) return;
    await setLanguage(next);
  };

  const handleWalletName = (value: string) => {
    setWalletName(value);
    setWalletNameTouched(true);
  };

  const handleStart = async () => {
    if (!requiredComplete || busy || !currency) return;
    setBusy(true);
    setError(null);
    try {
      const input: CompleteOnboardingInput = {
        currency: {
          name: currency.name,
          code: currency.code,
          symbol: currency.symbol,
          decimalPlaces: currency.decimalPlaces,
        },
        walletName: displayedWalletName.trim(),
        firstDayOfWeek: firstDay,
      };
      const cleaned = parseAmountInput(balance).trim();
      if (cleaned !== '') {
        input.initialBalance = Number(cleaned);
      }
      await completeOnboarding(input);
      resetOnboardingDraft();
      onDone();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('common.unexpectedError'),
      );
      setBusy(false);
    }
  };

  const grouped =
    query.trim() === ''
      ? [
          { title: groupTitles('pinned'), list: results.filter((c) => c.group === 'pinned') },
          { title: groupTitles('arabic'), list: results.filter((c) => c.group === 'arabic') },
          { title: groupTitles('world'), list: results.filter((c) => c.group === 'world') },
        ]
      : [{ title: t('search.results'), list: results }];

  return (
    <div className="onboarding">
      <div className="onboarding-inner">
        <div className="onb-lang" role="group" aria-label={t('onboarding.languageLabel')}>
          <button
            type="button"
            className={`onb-lang-btn${lang === 'ar' ? ' active' : ''}`}
            lang="ar"
            aria-pressed={lang === 'ar'}
            onClick={() => chooseLanguage('ar')}
          >
            {t('onboarding.langAr')}
          </button>
          <button
            type="button"
            className={`onb-lang-btn${lang === 'en' ? ' active' : ''}`}
            lang="en"
            aria-pressed={lang === 'en'}
            onClick={() => chooseLanguage('en')}
          >
            {t('onboarding.langEn')}
          </button>
        </div>
        {/* ع7 (2.13.0): تمييز الإنجليزية بصدق — التغطية جزئية بعد */}
        <p className="onb-lang-note">{t('onboarding.enPartialNote')}</p>

        <h1 className="onboarding-title">
          {t('onboarding.welcome')}
        </h1>
        <p className="onboarding-desc">
          {t('onboarding.localDataColon')} {t('onboarding.pickPrimaryDot')}
        </p>

        {error !== null && <div className="form-error">{error}</div>}

        <div className="form-select">
          <label className="form-select-label" htmlFor="onb-first-day">
            {t('common.weekStart2')}
          </label>
          <select
            id="onb-first-day"
            value={firstDay === null ? '' : String(firstDay)}
            onChange={(e) => setFirstDay(Number(e.target.value))}
          >
            <option value="" disabled>
              {t('common.chooseDash')}
            </option>
            {WEEK_START_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {t(o.labelKey)}
              </option>
            ))}
          </select>
        </div>

        <div className="form-select">
          <label className="form-select-label" htmlFor="onb-currency">
            {t('currency.primary')}
          </label>
          <button
            type="button"
            className="onb-picker-btn"
            id="onb-currency"
            onClick={() => setPickerOpen(true)}
          >
            {currency
              ? `${currency.name} (${currency.code})`
              : t('common.chooseDash')}
          </button>
        </div>

        <FloatingInput
          id="onb-wallet-name"
          label={t('onboarding.firstWalletName')}
          value={displayedWalletName}
          onChange={handleWalletName}
        />

        <AmountField
          id="onb-balance"
          label={t('wallet.currentBalanceOptional')}
          value={balance}
          onValueChange={setBalance}
        />

        <button
          type="button"
          className="onb-start"
          disabled={!requiredComplete || busy}
          onClick={handleStart}
        >
          {busy ? t('common.settingUpEllipsis') : t('onboarding.start')}
        </button>

        {/* ع7 — سطر الثقة في الذيل. */}
        <p className="onb-privacy">
          {t('onboarding.deviceOnlyFull')}
        </p>
      </div>

      <Modal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title={t('currency.choosePrimary')}
      >
        <div className="modal-body">
          <input
            className="onb-search"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('currency.searchHintDots')}
            autoComplete="off"
          />
          <div className="onb-currency-list">
            {grouped.map((g) =>
              g.list.length === 0 ? null : (
                <div key={g.title} className="onb-currency-group">
                  <div className="onb-currency-group-title">
                    {g.title}
                  </div>
                  {g.list.map((c) => (
                    <button
                      key={c.code}
                      type="button"
                      className="onb-currency-row"
                      onClick={() => {
                        setCurrency(c);
                        setPickerOpen(false);
                        setQuery('');
                      }}
                    >
                      <span className="onb-currency-name">
                        {c.name}
                      </span>
                      <span className="onb-currency-code">
                        {c.code}
                      </span>
                    </button>
                  ))}
                </div>
              ),
            )}
            {results.length === 0 && (
              <div className="onb-currency-empty">
                {t('search.noMatchingDot')}
              </div>
            )}
          </div>
        </div>
        <div className="modal-footer">
          <button
            type="button"
            className="modal-btn secondary"
            onClick={() => setPickerOpen(false)}
          >
            {t('common.cancel')}
          </button>
        </div>
      </Modal>
    </div>
  );
}
