import type { KeyboardEvent, SyntheticEvent } from 'react';

const MAX_LENGTH = 1500;

export function ChatInput({
  value,
  onChange,
  onSubmit,
  onRetry,
  canRetry,
  disabled,
}: {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  onRetry: () => void;
  canRetry: boolean;
  disabled: boolean;
}) {
  function handleFormSubmit(e: SyntheticEvent): void {
    e.preventDefault();
    onSubmit();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>): void {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!disabled && value.trim()) {
        onSubmit();
      }
    }
  }

  return (
    <form className="ai-input-form" onSubmit={handleFormSubmit}>
      <div className="ai-input-wrap">
        <textarea
          rows={2}
          maxLength={MAX_LENGTH}
          aria-label="Ask Kottravai AI"
          placeholder="Ask about orders, inventory, BOM shortages, production batches, quality, or earnings... (Enter to send, Shift+Enter for new line)"
          value={value}
          disabled={disabled}
          onChange={(e) => {
            onChange(e.target.value);
          }}
          onKeyDown={handleKeyDown}
        />
        <div className="ai-input-actions">
          <span className="ai-char-count">
            {value.length}/{MAX_LENGTH}
          </span>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {canRetry && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={disabled}
                onClick={onRetry}
              >
                Retry
              </button>
            )}
            <button type="submit" className="btn" disabled={disabled || !value.trim()}>
              {disabled ? 'Sending...' : 'Send'}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
