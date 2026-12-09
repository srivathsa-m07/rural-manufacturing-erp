import { API_ROUTES, type AiQueryResponse } from '@kottravai/shared';
import { useState, type SyntheticEvent } from 'react';
import { apiRequest, ApiClientError } from '../api/client.ts';
import { AlertBanner } from '../components/ui/AlertBanner.tsx';

export function AssistantPage() {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AiQueryResponse | null>(null);

  async function handleAsk(e: SyntheticEvent): Promise<void> {
    e.preventDefault();
    if (!question.trim()) {
      setError('Please enter a question.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<AiQueryResponse>(API_ROUTES.aiQuery, {
        method: 'POST',
        body: JSON.stringify({ question: question.trim() }),
      });
      setResult(res.data);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to query ERP assistant.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>ERP Operational Assistant (Read-Only)</h2>
        <p style={{ color: 'var(--text-muted)' }}>
          Ask about pending orders, production batches, quality inspections, or unpaid earnings.
          Responses are strictly read-only and scoped to your permissions.
        </p>

        <AlertBanner kind="error" message={error} />

        <form
          onSubmit={(e) => {
            void handleAsk(e);
          }}
        >
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <input
              type="text"
              style={{ flex: 1, minWidth: '240px' }}
              placeholder="e.g. Which orders are still pending?"
              value={question}
              onChange={(e) => {
                setQuestion(e.target.value);
              }}
            />
            <button type="submit" className="btn" disabled={loading}>
              {loading ? 'Analyzing...' : 'Ask Assistant'}
            </button>
          </div>
        </form>
      </div>

      {result && (
        <div className="card">
          <p style={{ marginTop: 0 }}>
            <strong>Answer:</strong> {result.answer}
          </p>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{result.disclaimer}</p>
        </div>
      )}
    </div>
  );
}
