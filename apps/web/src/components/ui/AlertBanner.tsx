import { IconAlertTriangle, IconCheck } from './Icons.tsx';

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
      {kind === 'error' ? <IconAlertTriangle size={17} /> : <IconCheck size={17} />}
      <span>{message}</span>
    </div>
  );
}
