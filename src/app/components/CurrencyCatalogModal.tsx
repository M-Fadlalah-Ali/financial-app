import { useEffect, useMemo, useState } from 'react';
import {
  searchCatalogCurrencies,
  type CatalogCurrency,
} from '../../domain/currencyCatalog';
import { useLanguage, useT } from '../i18n';
import { Modal } from './Modal';
import '../styles/onboarding.css';

interface Props {
  open: boolean;
  /** عنوان النافذة: يختلف باسم السياق (العملة الأساسية في الترحيب). */
  title: string;
  onPick: (currency: CatalogCurrency) => void;
  onClose: () => void;
}

/**
 * قائمة العملات الجاهزة (2.30.0 — بأمر المالك: «شاشة الترحيب فيها قائمة
 * للعملات، أريد مشاركتها مع شاشة إضافة عملة جديدة»): بحث باسم العملة أو
 * الدولة أو الرمز، والنتائج مجمّعة (الأكثر استعمالاً، العملات العربية،
 * دول أخرى) ما لم يكتب المستخدم بحثاً فيصير عنوانها «نتائج البحث».
 *
 * المكوّن هو القائمة نفسها؛ الزر الذي يفتحها يبقى في كل شاشة لأن نصّه
 * يختلف باختلاف السياق (الترحيب يعرض العملة المختارة، ونافذة العملة
 * تدعو إلى الاختيار). أسماء الأصناف onb-* باقية كما كانت في الترحيب:
 * الأنماط في onboarding.css وفحوص المتصفح تعتمد عليها.
 *
 * 2.31.0 (بأمر المالك: «عالج أسماء العملات بالإنكليزية» ضمن إتمام تغطية
 * الإنجليزية): الاسم والدولة المعروضان يتبعان لغة الواجهة — العربية
 * بالعربية والإنجليزية بالإنجليزية — والبحث يقبل الاسمين معاً وأياً كان
 * بلسان الواجهة. الرمز (code) بلا ترجمة كما كان.
 */
export function CurrencyCatalogModal({ open, title, onPick, onClose }: Props) {
  const t = useT();
  const lang = useLanguage();
  const [query, setQuery] = useState('');

  // تُفتح القائمة من جديدة نظيفة: البحث السابق لا يعود
  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const results = useMemo(
    () => searchCatalogCurrencies(query, lang),
    [query, lang],
  );

  const nameOf = (c: CatalogCurrency): string =>
    lang === 'en' ? c.nameEn : c.name;

  const groupTitles = (key: CatalogCurrency['group']): string => ({
    pinned: t('common.mostUsed'),
    arabic: t('currency.arabicOnes'),
    world: t('tx.otherCountries'),
  })[key];

  const grouped =
    query.trim() === ''
      ? [
          { title: groupTitles('pinned'), list: results.filter((c) => c.group === 'pinned') },
          { title: groupTitles('arabic'), list: results.filter((c) => c.group === 'arabic') },
          { title: groupTitles('world'), list: results.filter((c) => c.group === 'world') },
        ]
      : [{ title: t('search.results'), list: results }];

  return (
    <Modal open={open} onClose={onClose} title={title}>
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
                <div className="onb-currency-group-title">{g.title}</div>
                {g.list.map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    className="onb-currency-row"
                    onClick={() => onPick(c)}
                  >
                    <span className="onb-currency-name">{nameOf(c)}</span>
                    <span className="onb-currency-code">{c.code}</span>
                  </button>
                ))}
              </div>
            ),
          )}
          {results.length === 0 && (
            <div className="onb-currency-empty">{t('search.noMatchingDot')}</div>
          )}
        </div>
      </div>
      <div className="modal-footer">
        <button type="button" className="modal-btn secondary" onClick={onClose}>
          {t('common.cancel')}
        </button>
      </div>
    </Modal>
  );
}
