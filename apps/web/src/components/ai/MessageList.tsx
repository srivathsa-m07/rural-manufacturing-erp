import type { AiMessageDto } from '@kottravai/shared';
import { useEffect, useRef } from 'react';
import { ChatMessage } from './ChatMessage.tsx';
import { WELCOME_MESSAGE, type SuggestedPrompt } from './suggestions.ts';

export function MessageList({
  messages,
  loading,
  typing,
  suggestedPrompts,
  onSelectPrompt,
}: {
  messages: readonly AiMessageDto[];
  loading: boolean;
  typing: boolean;
  suggestedPrompts: readonly SuggestedPrompt[];
  onSelectPrompt: (prompt: string) => void;
}) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, typing]);

  if (loading) {
    return (
      <div className="ai-messages-area">
        <p className="ai-empty-state">Loading conversation history...</p>
      </div>
    );
  }

  return (
    <div className="ai-messages-area" aria-live="polite">
      {messages.length === 0 ? (
        <div className="ai-welcome-card">
          <div className="ai-msg-header">
            <strong>Kottravai AI</strong>
            <span className="badge">Read-Only Copilot</span>
          </div>
          {WELCOME_MESSAGE.split('\n\n').map((para, i) => (
            <p key={i} style={{ margin: '0 0 0.6rem 0' }}>
              {para}
            </p>
          ))}

          {suggestedPrompts.length > 0 && (
            <div className="ai-suggestions">
              <span className="ai-meta-label">Suggested questions for your role:</span>
              <div className="ai-suggestion-chips">
                {suggestedPrompts.map((item) => (
                  <button
                    key={item.prompt}
                    type="button"
                    className="btn btn-secondary ai-chip-btn"
                    onClick={() => {
                      onSelectPrompt(item.prompt);
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        messages.map((msg) => <ChatMessage key={msg.id} message={msg} />)
      )}

      {typing && (
        <div className="ai-msg-row ai-msg-assistant">
          <div className="ai-bubble ai-bubble-assistant ai-typing">
            <strong>Kottravai AI</strong>
            <span>Checking authorized ERP records...</span>
          </div>
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
}
