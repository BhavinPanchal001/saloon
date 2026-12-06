import { X, LogOut, AlertTriangle, Info } from "lucide-react";

/**
 * Reusable Modal Component
 * Replaces native window.confirm() and window.alert()
 * with styled, accessible modals
 */

export function Modal({
  isOpen,
  onClose,
  title,
  children,
  size = "md",
  showCloseButton = true,
}) {
  if (!isOpen) return null;

  const sizeClasses = {
    sm: "max-w-md",
    md: "max-w-lg",
    lg: "max-w-2xl",
    xl: "max-w-4xl",
    full: "max-w-[90vw]",
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-premium-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? "modal-title" : undefined}
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-navy-900/50 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal Content */}
      <div
        className={`relative w-full ${sizeClasses[size]} max-h-[90vh] overflow-y-auto rounded-2xl border border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-text)] shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        {(title || showCloseButton) && (
          <div className="flex items-center justify-between border-b border-[var(--ui-border)] px-5 py-3.5">
            {title && (
              <h2
                id="modal-title"
                className="text-base font-semibold text-[var(--ui-text)]"
              >
                {title}
              </h2>
            )}
            {showCloseButton && (
              <button
                onClick={onClose}
                className="rounded-lg p-1.5 text-[var(--ui-muted)] hover:bg-[var(--ui-surface-2)] hover:text-[var(--ui-text)] transition-colors"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        {/* Body */}
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

/**
 * Confirmation Modal
 * Styled replacement for window.confirm()
 */
export function ConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title = "Confirm Action",
  message,
  confirmText = "Confirm",
  cancelText = "Cancel",
  variant = "danger", // danger, warning, info
  isLoading = false,
}) {
  const variantStyles = {
    danger: "btn-premium bg-rose-500 text-white hover:bg-rose-600",
    warning: "btn-premium bg-amber-500 text-white hover:bg-amber-600",
    info: "btn-premium-primary",
    neutral: "btn-premium bg-slate-700 text-white hover:bg-slate-800",
    logout: "btn-premium bg-rose-500 text-white hover:bg-rose-600",
  };

  const variantIcons = {
    danger: <AlertTriangle className="h-10 w-10 text-rose-500" />,
    warning: <AlertTriangle className="h-10 w-10 text-amber-500" />,
    info: <Info className="h-10 w-10 text-blue-500" />,
    neutral: <AlertTriangle className="h-10 w-10 text-slate-500" />,
    logout: <LogOut className="h-10 w-10 text-rose-500" />,
  };

  const handleConfirm = async () => {
    await onConfirm();
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} size="sm">
      <div className="space-y-5">
        {variantIcons[variant] && (
          <div className="flex justify-center">
            {variantIcons[variant]}
          </div>
        )}

        {message && (
          <p className="text-center text-sm leading-relaxed text-navy-600">{message}</p>
        )}

        <div className="flex justify-end gap-3 pt-2">
          <button
            onClick={onClose}
            className="btn-premium-outline"
            disabled={isLoading}
          >
            {cancelText}
          </button>
          <button
            onClick={handleConfirm}
            className={variantStyles[variant] ?? "btn-premium bg-slate-700 text-white hover:bg-slate-800"}
            disabled={isLoading}
          >
            {isLoading ? "Processing..." : confirmText}
          </button>
        </div>
      </div>
    </Modal>
  );
}
