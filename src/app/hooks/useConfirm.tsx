import { useCallback, useRef, useState } from 'react';
import { ConfirmDialog } from '../components/ConfirmDialog';

export interface ConfirmOptions {
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export function useConfirm() {
  const [state, setState] = useState<{ options: ConfirmOptions | null }>({
    options: null,
  });
  const resolveRef = useRef<((value: boolean) => void) | null>(null);

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      resolveRef.current = resolve;
      setState({ options });
    });
  }, []);

  const handleConfirm = useCallback(() => {
    const r = resolveRef.current;
    resolveRef.current = null;
    setState({ options: null });
    r?.(true);
  }, []);

  const handleCancel = useCallback(() => {
    const r = resolveRef.current;
    resolveRef.current = null;
    setState({ options: null });
    r?.(false);
  }, []);

  const confirmElement = state.options ? (
    <ConfirmDialog
      open={true}
      message={state.options.message}
      confirmLabel={state.options.confirmLabel}
      cancelLabel={state.options.cancelLabel}
      danger={state.options.danger}
      onConfirm={handleConfirm}
      onCancel={handleCancel}
    />
  ) : null;

  return { confirm, confirmElement };
}