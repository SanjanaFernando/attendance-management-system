'use client';

import { lazy, Suspense, useCallback, useRef, useState } from 'react';

// The dialog primitives load the first time a confirmation is needed, not with every page.
const ConfirmationDialog = lazy(() => import('./ConfirmationDialogView'));

export interface ConfirmOptions {
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** Red confirm button, for actions that end or remove something. */
  destructive?: boolean;
}

/**
 * An awaitable replacement for `window.confirm`: `if (!(await confirm({...}))) return;`. Render the
 * returned `dialog` element anywhere in the component. Cancel, Esc and clicking outside all resolve
 * `false`. The options are kept after closing so the text doesn't vanish during the exit animation.
 */
export function useConfirmDialog(): [
  confirm: (options: ConfirmOptions) => Promise<boolean>,
  dialog: React.ReactNode,
] {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const [open, setOpen] = useState(false);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const settle = useCallback((ok: boolean) => {
    // Confirming also closes the dialog (onOpenChange(false)); only the first answer counts.
    resolver.current?.(ok);
    resolver.current = null;
    setOpen(false);
  }, []);

  const confirm = useCallback((next: ConfirmOptions) => {
    resolver.current?.(false);
    setOptions(next);
    setOpen(true);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const dialog = options && (
    <Suspense fallback={null}>
      <ConfirmationDialog
        {...options}
        open={open}
        onOpenChange={(next) => {
          if (!next) settle(false);
        }}
        onConfirm={() => settle(true)}
      />
    </Suspense>
  );

  return [confirm, dialog];
}
