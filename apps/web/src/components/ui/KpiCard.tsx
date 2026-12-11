import type { ReactNode } from 'react';

export function KpiCard({
  label,
  value,
  sub,
  tone = 'default',
  icon,
  trend,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode | undefined;
  tone?: 'default' | 'brand' | 'success' | 'warning' | 'danger';
  icon?: ReactNode | undefined;
  trend?: string | undefined;
}) {
  return (
    <div className={`kpi-card kpi-${tone}`}>
      <div className="kpi-head">
        <span className="kpi-label">{label}</span>
        {icon && <span className={`kpi-icon-badge kpi-icon-${tone}`}>{icon}</span>}
      </div>
      <div className="kpi-value">{value}</div>
      {(sub !== undefined || trend !== undefined) && (
        <div className="kpi-foot">
          {sub !== undefined && <span className="kpi-sub">{sub}</span>}
          {trend !== undefined && <span className="kpi-trend">{trend}</span>}
        </div>
      )}
    </div>
  );
}
