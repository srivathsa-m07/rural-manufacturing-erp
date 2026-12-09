export function AlertBanner({
  kind,
  message,
}: {
  kind: 'error' | 'success';
  message: string | null;
}) {
  if (!message) return null;
  return (
    <div role="alert" className={kind === 'error' ? 'alert-error' : 'alert-success'}>
      {message}
    </div>
  );
}
