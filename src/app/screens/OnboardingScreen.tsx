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
import { t } from '../i18n';
import { WEEK_START_OPTIONS } from '../weekDays';

interface Props {
  onDone: () => void;
}

const THEME_OPTIONS = [
  { value: 'system', label: t('settings.system') },
  { value: 'light', label: t('settings.light') },
  { value: 'dark', label: t('settings.dark') },
] as const;

const GROUP_TITLES = (key: CatalogCurrency['group']): string => ({
  pinned: t('common.mostUsed'),
  arabic: t('currency.arabicOnes'),
  world: t('tx.otherCountries'),
})[key];

/**
 * شاشة الدخول الأولى (02 §4.0 مع إضافتيَن من صاحب المشروع ب5،
 * وتعديلات ع1/ع4/ع7 من مواصفة 2.13.0):
 * — خريطة أول الأسبوع من الوحدة المشتركة (اصطلاح getDay الموحد).
 * — «المزيد من الخيارات»: زر ظاهر فوراً، الرصيد ووضع العرض خلفه —
 *   الأساسيات أولاً (قرار المالك: الخيار أ بروح ج).
 * — سطر الثقة في الذيل: «بياناتك على هذا الجهاز فقط».
 * — قائمة عملات مضبوطة مسبقاً مع بحث عبر اسم العملة أو الدولة أو الرمز.
 */
export function OnboardingScreen({ onDone }: Props) {
  const [firstDay, setFirstDay] = useState<number | null>(null);
  const [currency, setCurrency] = useState<CatalogCurrency | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [walletName, setWalletName] = useState(t('onboarding.defaultWalletName'));
  const [balance, setBalance] = useState('');
  const [advancedOpen, setAdvancedOpen] = useState(false);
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
        err instanceof Error ? err.message : t('common.unexpectedError'),
      );
      setBusy(false);
    }
  };

  const grouped =
    query.trim() === ''
      ? [
          { title: GROUP_TITLES('pinned'), list: results.filter((c) => c.group === 'pinned') },
          { title: GROUP_TITLES('arabic'), list: results.filter((c) => c.group === 'arabic') },
          { title: GROUP_TITLES('world'), list: results.filter((c) => c.group === 'world') },
        ]
      : [{ title: t('search.results'), list: results }];

  return (
    <div className="onboarding">
      <div className="onboarding-inner">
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
          value={walletName}
          onChange={setWalletName}
        />

        {/* ع4 — الزر ظاهر فوراً بلا شرط، والاختيارات المتقدمة خلفه. */}
        <button
          type="button"
          className="onb-more"
          aria-expanded={advancedOpen}
          onClick={() => setAdvancedOpen((v) => !v)}
        >
          {advancedOpen ? t('common.hideOptionsUp') : t('common.moreOptionsDown')}
        </button>

        {advancedOpen && (
          <>
            <AmountField
              id="onb-balance"
              label={t('wallet.currentBalanceOptional')}
              value={balance}
              onValueChange={setBalance}
            />

            <div className="onb-theme">
              <div className="form-select-label">{t('settings.themeMode')}</div>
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
          </>
        )}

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
