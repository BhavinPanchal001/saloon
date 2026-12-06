import React from 'react';

interface PageHeaderProps {
  eyebrow?: string;
  title?: string;
  description?: string;
  action?: React.ReactNode;
}

export function PageHeader({ eyebrow, title, description, action }: PageHeaderProps) {
  return (
    <div className="mb-3 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
      <div>
        {eyebrow ? (
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ui-accent)]">
            {eyebrow}
          </p>
        ) : null}
        {title && <h1 className="text-base md:text-lg font-semibold text-[var(--ui-text)]">{title}</h1>}
        {description && <p className="mt-0.5 max-w-2xl text-xs text-[var(--ui-muted)]">{description}</p>}
      </div>
      {action ? <div className="flex-shrink-0">{action}</div> : null}
    </div>
  );
}
