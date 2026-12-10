import type { AiProviderStatus, AiSourceReference } from '@kottravai/shared';
import { useState } from 'react';

export interface SourceReferencesProps {
  sources: readonly AiSourceReference[];
  toolsUsed: readonly string[];
  calculatedMetrics: readonly string[];
  verifiedData: readonly string[];
  missingInformation: readonly string[];
  providerStatus?: AiProviderStatus | null | undefined;
  providerError?: string | null | undefined;
  retrievedAt?: string | null | undefined;
}

export function SourceReferences({
  sources,
  toolsUsed,
  calculatedMetrics,
  verifiedData,
  missingInformation,
  providerStatus,
  providerError,
  retrievedAt,
}: SourceReferencesProps) {
  const [expanded, setExpanded] = useState(false);
  const hasEvidence = calculatedMetrics.length > 0 || verifiedData.length > 0;

  if (
    sources.length === 0 &&
    missingInformation.length === 0 &&
    !providerError &&
    !retrievedAt &&
    !hasEvidence
  ) {
    return null;
  }

  return (
    <div className="ai-grounding">
      {providerStatus === 'fallback_on_error' && providerError && (
        <div className="ai-warning-box" role="status">
          <strong>Grounded Fallback Mode:</strong> {providerError}
        </div>
      )}

      {missingInformation.length > 0 && (
        <div className="ai-missing-box" role="status">
          <strong>Incomplete / Restricted Scope:</strong>
          <ul>
            {missingInformation.map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      {(sources.length > 0 || retrievedAt) && (
        <div className="ai-sources-bar">
          <div className="ai-sources-list">
            <span className="ai-meta-label">Sources:</span>
            {sources.length === 0 ? (
              <span className="ai-source-chip">Authorized ERP Context</span>
            ) : (
              sources.map((src, idx) => (
                <span
                  key={`${src.module}-${src.entityType}-${String(idx)}`}
                  className="ai-source-chip"
                >
                  {src.label}
                </span>
              ))
            )}
          </div>
          <div className="ai-freshness-row">
            {retrievedAt && (
              <span className="ai-meta-time">
                Data retrieved: {new Date(retrievedAt).toLocaleString()}
              </span>
            )}
            {toolsUsed.length > 0 && (
              <span className="ai-meta-time">Tools: {toolsUsed.join(', ')}</span>
            )}
            {hasEvidence && (
              <button
                type="button"
                className="ai-link-btn"
                onClick={() => {
                  setExpanded((prev) => !prev);
                }}
              >
                {expanded ? 'Hide verified records' : 'Show verified records'}
              </button>
            )}
          </div>
        </div>
      )}

      {expanded && hasEvidence && (
        <div className="ai-evidence-drawer">
          {calculatedMetrics.length > 0 && (
            <div>
              <strong>Calculated Metrics</strong>
              <ul>
                {calculatedMetrics.map((m, i) => (
                  <li key={i}>{m}</li>
                ))}
              </ul>
            </div>
          )}
          {verifiedData.length > 0 && (
            <div>
              <strong>Verified ERP Records</strong>
              <ul>
                {verifiedData.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
