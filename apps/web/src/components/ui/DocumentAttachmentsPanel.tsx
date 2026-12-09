import { useEffect, useState, type ChangeEvent } from 'react';
import { apiRequest, ApiClientError } from '../../api/client.ts';
import { AlertBanner } from './AlertBanner.tsx';

interface DocumentItem {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export function DocumentAttachmentsPanel({
  entityType,
  entityId,
  canWrite,
}: {
  entityType: string;
  entityId: string;
  canWrite: boolean;
}) {
  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load(): Promise<void> {
      setLoading(true);
      try {
        const res = await apiRequest<DocumentItem[]>(
          `/api/v1/documents?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(entityId)}`,
        );
        if (!cancelled) {
          setDocs(res.data);
          setError(null);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof ApiClientError ? err.message : 'Failed to load attachments.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [entityType, entityId]);

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const arrayBuffer = await file.arrayBuffer();
      const bytes = new Uint8Array(arrayBuffer);
      let binary = '';
      for (const b of bytes) {
        binary += String.fromCharCode(b);
      }
      const contentBase64 = btoa(binary);
      const res = await apiRequest<DocumentItem>('/api/v1/documents', {
        method: 'POST',
        body: JSON.stringify({
          entityType,
          entityId,
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
          contentBase64,
        }),
      });
      setDocs((prev) => [res.data, ...prev]);
      e.target.value = '';
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to upload attachment.');
    }
  }

  async function handleArchive(id: string): Promise<void> {
    setError(null);
    try {
      await apiRequest(`/api/v1/documents/${id}/archive`, { method: 'PATCH' });
      setDocs((prev) => prev.filter((d) => d.id !== id));
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Failed to archive attachment.');
    }
  }

  return (
    <div style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid #E5DDD5' }}>
      <h4 style={{ margin: '0 0 0.5rem 0' }}>Attachments</h4>
      <AlertBanner kind="error" message={error} />
      {canWrite && (
        <label className="field" style={{ marginBottom: '0.75rem' }}>
          Upload Document (PDF, PNG, JPEG, CSV, TXT; max 10 MB)
          <input
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.csv,.txt"
            onChange={(e) => {
              void handleFileChange(e);
            }}
          />
        </label>
      )}
      {loading ? (
        <p style={{ margin: 0, fontSize: '0.875rem' }}>Loading attachments...</p>
      ) : docs.length === 0 ? (
        <p style={{ margin: 0, fontSize: '0.875rem' }}>No attachments.</p>
      ) : (
        <ul style={{ margin: 0, paddingLeft: '1.25rem' }}>
          {docs.map((d) => (
            <li key={d.id} style={{ marginBottom: '0.25rem', fontSize: '0.875rem' }}>
              <span>
                {d.fileName} ({Math.max(1, Math.round(d.sizeBytes / 1024))} KB)
              </span>{' '}
              {canWrite && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    void handleArchive(d.id);
                  }}
                >
                  Archive
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
