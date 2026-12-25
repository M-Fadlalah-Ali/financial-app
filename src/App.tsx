import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { MainScreen } from './app/screens/MainScreen';
import { SettingsScreen } from './app/screens/SettingsScreen';
import { DebtsScreen } from './app/screens/DebtsScreen';
import { DebtDetailsScreen } from './app/screens/DebtDetailsScreen';
import { PlansScreen } from './app/screens/PlansScreen';
import { PlanDetailsScreen } from './app/screens/PlanDetailsScreen';
import {
  ReportsScreen,
  type ReportKind,
} from './app/screens/ReportsScreen';
import { IncomeExpenseReportScreen } from './app/screens/IncomeExpenseReportScreen';
import { WalletMovementReportScreen } from './app/screens/WalletMovementReportScreen';
import { TransfersReportScreen } from './app/screens/TransfersReportScreen';
import { DebtsReportScreen } from './app/screens/DebtsReportScreen';
import { EventLogScreen } from './app/screens/EventLogScreen';
import { RecurringScreen } from './app/screens/RecurringScreen';
import { NotificationsScreen } from './app/screens/NotificationsScreen';
import { NotifDrawer } from './app/components/NotifDrawer';
import { WalletsOverviewScreen } from './app/screens/WalletsOverviewScreen';
import { BudgetScreen } from './app/screens/BudgetScreen';
import { SearchScreen } from './app/screens/SearchScreen';
import { TransactionDialog } from './app/components/TransactionDialog';
import { DebtDialog } from './app/components/DebtDialog';
import { PlanDialog } from './app/components/PlanDialog';
import { ThemeApplier } from './app/components/ThemeApplier';
import { LanguageApplier } from './app/components/LanguageApplier';
import { UpdateBanner } from './app/components/UpdateBanner';
import { useLanguage, useT } from './app/i18n';
import { OnboardingScreen } from './app/screens/OnboardingScreen';
import { LockScreen } from './app/screens/LockScreen';
import { isOnboardingDone } from './services/onboardingService';
import { isAppLockEnabled } from './services/appLockService';
import { setLanguage } from './services/settingsService';
import { todayISO } from './app/utils/date';
import { bootstrapDebtReminders } from './services/debtReminderService';
import type { BottomBarTab } from './app/components/BottomBar';
import { exitApp, useBackFallback } from './app/native/backButton';
import './app/styles/native.css';

type Screen =
  | { kind: 'main' }
  | { kind: 'settings' }
  | { kind: 'walletsOverview' }
  | { kind: 'budget' }
  | { kind: 'search' }
  | { kind: 'debts' }
  | { kind: 'debtDetails'; debtId: number; from?: 'debts' | 'search' | 'notifications' }
  | { kind: 'plans' }
  | { kind: 'planDetails'; planId: number; from?: 'plans' | 'search' | 'notifications' }
  | { kind: 'reports' }
  | { kind: 'report'; reportKind: ReportKind }
  | { kind: 'eventLog' }
  | { kind: 'recurring' }
  | { kind: 'notifications' };

/**
 * الشاشة الأب لكل شاشة، مطابقة تماماً لدوال onBack المستعملة في العرض.
 * تُستعمل لزر الرجوع في أندرويد. `null` تعني أننا في الجذر (الشاشة الرئيسية).
 * تفاصيل الخطة/الدين المفتوحة من البحث تعود إلى البحث لا إلى القائمة (2.11.0 §4.2).
 */
function parentOf(screen: Screen): Screen | null {
  switch (screen.kind) {
    case 'main':
      return null;
    case 'debtDetails':
      if (screen.from === 'search') return { kind: 'search' };
      if (screen.from === 'notifications') return { kind: 'notifications' };
      return { kind: 'debts' };
    case 'planDetails':
      if (screen.from === 'search') return { kind: 'search' };
      if (screen.from === 'notifications') return { kind: 'notifications' };
      return { kind: 'plans' };
    case 'report':
      return { kind: 'reports' };
    case 'recurring':
      return { kind: 'eventLog' };
    default:
      return { kind: 'main' };
  }
}

/** مهلة الخروج بضغطتين متتاليتين على زر الرجوع. */
const EXIT_CONFIRM_MS = 2000;

export function App() {
  const [screen, setScreen] = useState<Screen>({ kind: 'main' });
  const [txOpen, setTxOpen] = useState(false);
  const [debtDialogOpen, setDebtDialogOpen] = useState(false);
  const [planDialogOpen, setPlanDialogOpen] = useState(false);
  const [exitHint, setExitHint] = useState(false);
  // التوطين: اللغة تحدد اتجاه الشجرة وأرقام العرض، وتغييرها يعيد تركيب
  // الشجرة (key) فتُصاغ كل الأسطح بالسياسة الجديدة.
  const language = useLanguage();
  const t = useT();
  // ب5: shashwa الدخول الأولى — null = جارٍ الفحص، false = يلزم الإعداد.
  const [onboardingDone, setOnboardingDone] = useState<boolean | null>(
    null,
  );
  // قفل التطبيق (مغلق ع1 — 02_ui_spec_2.8.0 §3.4): null = جارٍ الفحص،
  // true = القفل مفعّل وتُعرض بوابة القفل قبل أي محتوى.
  const [lockRequired, setLockRequired] = useState<boolean | null>(null);
  const [unlocked, setUnlocked] = useState(false);

  useEffect(() => {
    let alive = true;
    void isAppLockEnabled().then((enabled) => {
      if (alive) setLockRequired(enabled);
    });
    return () => {
      alive = false;
    };
  }, []);

  // أعد القفل بعد 30 ثانية في الخلفية (المهلة تحمي منتقي الملفات والمشاركة).
  useEffect(() => {
    let hiddenAt: number | null = null;
    const onVisibility = () => {
      if (document.hidden) {
        hiddenAt = Date.now();
        return;
      }
      if (hiddenAt === null || Date.now() - hiddenAt < 30_000) return;
      void isAppLockEnabled().then((enabled) => {
        setLockRequired(enabled);
        if (enabled) setUnlocked(false);
      });
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  useEffect(() => {
    let alive = true;
    void isOnboardingDone().then((done) => {
      if (!alive) return;
      setOnboardingDone(done);
      // 2.31.0 (بأمر المالك: «أوافق على عرضك»): أول تشغيل فقط — يبدأ
      // الترحيب بلغة الجهاز إن كانت إنجليزية، وبالعربية في كل حالة أخرى.
      // بعد الضغط الأول تصبح للغة المحفوظة قُدْمة؛ وحفظ صريح من المستخدم
      // (صف اللغة أو الإعدادات) يظل هو الحكم. لا يُكتب شيء في القاعدة
      // إلا إذا اختلف الافتراضي الجديد عن المحفوظ غيابه.
      if (done === false) {
        const deviceLang = navigator.language?.toLowerCase() ?? '';
        if (deviceLang.startsWith('en')) void setLanguage('en');
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  // 2.21.0 §9.4 — فحص تذكير الديون اليومي عند الإقلاع: نهاضي صامت
  // بلا إسقاط، والفحص عديم الازدواج بترخيصه اليومي الداخلي.
  useEffect(() => {
    void bootstrapDebtReminders(todayISO());
  }, []);

  // ملاحظة 2.18.0: التمويل الآلي للقواعد المتكررة عند الإقلاع أُزيل
  // بقرار المالك — القاعدة المستحقة تُعرض في ركن التنبيهات لقراءتها
  // وتسجيلها بضغطة، ولا يُدرج شيء بصمت.

  const screenRef = useRef(screen);
  screenRef.current = screen;
  const lastBackAtRef = useRef(0);
  const exitHintTimerRef = useRef<number | undefined>(undefined);

  // الموجة 4 (2.28.0): درج التنبيهات في الشاشة الرئيسية — يفتحه الجرس
  // بدل الانتقال إلى الشاشة الكاملة (التي تبقى خلف «عرض الكل» في الدرج).
  const [notifDrawerOpen, setNotifDrawerOpen] = useState(false);
  const notifDrawerOpenRef = useRef(notifDrawerOpen);
  notifDrawerOpenRef.current = notifDrawerOpen;

  const handleBack = useCallback(() => {
    // د2: زر الرجوع يغلق الدرج أولاً — وما دام مفتوحاً لا يخرج من التطبيق.
    if (notifDrawerOpenRef.current) {
      setNotifDrawerOpen(false);
      return;
    }
    const parent = parentOf(screenRef.current);
    if (parent) {
      setScreen(parent);
      return;
    }

    const now = Date.now();
    if (now - lastBackAtRef.current < EXIT_CONFIRM_MS) {
      lastBackAtRef.current = 0;
      window.clearTimeout(exitHintTimerRef.current);
      setExitHint(false);
      void exitApp();
      return;
    }

    lastBackAtRef.current = now;
    setExitHint(true);
    window.clearTimeout(exitHintTimerRef.current);
    exitHintTimerRef.current = window.setTimeout(
      () => setExitHint(false),
      EXIT_CONFIRM_MS,
    );
  }, []);

  useBackFallback(handleBack);

  const handleNavigate = (tab: BottomBarTab) => {
    switch (tab) {
      case 'budget':
        setScreen({ kind: 'budget' });
        return;
      case 'debts':
        setScreen({ kind: 'debts' });
        return;
      case 'plans':
        setScreen({ kind: 'plans' });
        return;
      case 'reports':
        setScreen({ kind: 'reports' });
        return;
    }
  };

  const goHome = () => setScreen({ kind: 'main' });

  const handleOpenDebtDetails = (debtId: number) => {
    if (debtId === -1) {
      setDebtDialogOpen(true);
      return;
    }
    setScreen({ kind: 'debtDetails', debtId });
  };

  const handleOpenPlanDetails = (planId: number) => {
    if (planId === -1) {
      setPlanDialogOpen(true);
      return;
    }
    setScreen({ kind: 'planDetails', planId });
  };

  let content;
  if (onboardingDone === false) {
    content = <OnboardingScreen onDone={() => setOnboardingDone(true)} />;
  } else
    switch (screen.kind) {
    case 'main':
      content = (
        <MainScreen
          onNavigate={handleNavigate}
          onOpenEventLog={() => setScreen({ kind: 'eventLog' })}
          onOpenWallets={() => setScreen({ kind: 'walletsOverview' })}
          onOpenSettings={() => setScreen({ kind: 'settings' })}
          onOpenSearch={() => setScreen({ kind: 'search' })}
          onOpenAdd={() => setTxOpen(true)}
          // الموجة 4: الجرس يفتح الدرج — والشاشة الكاملة خلف «عرض الكل».
          onOpenNotifications={() => setNotifDrawerOpen(true)}
        />
      );
      break;
    case 'budget':
      content = <BudgetScreen onBack={goHome} />;
      break;
    case 'search':
      content = (
        <SearchScreen
          onBack={goHome}
          onOpenPlan={(planId) =>
            setScreen({ kind: 'planDetails', planId, from: 'search' })
          }
          onOpenDebt={(debtId) =>
            setScreen({ kind: 'debtDetails', debtId, from: 'search' })
          }
        />
      );
      break;
    case 'settings':
      content = <SettingsScreen onBack={goHome} />;
      break;
    case 'walletsOverview':
      content = <WalletsOverviewScreen onBack={goHome} />;
      break;
    case 'debts':
      content = (
        <DebtsScreen
          onBack={goHome}
          onOpenDebtDetails={handleOpenDebtDetails}
        />
      );
      break;
    case 'debtDetails':
      content = (
        <DebtDetailsScreen
          debtId={screen.debtId}
          onBack={() =>
            setScreen(
              screen.from === 'search'
                ? { kind: 'search' }
                : screen.from === 'notifications'
                  ? { kind: 'notifications' }
                  : { kind: 'debts' },
            )
          }
        />
      );
      break;
    case 'plans':
      content = (
        <PlansScreen
          onBack={goHome}
          onOpenPlanDetails={handleOpenPlanDetails}
        />
      );
      break;
    case 'planDetails':
      content = (
        <PlanDetailsScreen
          planId={screen.planId}
          onBack={() =>
            setScreen(
              screen.from === 'search'
                ? { kind: 'search' }
                : screen.from === 'notifications'
                  ? { kind: 'notifications' }
                  : { kind: 'plans' },
            )
          }
        />
      );
      break;
    case 'reports':
      content = (
        <ReportsScreen
          onBack={goHome}
          onOpenReport={(k) =>
            setScreen({ kind: 'report', reportKind: k })
          }
        />
      );
      break;
    case 'report':
      if (screen.reportKind === 'incomeExpense') {
        content = (
          <IncomeExpenseReportScreen
            onBack={() => setScreen({ kind: 'reports' })}
          />
        );
      } else if (screen.reportKind === 'walletMovement') {
        content = (
          <WalletMovementReportScreen
            onBack={() => setScreen({ kind: 'reports' })}
          />
        );
      } else if (screen.reportKind === 'transfers') {
        content = (
          <TransfersReportScreen
            onBack={() => setScreen({ kind: 'reports' })}
          />
        );
      } else if (screen.reportKind === 'debts') {
        content = (
          <DebtsReportScreen
            onBack={() => setScreen({ kind: 'reports' })}
          />
        );
      }
      break;
    case 'eventLog':
      content = (
        <EventLogScreen
          onBack={goHome}
          onOpenRecurring={() => setScreen({ kind: 'recurring' })}
        />
      );
      break;
    case 'recurring':
      content = (
        <RecurringScreen
          onBack={() => setScreen({ kind: 'eventLog' })}
        />
      );
      break;
    case 'notifications':
      content = (
        <NotificationsScreen
          onBack={goHome}
          onOpenRecurring={() => setScreen({ kind: 'recurring' })}
          onOpenDebt={(debtId) =>
            setScreen({ kind: 'debtDetails', debtId, from: 'notifications' })
          }
          onOpenPlan={(planId) =>
            setScreen({ kind: 'planDetails', planId, from: 'notifications' })
          }
        />
      );
      break;
  }

  return (
    <>
      <ThemeApplier />
      <LanguageApplier />
      {/* R3 (2.23.0): لافتة تحديث عند توفر نسخة جديدة — تُعرض فوق
          كل المحتوى (وتحت النوافذ) بلا إشارة لا تُرسَم شيئاً.
          2.25.0: في الرئيسية تنزل تحت الشريط العلوي كي لا تحجب
          مداخله (الإعدادات والتنبيهات والبحث). */}
      <UpdateBanner
        belowTopBar={screen.kind === 'main' && onboardingDone !== false}
      />
      {/* بوابة القفل (مغلق ع1): قبل أي محتوى — لا شاشات ولا حوارات.
          الإعداد الأول لا يمرّ من هنا (لا بيانات تُقفل قبل وجودها). */}
      {lockRequired === true && !unlocked && (
        <LockScreen onUnlock={() => setUnlocked(true)} />
      )}
      {(lockRequired === false || unlocked) && (
        <Fragment key={language}>
          {onboardingDone === null
            ? null
            : onboardingDone === false
              ? <OnboardingScreen onDone={() => setOnboardingDone(true)} />
              : content}
          {exitHint && (
            <div className="exit-hint" role="status">
              {t('common.exitHint')}
            </div>
          )}
          {/* الموجة 4: الدرج فوق الشاشة الرئيسية وتحت النوافذ، مع طبقة
              خلفية شفافة تُغلق بالضغط عليها (د2). يُركَّب شرطياً كالحوارات
              (د3) فلا استعلامات حية وهو مغلق. */}
          {notifDrawerOpen && screen.kind === 'main' && onboardingDone === true && (
            <>
              <div
                className="notif-drawer-backdrop"
                aria-hidden="true"
                onClick={() => setNotifDrawerOpen(false)}
              />
              <NotifDrawer
                onClose={() => setNotifDrawerOpen(false)}
                onOpenAll={() => {
                  setNotifDrawerOpen(false);
                  setScreen({ kind: 'notifications' });
                }}
                onOpenRecurring={() => {
                  setNotifDrawerOpen(false);
                  setScreen({ kind: 'recurring' });
                }}
                onOpenDebt={(debtId) => {
                  setNotifDrawerOpen(false);
                  setScreen({
                    kind: 'debtDetails',
                    debtId,
                    from: 'notifications',
                  });
                }}
                onOpenPlan={(planId) => {
                  setNotifDrawerOpen(false);
                  setScreen({
                    kind: 'planDetails',
                    planId,
                    from: 'notifications',
                  });
                }}
                onOpenSettings={() => {
                  setNotifDrawerOpen(false);
                  setScreen({ kind: 'settings' });
                }}
              />
            </>
          )}
          {/* د3: تركيب شرطي — حوار مغلق لا يشغّل استعلاماته الحيّة */}
          {txOpen && (
            <TransactionDialog open onClose={() => setTxOpen(false)} />
          )}
          {debtDialogOpen && (
            <DebtDialog
              open
              debt={null}
              onClose={() => setDebtDialogOpen(false)}
            />
          )}
          {planDialogOpen && (
            <PlanDialog
              open
              onClose={() => setPlanDialogOpen(false)}
            />
          )}
        </Fragment>
      )}
    </>
  );
}