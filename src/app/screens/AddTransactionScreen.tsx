interface Props {
  onBack?: () => void;
}

export function AddTransactionScreen({ onBack }: Props) {
  return (
    <div className="main-screen">
      <div className="main-topbar">
        <button type="button" onClick={onBack}>
          → رجوع
        </button>
      </div>
      <div className="main-body">
        <p>تسجيل حركة — قيد البناء.</p>
      </div>
    </div>
  );
}