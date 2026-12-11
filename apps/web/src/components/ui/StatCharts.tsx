export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

export function DonutChart({
  segments,
  centerValue,
  centerLabel,
  emptyLabel = 'No metrics available',
}: {
  segments: readonly DonutSegment[];
  centerValue: string;
  centerLabel: string;
  emptyLabel?: string;
}) {
  const total = segments.reduce((sum, seg) => sum + Math.max(0, seg.value), 0);
  const radius = 52;
  const circumference = 2 * Math.PI * radius;

  if (total <= 0) {
    return (
      <div className="chart-empty">
        <p className="muted">{emptyLabel}</p>
      </div>
    );
  }

  const arcs = segments
    .filter((s) => s.value > 0)
    .reduce<{
      offset: number;
      items: Array<{
        label: string;
        color: string;
        strokeDasharray: string;
        strokeDashoffset: string;
      }>;
    }>(
      (acc, seg) => {
        const fraction = seg.value / total;
        const dashLength = fraction * circumference;
        return {
          offset: acc.offset + dashLength,
          items: [
            ...acc.items,
            {
              label: seg.label,
              color: seg.color,
              strokeDasharray: `${dashLength.toFixed(2)} ${(circumference - dashLength).toFixed(2)}`,
              strokeDashoffset: (-acc.offset).toFixed(2),
            },
          ],
        };
      },
      { offset: 0, items: [] },
    ).items;

  return (
    <div className="donut-layout">
      <div className="donut-svg-wrap">
        <svg width="144" height="144" viewBox="0 0 144 144" aria-hidden="true">
          <circle
            cx="72"
            cy="72"
            r={radius}
            fill="none"
            stroke="rgba(25, 19, 16, 0.08)"
            strokeWidth="16"
          />
          {arcs.map((arc) => (
            <circle
              key={arc.label}
              cx="72"
              cy="72"
              r={radius}
              fill="none"
              stroke={arc.color}
              strokeWidth="16"
              strokeDasharray={arc.strokeDasharray}
              strokeDashoffset={arc.strokeDashoffset}
              transform="rotate(-90 72 72)"
            />
          ))}
        </svg>
        <div className="donut-center">
          <strong className="mono">{centerValue}</strong>
          <span>{centerLabel}</span>
        </div>
      </div>

      <div className="donut-legend">
        {segments.map((seg) => {
          const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
          return (
            <div key={seg.label} className="donut-legend-row">
              <span className="donut-legend-name">
                <i className="donut-dot" style={{ backgroundColor: seg.color }} />
                {seg.label}
              </span>
              <span className="donut-legend-val mono">
                {seg.value} <small>({pct}%)</small>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface BarMetricItem {
  label: string;
  valueLabel: string;
  percent: number;
  sublabel?: string;
  color?: string;
}

export function HorizontalBarList({
  items,
  emptyLabel = 'No records to display',
}: {
  items: readonly BarMetricItem[];
  emptyLabel?: string;
}) {
  if (items.length === 0) {
    return (
      <div className="chart-empty">
        <p className="muted">{emptyLabel}</p>
      </div>
    );
  }

  return (
    <div className="hbar-list">
      {items.map((item) => {
        const clamped = Math.max(0, Math.min(100, item.percent));
        return (
          <div key={item.label} className="hbar-item">
            <div className="hbar-head">
              <div>
                <span className="hbar-label">{item.label}</span>
                {item.sublabel && <span className="hbar-sublabel">{item.sublabel}</span>}
              </div>
              <strong className="mono">{item.valueLabel}</strong>
            </div>
            <div className="hbar-track">
              <div
                className="hbar-fill"
                style={{
                  width: `${String(clamped)}%`,
                  backgroundColor: item.color ?? 'var(--brand)',
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function YieldGauge({
  percent,
  label,
  sublabel,
  color = 'var(--emerald)',
}: {
  percent: number;
  label: string;
  sublabel?: string;
  color?: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const radius = 36;
  const circumference = 2 * Math.PI * radius;
  const dash = (clamped / 100) * circumference;

  return (
    <div className="gauge-row">
      <div className="gauge-ring">
        <svg width="92" height="92" viewBox="0 0 92 92" aria-hidden="true">
          <circle
            cx="46"
            cy="46"
            r={radius}
            fill="none"
            stroke="rgba(25, 19, 16, 0.08)"
            strokeWidth="9"
          />
          <circle
            cx="46"
            cy="46"
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth="9"
            strokeLinecap="round"
            strokeDasharray={`${dash.toFixed(2)} ${circumference.toFixed(2)}`}
            transform="rotate(-90 46 46)"
          />
        </svg>
        <span className="mono">{Math.round(clamped)}%</span>
      </div>
      <div>
        <strong className="gauge-label">{label}</strong>
        {sublabel && (
          <p className="muted" style={{ margin: '0.2rem 0 0 0', fontSize: '0.82rem' }}>
            {sublabel}
          </p>
        )}
      </div>
    </div>
  );
}
