export function StatusBadge({ status }: { status: string }) {
  const upper = status.toUpperCase();
  const variant =
    upper === 'FAILED' || upper === 'CANCELLED' || upper === 'ABSENT'
      ? 'danger'
      : upper === 'HOLD' || upper === 'REWORK' || upper === 'PENDING' || upper === 'DRAFT'
        ? 'warning'
        : '';

  return <span className={`badge ${variant}`.trim()}>{status}</span>;
}
