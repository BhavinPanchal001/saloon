import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AlertTriangle, X } from "lucide-react";

const ConfirmContext = createContext(null);

export function ConfirmProvider({ children }) {
  const [request, setRequest] = useState(null);
  const pending = useRef(null);
  const cancelRef = useRef(null);
  const previousFocus = useRef(null);
  const confirm = useCallback((message, options = {}) => new Promise((resolve) => {
    if (pending.current) { resolve(false); return; }
    previousFocus.current = document.activeElement;
    pending.current = resolve;
    setRequest({ message, ...options });
  }), []);
  const finish = useCallback((result) => {
    const resolve = pending.current;
    pending.current = null;
    setRequest(null);
    resolve?.(result);
    previousFocus.current?.focus?.();
  }, []);
  useEffect(() => {
    if (!request) return;
    cancelRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === "Escape") { event.preventDefault(); finish(false); }
      if (event.key === "Tab") {
        const buttons = event.currentTarget.querySelectorAll('[data-confirm-dialog] button:not(:disabled)');
        if (!buttons.length) return;
        const first = buttons[0], last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [request, finish]);
  useEffect(() => () => { pending.current?.(false); pending.current = null; }, []);
  return <ConfirmContext.Provider value={confirm}>{children}{request && <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="confirm-action-title" aria-describedby="confirm-action-message" data-confirm-dialog>
    <div className="absolute inset-0 bg-slate-950/50" onClick={() => finish(false)} />
    <div className="relative w-full max-w-md rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-text)] shadow-2xl">
      <div className="flex items-center justify-between border-b border-[var(--ui-border)] px-5 py-3.5"><h2 id="confirm-action-title" className="text-base font-semibold">{request.title || "Confirm deletion"}</h2><button type="button" onClick={() => finish(false)} className="rounded-lg p-1.5 text-[var(--ui-muted)] hover:bg-[var(--ui-surface-2)]" aria-label="Close"><X size={16} /></button></div>
      <div className="p-5"><div className="flex items-start gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300"><AlertTriangle size={18} /></span><p id="confirm-action-message" className="pt-1 text-sm leading-relaxed text-[var(--ui-muted)]">{request.message}</p></div><div className="mt-6 flex justify-end gap-2"><button ref={cancelRef} type="button" className="btn-premium-outline" onClick={() => finish(false)}>Cancel</button><button type="button" className="btn-premium bg-rose-600 text-white hover:bg-rose-700" onClick={() => finish(true)}>{request.confirmText || "Delete"}</button></div></div>
    </div>
  </div>}</ConfirmContext.Provider>;
}

export function useConfirm() {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error("useConfirm must be used inside ConfirmProvider");
  return confirm;
}
