import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Timer-safe toast notification hook that prevents stale timeouts from
 * dismissing newer messages prematurely and cleans up on unmount.
 */
export function useToastState(durationMs = 2500): {
  toast: string | null;
  showToast: (msg: string) => void;
  clearToast: () => void;
} {
  const [toast, setToast] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  const clearToast = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback(
    (msg: string) => {
      setToast(msg);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setToast(null);
        timerRef.current = null;
      }, durationMs);
    },
    [durationMs],
  );

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  return { toast, showToast, clearToast };
}

/**
 * Registers Ctrl+S / Cmd+S save shortcut and warns on browser tab unload
 * when a workspace document has unsaved edits.
 */
export function useSaveShortcutAndUnloadGuard(options: {
  isDirty: boolean;
  onSave: () => void;
}): void {
  const onSaveRef = useRef(options.onSave);
  onSaveRef.current = options.onSave;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        onSaveRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!options.isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [options.isDirty]);
}
