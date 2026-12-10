import type { AiConversationSummaryDto } from '@kottravai/shared';

export function ConversationSidebar({
  conversations,
  activeId,
  loading,
  onSelect,
  onNewChat,
  onDelete,
}: {
  conversations: readonly AiConversationSummaryDto[];
  activeId: string | null;
  loading: boolean;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onDelete: (id: string) => void;
}) {
  return (
    <aside className="ai-sidebar" aria-label="AI Conversations">
      <div className="ai-sidebar-header">
        <strong>Conversations</strong>
        <button type="button" className="btn" onClick={onNewChat}>
          + New Chat
        </button>
      </div>

      <div className="ai-conversation-list">
        {loading ? (
          <p className="ai-sidebar-empty">Loading history...</p>
        ) : conversations.length === 0 ? (
          <p className="ai-sidebar-empty">No saved conversations yet. Ask a question to begin.</p>
        ) : (
          conversations.map((conv) => (
            <div key={conv.id} className={`ai-conv-item ${activeId === conv.id ? 'active' : ''}`}>
              <button
                type="button"
                className="ai-conv-select"
                onClick={() => {
                  onSelect(conv.id);
                }}
              >
                <span className="ai-conv-title">{conv.title}</span>
                <span className="ai-conv-meta">
                  {conv.messageCount} msg · {new Date(conv.updatedAt).toLocaleDateString()}
                </span>
              </button>
              <button
                type="button"
                className="ai-conv-delete"
                title="Delete conversation"
                aria-label={`Delete conversation ${conv.title}`}
                onClick={() => {
                  onDelete(conv.id);
                }}
              >
                ×
              </button>
            </div>
          ))
        )}
      </div>
    </aside>
  );
}
