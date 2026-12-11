export function StatusBadge({ status }: { status: string }) {
  const upper = status.toUpperCase();
  const variant =
    upper === 'FAILED' ||
    upper === 'CANCELLED' ||
    upper === 'ABSENT' ||
    upper === 'OVERDUE' ||
    upper === 'LOW STOCK' ||
    upper === 'SHORTAGE'
      ? 'danger'
      : upper === 'HOLD' ||
          upper === 'REWORK' ||
          upper === 'PENDING' ||
          upper === 'DRAFT' ||
          upper === 'HALF_DAY' ||
          upper === 'PARTIALLY_RECEIVED'
        ? 'warning'
        : upper === 'PASSED' ||
            upper === 'ACTIVE' ||
            upper === 'DELIVERED' ||
            upper === 'FULFILLED' ||
            upper === 'COMPLETED' ||
            upper === 'PROCESSED' ||
            upper === 'PAID' ||
            upper === 'RECEIVED' ||
            upper === 'APPROVED' ||
            upper === 'PRESENT' ||
            upper === 'HEALTHY'
          ? 'success'
          : '';

  return <span className={`badge ${variant}`.trim()}>{status}</span>;
}
