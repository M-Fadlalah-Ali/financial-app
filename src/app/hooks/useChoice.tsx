import { useCallback, useRef, useState } from 'react';
import { ChoiceDialog, type ChoiceOption } from '../components/ChoiceDialog';

export interface ChoiceOptions {
  message?: string;
  options: ChoiceOption[];
  cancelLabel?: string;
}

export function useChoice() {
  const [state, setState] = useState<{ options: ChoiceOptions | null }>({
    options: null,
  });
  const resolveRef = useRef<((value: string | null) => void) | null>(null);

  const choose = useCallback((options: ChoiceOptions) => {
    return new Promise<string | null>((resolve) => {
      resolveRef.current = resolve;
      setState({ options });
    });
  }, []);

  const handleChoose = useCallback((value: string) => {
    const r = resolveRef.current;
    resolveRef.current = null;
    setState({ options: null });
    r?.(value);
  }, []);

  const handleCancel = useCallback(() => {
    const r = resolveRef.current;
    resolveRef.current = null;
    setState({ options: null });
    r?.(null);
  }, []);

  const choiceElement = state.options ? (
    <ChoiceDialog
      open={true}
      message={state.options.message}
      options={state.options.options}
      cancelLabel={state.options.cancelLabel}
      onChoose={handleChoose}
      onCancel={handleCancel}
    />
  ) : null;

  return { choose, choiceElement };
}