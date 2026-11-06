/**
 * كتالوج العملات المضبوطة مسبقاً (ب5).
 * الآلية: القائمة مطبوعة مرتبة حسب الاتفاق:
 *   1) الخيارات الستة الأولى: الليرة السورية، الدولار، اليورو،
 *      الليرة التركية، الذهب، الفضة.
 *   2) ثم العملات العربية.
 *   3) ثم العملات المتبقية الشائعة.
 * البحث يمر على الاسم والرمز واسم الدولة، فتظهر النتائج بترتيب
 * المجموعات نفسها (المثبّتة أولاً ثم العربية ثم بقية العالم).
 */

export interface CatalogCurrency {
  name: string;
  code: string;
  symbol?: string;
  decimalPlaces: number;
  /** اسم الدولة/الجهة، للبحث — للمعادن النفيسة «معدن نفيس». */
  country: string;
  group: 'pinned' | 'arabic' | 'world';
}

export const PINNED_CURRENCIES: CatalogCurrency[] = [
  {
    name: 'الليرة السورية',
    code: 'SYP',
    symbol: 'ل.س',
    decimalPlaces: 2,
    country: 'سوريا',
    group: 'pinned',
  },
  {
    name: 'الدولار الأمريكي',
    code: 'USD',
    symbol: '$',
    decimalPlaces: 2,
    country: 'الولايات المتحدة',
    group: 'pinned',
  },
  {
    name: 'اليورو',
    code: 'EUR',
    symbol: '€',
    decimalPlaces: 2,
    country: 'منطقة اليورو',
    group: 'pinned',
  },
  {
    name: 'الليرة التركية',
    code: 'TRY',
    symbol: '₺',
    decimalPlaces: 2,
    country: 'تركيا',
    group: 'pinned',
  },
  {
    name: 'الذهب',
    code: 'XAU',
    decimalPlaces: 2,
    country: 'معدن نفيس',
    group: 'pinned',
  },
  {
    name: 'الفضة',
    code: 'XAG',
    decimalPlaces: 2,
    country: 'معدن نفيس',
    group: 'pinned',
  },
];

const ARABIC_CURRENCIES: CatalogCurrency[] = [
  { name: 'الريال السعودي', code: 'SAR', symbol: 'ر.س', decimalPlaces: 2, country: 'السعودية', group: 'arabic' },
  { name: 'الدرهم الإماراتي', code: 'AED', symbol: 'د.إ', decimalPlaces: 2, country: 'الإمارات', group: 'arabic' },
  { name: 'الدينار الكويتي', code: 'KWD', symbol: 'د.ك', decimalPlaces: 3, country: 'الكويت', group: 'arabic' },
  { name: 'الريال القطري', code: 'QAR', symbol: 'ر.ق', decimalPlaces: 2, country: 'قطر', group: 'arabic' },
  { name: 'الدينار البحريني', code: 'BHD', symbol: 'د.ب', decimalPlaces: 3, country: 'البحرين', group: 'arabic' },
  { name: 'الريال العُماني', code: 'OMR', symbol: 'ر.ع', decimalPlaces: 3, country: 'عُمان', group: 'arabic' },
  { name: 'الدينار الأردني', code: 'JOD', symbol: 'د.أ', decimalPlaces: 3, country: 'الأردن', group: 'arabic' },
  { name: 'الجنيه المصري', code: 'EGP', symbol: 'ج.م', decimalPlaces: 2, country: 'مصر', group: 'arabic' },
  { name: 'الليرة اللبنانية', code: 'LBP', symbol: 'ل.ل', decimalPlaces: 0, country: 'لبنان', group: 'arabic' },
  { name: 'الدينار العراقي', code: 'IQD', symbol: 'د.ع', decimalPlaces: 3, country: 'العراق', group: 'arabic' },
  { name: 'الدينار الليبي', code: 'LYD', symbol: 'د.ل', decimalPlaces: 3, country: 'ليبيا', group: 'arabic' },
  { name: 'الدينار الجزائري', code: 'DZD', symbol: 'د.ج', decimalPlaces: 2, country: 'الجزائر', group: 'arabic' },
  { name: 'الدينار التونسي', code: 'TND', symbol: 'د.ت', decimalPlaces: 3, country: 'تونس', group: 'arabic' },
  { name: 'الدرهم المغربي', code: 'MAD', symbol: 'د.م', decimalPlaces: 2, country: 'المغرب', group: 'arabic' },
  { name: 'الريال اليمني', code: 'YER', symbol: 'ر.ي', decimalPlaces: 2, country: 'اليمن', group: 'arabic' },
  { name: 'الجنيه السوداني', code: 'SDG', symbol: 'ج.س', decimalPlaces: 2, country: 'السودان', group: 'arabic' },
  { name: 'الأوقية الموريتانية', code: 'MRU', symbol: 'أ.م', decimalPlaces: 2, country: 'موريتانيا', group: 'arabic' },
];

const WORLD_CURRENCIES: CatalogCurrency[] = [
  { name: 'الجنيه الإسترليني', code: 'GBP', symbol: '£', decimalPlaces: 2, country: 'بريطانيا', group: 'world' },
  { name: 'الفرنك السويسري', code: 'CHF', decimalPlaces: 2, country: 'سويسرا', group: 'world' },
  { name: 'الين الياباني', code: 'JPY', symbol: '¥', decimalPlaces: 0, country: 'اليابان', group: 'world' },
  { name: 'اليوان الصيني', code: 'CNY', symbol: '¥', decimalPlaces: 2, country: 'الصين', group: 'world' },
  { name: 'الروبل الروسي', code: 'RUB', symbol: '₽', decimalPlaces: 2, country: 'روسيا', group: 'world' },
  { name: 'الهريفنيا الأوكراني', code: 'UAH', decimalPlaces: 2, country: 'أوكرانيا', group: 'world' },
  { name: 'الدولار الكندي', code: 'CAD', symbol: 'C$', decimalPlaces: 2, country: 'كندا', group: 'world' },
  { name: 'الدولار الأسترالي', code: 'AUD', symbol: 'A$', decimalPlaces: 2, country: 'أستراليا', group: 'world' },
  { name: 'الكرونة السويدية', code: 'SEK', decimalPlaces: 2, country: 'السويد', group: 'world' },
  { name: 'الكرونة النرويجية', code: 'NOK', decimalPlaces: 2, country: 'النرويج', group: 'world' },
  { name: 'الكرونة الدنماركية', code: 'DKK', decimalPlaces: 2, country: 'الدنمارك', group: 'world' },
  { name: 'الزلوتي البولندي', code: 'PLN', decimalPlaces: 2, country: 'بولندا', group: 'world' },
  { name: 'التاج التشيكي', code: 'CZK', decimalPlaces: 2, country: 'التشيك', group: 'world' },
  { name: 'الفورنت المجري', code: 'HUF', decimalPlaces: 2, country: 'المجر', group: 'world' },
  { name: 'الليو الروماني', code: 'RON', decimalPlaces: 2, country: 'رومانيا', group: 'world' },
  { name: 'الليف البلغاري', code: 'BGN', decimalPlaces: 2, country: 'بلغاريا', group: 'world' },
  { name: 'المانات الأذربيجاني', code: 'AZN', decimalPlaces: 2, country: 'أذربيجان', group: 'world' },
  { name: 'اللاري الجورجي', code: 'GEL', decimalPlaces: 2, country: 'جورجيا', group: 'world' },
  { name: 'الريال الإيراني', code: 'IRR', decimalPlaces: 0, country: 'إيران', group: 'world' },
  { name: 'الروبية الباكستانية', code: 'PKR', decimalPlaces: 2, country: 'باكستان', group: 'world' },
  { name: 'الروبية الهندية', code: 'INR', symbol: '₹', decimalPlaces: 2, country: 'الهند', group: 'world' },
  { name: 'الرينغيت الماليزي', code: 'MYR', decimalPlaces: 2, country: 'ماليزيا', group: 'world' },
  { name: 'الروبية الإندونيسية', code: 'IDR', decimalPlaces: 2, country: 'إندونيسيا', group: 'world' },
  { name: 'الريال البرازيلي', code: 'BRL', symbol: 'R$', decimalPlaces: 2, country: 'البرازيل', group: 'world' },
  { name: 'البيزو المكسيكي', code: 'MXN', symbol: 'Mex$', decimalPlaces: 2, country: 'المكسيك', group: 'world' },
  { name: 'الراند الجنوب أفريقي', code: 'ZAR', decimalPlaces: 2, country: 'جنوب أفريقيا', group: 'world' },
  { name: 'النايرا النيجيرية', code: 'NGN', decimalPlaces: 2, country: 'نيجيريا', group: 'world' },
  { name: 'الشلن الكيني', code: 'KES', decimalPlaces: 2, country: 'كينيا', group: 'world' },
];

/** القائمة المكتملة بترتيب الاتفاق: مثبّتة ثم عربية ثم علم. */
export const CURRENCY_CATALOG: CatalogCurrency[] = [
  ...PINNED_CURRENCIES,
  ...ARABIC_CURRENCIES,
  ...WORLD_CURRENCIES,
];

/**
 * البحث في الكتالوج (ب5): بأسماء العملة أو الدولة أو الرمز أو المد生化.
 * النتيجة معتقة بترتيب المجموعات (مثبّتة → عربية → علم)، وكل معرّف
 * match يخرج في موقعه ضمن مجموعته.
 */
export function searchCatalogCurrencies(
  query: string,
): CatalogCurrency[] {
  const q = query.trim().toLowerCase();
  if (!q) return CURRENCY_CATALOG;
  return CURRENCY_CATALOG.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.country.toLowerCase().includes(q) ||
      c.code.toLowerCase().includes(q) ||
      (c.symbol ?? '').includes(query.trim()),
  );
}
