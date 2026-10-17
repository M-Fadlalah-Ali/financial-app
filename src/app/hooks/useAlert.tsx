import { useCallback, useRef, useState } from 'react';
import { AlertDialog } from '../components/AlertDialog';

export interface AlertOptions {
  message: string;
  confirmLabel?: string;
}

export function useAlert() {
  const [state, setState] = useState<{ options: AlertOptions | null }>({
    options: null,
  });
  const resolveRef = useRef<(() => void) | null>(null);

  const alert = useCallback((options: AlertOptions) => {
    return new Promise<void>((resolve) => {
      resolveRef.current = resolve;
      setState({ options });
    });
  }, []);

  const handleConfirm = useCallback(() => {
    const r = resolveRef.current;
    resolveRef.current = null;
    setState({ options: null });
    r?.();
  }, []);

  const alertElement = state.options ? (
    <AlertDialog
      open={true}
      message={state.options.message}
      confirmLabel={state.options.confirmLabel}
      onConfirm={handleConfirm}
    />
  ) : null;

  return { alert, alertElement };
}