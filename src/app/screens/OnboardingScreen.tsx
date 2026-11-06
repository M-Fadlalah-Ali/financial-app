import { useMemo, useState } from 'react';
import '../styles/onboarding.css';
import { AmountField } from '../components/AmountField';
import { FloatingInput } from '../components/FloatingInput';
import { Modal } from '../components/Modal';
import {
  searchCatalogCurrencies,
  type CatalogCurrency,
} from '../../domain/currencyCatalog';
import {
  completeOnboarding,
  CompleteOnboardingInput,
} from '../../services/onboardingService';
import { parseAmountInput } from '../utils/amountInput';

interface Props {
  onDone: () => void;
}

const WEEK_START_OPTIONS = [
  { value: 0, label: 'السبت' },
  { value: 1, label: 'الأحد' },
  { value: 2, label: 'الاثنين' },
  { value: 3, label: 'الثلاثاء' },
  { value: 4, label: 'الأربعاء' },
  { value: 5, label: 'الخميس' },
  { value: 6, label: 'الجمعة' },
];

const THEME_OPTIONS = [
  { value: 'system', label: 'النظام' },
  { value: 'light', label: 'النهاري' },
  { value: 'dark', label: 'الليلي' },
] as const;

const GROUP_TITLES: Record<CatalogCurrency['group'], string> = {
  pinned: 'الأكثر استخداماً',
  arabic: 'العملات العربية',
  world: 'دول أخرى',
};

/**
 * شاشة الدخول الأولى (02 §4.0) مع إضافتيَن من صاحب المشروع (ب5):
 * — اختيار الوضع النهاري/الليلي/النظام.
 * — قائمة عملات مضبوطة مسبقاً مع بحث عبر اسم العملة أو الدولة أو الرمز.
 */
export function OnboardingScreen({ onDone }: Props) {
  const [firstDay, setFirstDay] = useState<number | null>(null);
  const [currency, setCurrency] = useState<CatalogCurrency | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [walletName, setWalletName] = useState('الصندوق');
  const [balance, setBalance] = useState('');
  const [themeMode, setThemeMode] = useState<'light' | 'dark' | 'system'>(
    'system',
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const results = useMemo(() => searchCatalogCurrencies(query), [query]);

  const requiredComplete =
    firstDay !== null && currency !== null && walletName.trim() !== '';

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
        walletName: walletName.trim(),
        firstDayOfWeek: firstDay,
        themeMode,
      };
      const cleaned = parseAmountInput(balance).trim();
      if (cleaned !== '') {
        input.initialBalanceStored = Number(cleaned);
      }
      await completeOnboarding(input);
      onDone();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'خطأ غير متوقع.',
      );
      setBusy(false);
    }
  };

  const grouped =
    query.trim() === ''
      ? [
          { title: GROUP_TITLES.pinned, list: results.filter((c) => c.group === 'pinned') },
          { title: GROUP_TITLES.arabic, list: results.filter((c) => c.group === 'arabic') },
          { title: GROUP_TITLES.world, list: results.filter((c) => c.group === 'world') },
        ]
      : [{ title: 'نتائج البحث', list: results }];

  return (
    <div className="onboarding">
      <div className="onboarding-inner">
        <h1 className="onboarding-title">
          مرحباً بك في التطبيق المالي
        </h1>
        <p className="onboarding-desc">
          بياناتك تبقى محفوظة على جهازك بالكامل. لنضع الأساسات:
          اختر عملة رئيسية ومحفظة أولى، وستجد تصنيفات جاهزة.
        </p>

        {error !== null && <div className="form-error">{error}</div>}

        <div className="form-select">
          <label className="form-select-label" htmlFor="onb-first-day">
            اليوم الأول من الأسبوع
          </label>
          <select
            id="onb-first-day"
            value={firstDay === null ? '' : String(firstDay)}
            onChange={(e) => setFirstDay(Number(e.target.value))}
          >
            <option value="" disabled>
              — اختر —
            </option>
            {WEEK_START_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>

        <div className="form-select">
          <label className="form-select-label" htmlFor="onb-currency">
            العملة الرئيسية
          </label>
          <button
            type="button"
            className="onb-picker-btn"
            id="onb-currency"
            onClick={() => setPickerOpen(true)}
          >
            {currency
              ? `${currency.name} (${currency.code})`
              : '— اختر —'}
          </button>
        </div>

        <FloatingInput
          id="onb-wallet-name"
          label="اسم المحفظة الأولى"
          value={walletName}
          onChange={setWalletName}
        />

        <AmountField
          id="onb-balance"
          label="الرصيد الحالي (اختياري)"
          value={balance}
          onValueChange={setBalance}
        />

        <div className="onb-theme">
          <div className="form-select-label">وضع العرض</div>
          <div className="onb-theme-group">
            {THEME_OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                className={`onb-theme-opt${
                  themeMode === o.value ? ' active' : ''
                }`}
                onClick={() => setThemeMode(o.value)}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          className="onb-start"
          disabled={!requiredComplete || busy}
          onClick={handleStart}
        >
          {busy ? 'جارٍ الإعداد…' : 'ابدأ'}
        </button>
      </div>

      <Modal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="اختيار العملة الرئيسية"
      >
        <div className="modal-body">
          <input
            className="onb-search"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ابحث باسم العملة أو الدولة أو الرمز…"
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
                لا نتائج مطابقة.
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
            إلغاء
          </button>
        </div>
      </Modal>
    </div>
  );
}
