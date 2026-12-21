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
  /** 2.31.0: الاسم الإنجليزي — إتمام تغطية الإنجليزية بأمر المالك. */
  nameEn: string;
  countryEn: string;
  group: 'pinned' | 'arabic' | 'world';
}

export const PINNED_CURRENCIES: CatalogCurrency[] = [
  {
    name: 'الليرة السورية',
    code: 'SYP',
    symbol: 'ل.س',
    decimalPlaces: 2,
    country: 'سوريا',
    nameEn: 'Syrian pound',
    countryEn: 'Syria',
    group: 'pinned',
  },
  {
    name: 'الدولار الأمريكي',
    code: 'USD',
    symbol: '$',
    decimalPlaces: 2,
    country: 'الولايات المتحدة',
    nameEn: 'United States dollar',
    countryEn: 'United States',
    group: 'pinned',
  },
  {
    name: 'اليورو',
    code: 'EUR',
    symbol: '€',
    decimalPlaces: 2,
    country: 'منطقة اليورو',
    nameEn: 'Euro',
    countryEn: 'Eurozone',
    group: 'pinned',
  },
  {
    name: 'الليرة التركية',
    code: 'TRY',
    symbol: '₺',
    decimalPlaces: 2,
    country: 'تركيا',
    nameEn: 'Turkish lira',
    countryEn: 'Türkiye',
    group: 'pinned',
  },
  {
    name: 'الذهب',
    code: 'XAU',
    decimalPlaces: 2,
    country: 'معدن نفيس',
    nameEn: 'Gold',
    countryEn: 'Precious metal',
    group: 'pinned',
  },
  {
    name: 'الفضة',
    code: 'XAG',
    decimalPlaces: 2,
    country: 'معدن نفيس',
    nameEn: 'Silver',
    countryEn: 'Precious metal',
    group: 'pinned',
  },
];

const ARABIC_CURRENCIES: CatalogCurrency[] = [
{ name: 'الريال السعودي', code: 'SAR', symbol: 'ر.س', decimalPlaces: 2, country: 'السعودية', nameEn: 'Saudi riyal', countryEn: 'Saudi Arabia', group: 'arabic' },
{ name: 'الدرهم الإماراتي', code: 'AED', symbol: 'د.إ', decimalPlaces: 2, country: 'الإمارات', nameEn: 'UAE dirham', countryEn: 'United Arab Emirates', group: 'arabic' },
{ name: 'الدينار الكويتي', code: 'KWD', symbol: 'د.ك', decimalPlaces: 3, country: 'الكويت', nameEn: 'Kuwaiti dinar', countryEn: 'Kuwait', group: 'arabic' },
{ name: 'الريال القطري', code: 'QAR', symbol: 'ر.ق', decimalPlaces: 2, country: 'قطر', nameEn: 'Qatari riyal', countryEn: 'Qatar', group: 'arabic' },
{ name: 'الدينار البحريني', code: 'BHD', symbol: 'د.ب', decimalPlaces: 3, country: 'البحرين', nameEn: 'Bahraini dinar', countryEn: 'Bahrain', group: 'arabic' },
{ name: 'الريال العُماني', code: 'OMR', symbol: 'ر.ع', decimalPlaces: 3, country: 'عُمان', nameEn: 'Omani rial', countryEn: 'Oman', group: 'arabic' },
{ name: 'الدينار الأردني', code: 'JOD', symbol: 'د.أ', decimalPlaces: 3, country: 'الأردن', nameEn: 'Jordanian dinar', countryEn: 'Jordan', group: 'arabic' },
{ name: 'الجنيه المصري', code: 'EGP', symbol: 'ج.م', decimalPlaces: 2, country: 'مصر', nameEn: 'Egyptian pound', countryEn: 'Egypt', group: 'arabic' },
{ name: 'الليرة اللبنانية', code: 'LBP', symbol: 'ل.ل', decimalPlaces: 0, country: 'لبنان', nameEn: 'Lebanese pound', countryEn: 'Lebanon', group: 'arabic' },
{ name: 'الدينار العراقي', code: 'IQD', symbol: 'د.ع', decimalPlaces: 3, country: 'العراق', nameEn: 'Iraqi dinar', countryEn: 'Iraq', group: 'arabic' },
{ name: 'الدينار الليبي', code: 'LYD', symbol: 'د.ل', decimalPlaces: 3, country: 'ليبيا', nameEn: 'Libyan dinar', countryEn: 'Libya', group: 'arabic' },
{ name: 'الدينار الجزائري', code: 'DZD', symbol: 'د.ج', decimalPlaces: 2, country: 'الجزائر', nameEn: 'Algerian dinar', countryEn: 'Algeria', group: 'arabic' },
{ name: 'الدينار التونسي', code: 'TND', symbol: 'د.ت', decimalPlaces: 3, country: 'تونس', nameEn: 'Tunisian dinar', countryEn: 'Tunisia', group: 'arabic' },
{ name: 'الدرهم المغربي', code: 'MAD', symbol: 'د.م', decimalPlaces: 2, country: 'المغرب', nameEn: 'Moroccan dirham', countryEn: 'Morocco', group: 'arabic' },
{ name: 'الريال اليمني', code: 'YER', symbol: 'ر.ي', decimalPlaces: 2, country: 'اليمن', nameEn: 'Yemeni rial', countryEn: 'Yemen', group: 'arabic' },
{ name: 'الجنيه السوداني', code: 'SDG', symbol: 'ج.س', decimalPlaces: 2, country: 'السودان', nameEn: 'Sudanese pound', countryEn: 'Sudan', group: 'arabic' },
{ name: 'الأوقية الموريتانية', code: 'MRU', symbol: 'أ.م', decimalPlaces: 2, country: 'موريتانيا', nameEn: 'Mauritanian ouguiya', countryEn: 'Mauritania', group: 'arabic' },
];

const WORLD_CURRENCIES: CatalogCurrency[] = [
{ name: 'الجنيه الإسترليني', code: 'GBP', symbol: '£', decimalPlaces: 2, country: 'بريطانيا', nameEn: 'Pound sterling', countryEn: 'United Kingdom', group: 'world' },
{ name: 'الفرنك السويسري', code: 'CHF', decimalPlaces: 2, country: 'سويسرا', nameEn: 'Swiss franc', countryEn: 'Switzerland', group: 'world' },
{ name: 'الين الياباني', code: 'JPY', symbol: '¥', decimalPlaces: 0, country: 'اليابان', nameEn: 'Japanese yen', countryEn: 'Japan', group: 'world' },
{ name: 'اليوان الصيني', code: 'CNY', symbol: '¥', decimalPlaces: 2, country: 'الصين', nameEn: 'Chinese yuan', countryEn: 'China', group: 'world' },
{ name: 'الروبل الروسي', code: 'RUB', symbol: '₽', decimalPlaces: 2, country: 'روسيا', nameEn: 'Russian ruble', countryEn: 'Russia', group: 'world' },
{ name: 'الهريفنيا الأوكراني', code: 'UAH', decimalPlaces: 2, country: 'أوكرانيا', nameEn: 'Ukrainian hryvnia', countryEn: 'Ukraine', group: 'world' },
{ name: 'الدولار الكندي', code: 'CAD', symbol: 'C$', decimalPlaces: 2, country: 'كندا', nameEn: 'Canadian dollar', countryEn: 'Canada', group: 'world' },
{ name: 'الدولار الأسترالي', code: 'AUD', symbol: 'A$', decimalPlaces: 2, country: 'أستراليا', nameEn: 'Australian dollar', countryEn: 'Australia', group: 'world' },
{ name: 'الكرونة السويدية', code: 'SEK', decimalPlaces: 2, country: 'السويد', nameEn: 'Swedish krona', countryEn: 'Sweden', group: 'world' },
{ name: 'الكرونة النرويجية', code: 'NOK', decimalPlaces: 2, country: 'النرويج', nameEn: 'Norwegian krone', countryEn: 'Norway', group: 'world' },
{ name: 'الكرونة الدنماركية', code: 'DKK', decimalPlaces: 2, country: 'الدنمارك', nameEn: 'Danish krone', countryEn: 'Denmark', group: 'world' },
{ name: 'الزلوتي البولندي', code: 'PLN', decimalPlaces: 2, country: 'بولندا', nameEn: 'Polish złoty', countryEn: 'Poland', group: 'world' },
{ name: 'التاج التشيكي', code: 'CZK', decimalPlaces: 2, country: 'التشيك', nameEn: 'Czech koruna', countryEn: 'Czechia', group: 'world' },
{ name: 'الفورنت المجري', code: 'HUF', decimalPlaces: 2, country: 'المجر', nameEn: 'Hungarian forint', countryEn: 'Hungary', group: 'world' },
{ name: 'الليو الروماني', code: 'RON', decimalPlaces: 2, country: 'رومانيا', nameEn: 'Romanian leu', countryEn: 'Romania', group: 'world' },
{ name: 'الليف البلغاري', code: 'BGN', decimalPlaces: 2, country: 'بلغاريا', nameEn: 'Bulgarian lev', countryEn: 'Bulgaria', group: 'world' },
{ name: 'المانات الأذربيجاني', code: 'AZN', decimalPlaces: 2, country: 'أذربيجان', nameEn: 'Azerbaijani manat', countryEn: 'Azerbaijan', group: 'world' },
{ name: 'اللاري الجورجي', code: 'GEL', decimalPlaces: 2, country: 'جورجيا', nameEn: 'Georgian lari', countryEn: 'Georgia', group: 'world' },
{ name: 'الريال الإيراني', code: 'IRR', decimalPlaces: 0, country: 'إيران', nameEn: 'Iranian rial', countryEn: 'Iran', group: 'world' },
{ name: 'الروبية الباكستانية', code: 'PKR', decimalPlaces: 2, country: 'باكستان', nameEn: 'Pakistani rupee', countryEn: 'Pakistan', group: 'world' },
{ name: 'الروبية الهندية', code: 'INR', symbol: '₹', decimalPlaces: 2, country: 'الهند', nameEn: 'Indian rupee', countryEn: 'India', group: 'world' },
{ name: 'الرينغيت الماليزي', code: 'MYR', decimalPlaces: 2, country: 'ماليزيا', nameEn: 'Malaysian ringgit', countryEn: 'Malaysia', group: 'world' },
{ name: 'الروبية الإندونيسية', code: 'IDR', decimalPlaces: 2, country: 'إندونيسيا', nameEn: 'Indonesian rupiah', countryEn: 'Indonesia', group: 'world' },
{ name: 'الريال البرازيلي', code: 'BRL', symbol: 'R$', decimalPlaces: 2, country: 'البرازيل', nameEn: 'Brazilian real', countryEn: 'Brazil', group: 'world' },
{ name: 'البيزو المكسيكي', code: 'MXN', symbol: 'Mex$', decimalPlaces: 2, country: 'المكسيك', nameEn: 'Mexican peso', countryEn: 'Mexico', group: 'world' },
{ name: 'الراند الجنوب أفريقي', code: 'ZAR', decimalPlaces: 2, country: 'جنوب أفريقيا', nameEn: 'South African rand', countryEn: 'South Africa', group: 'world' },
{ name: 'النايرا النيجيرية', code: 'NGN', decimalPlaces: 2, country: 'نيجيريا', nameEn: 'Nigerian naira', countryEn: 'Nigeria', group: 'world' },
{ name: 'الشلن الكيني', code: 'KES', decimalPlaces: 2, country: 'كينيا', nameEn: 'Kenyan shilling', countryEn: 'Kenya', group: 'world' },
];

/** القائمة المكتملة بترتيب الاتفاق: مثبّتة ثم عربية ثم علم. */
export const CURRENCY_CATALOG: CatalogCurrency[] = [
  ...PINNED_CURRENCIES,
  ...ARABIC_CURRENCIES,
  ...WORLD_CURRENCIES,
];

/**
 * البحث في الكتالوج (ب5): بأسماء العملة أو الدولة أو الرمز أو المدبية.
 * النتيجة معتقة بترتيب المجموعات (مثبتة → عربية → عالم)، وكل معرّف
 * match يخرج في موقعه ضمن مجموعته.
 *
 * 2.31.0: البحث يقبل الاسمين العربي والإنجليزي معاً مهما كانت لغة
 * الواجهة — يبحث المستخدم بما يعرفه لا بلسان الواجهة.
 */
export function searchCatalogCurrencies(
  query: string,
  _lang?: 'ar' | 'en',
): CatalogCurrency[] {
  const q = query.trim().toLowerCase();
  if (!q) return CURRENCY_CATALOG;
  return CURRENCY_CATALOG.filter(
    (c) =>
      c.name.toLowerCase().includes(q) ||
      c.nameEn.toLowerCase().includes(q) ||
      c.country.toLowerCase().includes(q) ||
      c.countryEn.toLowerCase().includes(q) ||
      c.code.toLowerCase().includes(q) ||
      (c.symbol ?? '').includes(query.trim()),
  );
}
