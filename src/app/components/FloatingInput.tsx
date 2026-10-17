interface Props {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
}

export function FloatingInput({
  id,
  label,
  value,
  onChange,
  type = 'text',
}: Props) {
  return (
    <div className="floating-input">
      <input
        id={id}
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder=" "
        autoComplete="off"
      />
      <label htmlFor={id}>{label}</label>
    </div>
  );
}