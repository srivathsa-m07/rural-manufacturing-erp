import type { ReactNode } from 'react';

export function KpiCard({
  label,
  value,
  hint,
  tone = 'default',
  action,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'default' | 'success' | 'warning' | 'danger';
  action?: ReactNode;
}) {
  return (
    <div className={`kpi-card kpi-${tone}`}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {hint && <div className="kpi-hint">{hint}</div>}
      {action && <div className="kpi-action">{action}</div>}
    </div>
  );
}

export function ProgressBarRow({
  label,
  valueLabel,
  percent,
  tone = 'primary',
}: {
  label: string;
  valueLabel: string;
  percent: number;
  tone?: 'primary' | 'success' | 'warning' | 'danger';
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div className="progress-row">
      <div className="progress-meta">
        <span>{label}</span>
        <strong>{valueLabel}</strong>
      </div>
      <div
        className="progress-track"
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={`progress-fill progress-${tone}`}
          style={{ width: `${String(clamped)}%` }}
        />
      </div>
    </div>
  );
}
