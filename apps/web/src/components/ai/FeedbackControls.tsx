import { API_ROUTES, type AiFeedbackRating, type AiFeedbackResponse } from '@kottravai/shared';
import { useState } from 'react';
import { apiRequest, ApiClientError } from '../../api/client.ts';

export function FeedbackControls({
  conversationId,
  messageId,
}: {
  conversationId: string;
  messageId: string;
}) {
  const [submitted, setSubmitted] = useState<AiFeedbackRating | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleRate(rating: AiFeedbackRating): Promise<void> {
    if (submitting || submitted === rating) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiRequest<AiFeedbackResponse>(API_ROUTES.aiFeedback, {
        method: 'POST',
        body: JSON.stringify({ conversationId, messageId, rating }),
      });
      setSubmitted(rating);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to submit feedback.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="ai-feedback">
      <button
        type="button"
        className={`ai-feedback-btn ${submitted === 'HELPFUL' ? 'active' : ''}`}
        disabled={submitting}
        onClick={() => {
          void handleRate('HELPFUL');
        }}
        aria-label="Mark response helpful"
      >
        Helpful
      </button>
      <button
        type="button"
        className={`ai-feedback-btn ${submitted === 'NOT_HELPFUL' ? 'active' : ''}`}
        disabled={submitting}
        onClick={() => {
          void handleRate('NOT_HELPFUL');
        }}
        aria-label="Mark response not helpful"
      >
        Not helpful
      </button>
      {submitted && (
        <span className="ai-feedback-status">
          Recorded ({submitted === 'HELPFUL' ? 'Helpful' : 'Not helpful'})
        </span>
      )}
      {error && <span className="ai-feedback-error">{error}</span>}
    </div>
  );
}
