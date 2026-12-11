const STATUS_TONE: Record<string, string> = {
  // Neutral / Draft
  DRAFT: 'neutral',
  LEAVE: 'neutral',
  HALF_DAY: 'info',
  // Active Info / In Flow
  PLANNED: 'info',
  SCHEDULED: 'info',
  CONFIRMED: 'info',
  ISSUED: 'info',
  SENT: 'info',
  ASSIGNED: 'info',
  IN_PROGRESS: 'info',
  IN_PRODUCTION: 'info',
  DISPATCHED: 'info',
  RECEIPT: 'success',
  ISSUE: 'warning',
  ADJUSTMENT: 'info',
  PER_UNIT: 'info',
  PER_HOUR: 'info',
  PER_DAY: 'info',
  UPDATE: 'info',
  STATUS_CHANGE: 'info',
  CREATE: 'success',
  // Warning / Pending / Hold / Rework
  PENDING: 'warning',
  PARTIALLY_RECEIVED: 'warning',
  REWORK_REQUIRED: 'warning',
  REWORK: 'warning',
  HOLD: 'warning',
  ON_HOLD: 'warning',
  ABSENT: 'warning',
  SUSPENDED: 'warning',
  // Success
  ACTIVE: 'success',
  APPROVED: 'success',
  COMPLETED: 'success',
  FULFILLED: 'success',
  DELIVERED: 'success',
  PASSED: 'success',
  RECEIVED: 'success',
  PAID: 'success',
  PROCESSED: 'success',
  PRESENT: 'success',
  RESOLVED: 'success',
  // Danger
  FAILED: 'danger',
  CANCELLED: 'danger',
  INACTIVE: 'danger',
  OPEN: 'warning',
};

export function StatusBadge({ status }: { status: string }) {
  const normalized = status.toUpperCase();
  const tone = STATUS_TONE[normalized] ?? 'neutral';
  const label = normalized.replaceAll('_', ' ');

  return (
    <span className={`badge badge-${tone}`}>
      <span className="badge-dot" aria-hidden="true" />
      {label}
    </span>
  );
}
