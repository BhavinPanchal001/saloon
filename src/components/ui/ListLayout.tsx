import React from "react";
import { Search, X } from "lucide-react";

export interface StatItem {
  label: string;
  value: React.ReactNode;
  tone?: "default" | "accent" | "success" | "warning" | "danger";
}

const toneClasses: Record<NonNullable<StatItem["tone"]>, string> = {
  default: "text-[var(--ui-text)]",
  accent: "text-[var(--ui-accent)]",
  success: "text-emerald-600 dark:text-emerald-400",
  warning: "text-amber-600 dark:text-amber-400",
  danger: "text-rose-600 dark:text-rose-400",
};

export function ListStatsBar({ items }: { items: StatItem[] }) {
  const colsClass =
    items.length === 3
      ? "grid-cols-1 sm:grid-cols-3"
      : items.length === 2
      ? "grid-cols-2"
      : "grid-cols-2 lg:grid-cols-4";

  return (
    <div className={`grid gap-2.5 ${colsClass}`}>
      {items.map((item) => (
        <div
          key={item.label}
          className="glass-card !p-2.5 !px-3.5 flex items-center justify-between gap-2"
        >
          <span className="text-xs font-medium text-[var(--ui-muted)] truncate">
            {item.label}
          </span>
          <span
            className={`text-base font-bold tabular-nums shrink-0 ${
              toneClasses[item.tone || "default"]
            }`}
          >
            {item.value}
          </span>
        </div>
      ))}
    </div>
  );
}

export interface StatusOption {
  value: string;
  label: string;
  count?: number;
}

interface ListFilterBarProps {
  searchValue: string;
  onSearchChange: (val: string) => void;
  searchPlaceholder?: string;
  onClearSearch?: () => void;
  statusOptions?: StatusOption[];
  statusValue?: string;
  onStatusChange?: (val: string) => void;
  rightSlot?: React.ReactNode;
  extraRow?: React.ReactNode;
}

export function ListFilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder = "Search...",
  onClearSearch,
  statusOptions,
  statusValue,
  onStatusChange,
  rightSlot,
  extraRow,
}: ListFilterBarProps) {
  return (
    <div className="glass-card !p-2.5 space-y-2.5">
      <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
        {/* Search Input */}
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-[var(--ui-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            className="w-full rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] pl-9 pr-8 py-1.5 text-xs text-[var(--ui-text)] placeholder:text-[var(--ui-muted)] focus:outline-none focus:border-[var(--ui-accent)]"
          />
          {searchValue && (
            <button
              type="button"
              onClick={() => (onClearSearch ? onClearSearch() : onSearchChange(""))}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-[var(--ui-muted)] hover:text-[var(--ui-text)]"
              title="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Status Pills */}
        {statusOptions && statusOptions.length > 0 && onStatusChange && (
          <div className="flex items-center gap-1 p-0.5 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] overflow-x-auto shrink-0">
            {statusOptions.map((opt) => {
              const active = statusValue === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onStatusChange(opt.value)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? "bg-[var(--ui-surface)] text-[var(--ui-accent)] shadow-sm"
                      : "text-[var(--ui-muted)] hover:text-[var(--ui-text)]"
                  }`}
                >
                  {opt.label}
                  {opt.count !== undefined && (
                    <span className="ml-1 text-[11px] opacity-75 tabular-nums">
                      ({opt.count})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Extra Selects / Date Filters */}
        {rightSlot && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {rightSlot}
          </div>
        )}
      </div>

      {extraRow && (
        <div className="pt-2 border-t border-[var(--ui-border)]">{extraRow}</div>
      )}
    </div>
  );
}
