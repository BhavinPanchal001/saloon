import React from 'react';
import ContractDocuments from './ContractDocuments';
import { formatCurrency } from '../../../utils/format';

const show = (value: any) => (value === undefined || value === null || value === '' ? 'Not configured' : String(value));

const Facts = ({ fields }: { fields: [string, any][] }) => (
  <dl className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
    {fields.map(([label, value]) => (
      <div key={label} className="min-w-0">
        <dt className="text-[11px] text-[var(--ui-muted)] mb-0.5">{label}</dt>
        <dd className="text-xs font-semibold text-[var(--ui-text)] break-words">{show(value)}</dd>
      </div>
    ))}
  </dl>
);

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="glass-card space-y-3">
    <h3 className="text-xs font-semibold text-[var(--ui-text)] pb-2 border-b border-[var(--ui-border)]">{title}</h3>
    {children}
  </section>
);

export function ContractDetailsContent({ contract }: { contract: any }) {
  const leaves = contract.leaveAllocations || [];
  const holidays = contract.holidays || [];
  const days = contract.operationalDays || [];
  const salaryComponents = contract.salaryComponents || [];
  return (
    <div className="flex min-w-0 flex-col gap-3.5">
      <Section title="Documents">
        <ContractDocuments key={contract.id} contract={contract} />
      </Section>

      <Section title="Contract Information">
        <Facts
          fields={[
            ['Contract', contract.title],
            ['Previous Contract ID', contract.previousContractId || 'Original contract'],
            ['Version', contract.currentVersion],
            ['Contract Code', contract.code],
            ['Status', contract.effectiveStatus || contract.status],
            ['Contract Type', contract.typeName],
            ['Start Date', contract.startDate],
            ['End Date', contract.endDate || 'Ongoing'],
            ['Probation Period', contract.probationPeriodMonths == null ? null : `${contract.probationPeriodMonths} months`],
            ['Notice Period', contract.noticePeriodDays == null ? null : `${contract.noticePeriodDays} days`],
          ]}
        />
      </Section>

      <Section title="Salary Details">
        {salaryComponents.length ? (
          <div className="overflow-hidden rounded-xl border border-[var(--ui-border)] bg-[var(--ui-surface-2)]">
            {salaryComponents.map((component: any, index: number) => (
              <div
                key={component.id || component.code || index}
                className="flex items-center justify-between gap-4 border-b border-[var(--ui-border)] px-3.5 py-2.5 last:border-0"
              >
                <div>
                  <p className="text-xs font-semibold text-[var(--ui-text)]">{component.name}</p>
                  <p className="mt-0.5 text-xs text-[var(--ui-muted)]">
                    {component.type === 'earning' ? 'Earning' : 'Deduction'} /{' '}
                    {component.calculationType === 'percentage' ? 'Percentage' : 'Fixed monthly'}
                  </p>
                </div>
                <span className="text-xs font-semibold tabular-nums text-[var(--ui-text)]">
                  {component.calculationType === 'percentage'
                    ? `${component.amount}%`
                    : formatCurrency(component.amount)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-[var(--ui-muted)]">No salary components were saved for this contract.</p>
        )}
        {salaryComponents.length > 0 && (
          <p className="mt-2.5 text-xs text-[var(--ui-muted)]">
            These are the saved contract terms. Payroll amounts depend on attendance, proration and salary settings.
          </p>
        )}
      </Section>

      <Section title="Work Schedule">
        <Facts
          fields={[
            ['Operational Shift', contract.shiftName],
            ['Shift Hours', contract.shiftStartTime && contract.shiftEndTime ? `${contract.shiftStartTime} – ${contract.shiftEndTime}` : null],
            ['Work Week', contract.workWeekName],
            ['Working Days', days.length ? days.join(', ') : null],
            ['Weekly Off', contract.workWeekId && days.length ? (contract.weeklyOffPattern?.join(', ') || 'None') : null],
          ]}
        />
      </Section>

      <Section title="Leave & Holiday Configuration">
        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <h4 className="text-xs font-semibold text-[var(--ui-text)] mb-2">Leave Types ({leaves.length})</h4>
            {leaves.length ? (
              <ul className="space-y-1.5">
                {leaves.map((leave: any) => (
                  <li key={leave.id} className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] p-2.5">
                    <div className="text-xs font-semibold text-[var(--ui-text)]">{leave.name}</div>
                    <div className="text-[11px] text-[var(--ui-muted)] mt-0.5">
                      {leave.count} days/year · {leave.isPaid ? 'Paid' : 'Unpaid'}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[var(--ui-muted)]">
                {contract.leaveConfigurationSaved ? 'No leave types selected.' : 'Not configured. No leave selections were saved for this contract.'}
              </p>
            )}
          </div>
          <div>
            <h4 className="text-xs font-semibold text-[var(--ui-text)] mb-2">Holidays ({holidays.length})</h4>
            {holidays.length ? (
              <ul className="space-y-1.5">
                {holidays.map((holiday: any) => (
                  <li key={holiday.id} className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] p-2.5">
                    <div className="text-xs font-semibold text-[var(--ui-text)]">{holiday.name}</div>
                    <div className="text-[11px] text-[var(--ui-muted)] mt-0.5">
                      {holiday.startDate}
                      {holiday.endDate && holiday.endDate !== holiday.startDate ? ` – ${holiday.endDate}` : ''}
                      {holiday.occasionType ? ` · ${holiday.occasionType}` : ''}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[var(--ui-muted)]">
                {contract.holidayConfigurationSaved ? 'No holidays selected.' : 'Not configured. No holiday selections were saved for this contract.'}
              </p>
            )}
          </div>
        </div>
      </Section>

      <Section title="Overtime">
        <p className="text-xs text-[var(--ui-muted)]">
          Overtime Work: <strong className="text-[var(--ui-text)]">{contract.overtime?.enabled ? 'Allowed' : 'Not allowed'}</strong>
        </p>
      </Section>
    </div>
  );
}
