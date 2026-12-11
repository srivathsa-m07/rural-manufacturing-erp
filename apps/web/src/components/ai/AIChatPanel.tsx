import {
  API_ROUTES,
  type AiChatResponse,
  type AiConversationDetailDto,
  type AiConversationSummaryDto,
  type AiMessageDto,
  type AiStatusResponse,
} from '@kottravai/shared';
import { useEffect, useMemo, useState } from 'react';
import { apiRequest, ApiClientError } from '../../api/client.ts';
import { useAuth } from '../../auth/auth-context.ts';
import { AlertBanner } from '../ui/AlertBanner.tsx';
import { ChatInput } from './ChatInput.tsx';
import { ConversationSidebar } from './ConversationSidebar.tsx';
import { MessageList } from './MessageList.tsx';
import { getSuggestedPrompts } from './suggestions.ts';

export function AIChatPanel({ initialPrompt }: { initialPrompt?: string | null } = {}) {
  const { hasPermission } = useAuth();
  const [status, setStatus] = useState<AiStatusResponse | null>(null);
  const [conversations, setConversations] = useState<AiConversationSummaryDto[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AiMessageDto[]>([]);

  const [input, setInput] = useState(() => initialPrompt?.trim() ?? '');
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const suggestedPrompts = useMemo(() => getSuggestedPrompts(hasPermission), [hasPermission]);

  useEffect(() => {
    let cancelled = false;
    async function run(): Promise<void> {
      try {
        const [statusRes, convRes] = await Promise.all([
          apiRequest<AiStatusResponse>(API_ROUTES.aiStatus),
          apiRequest<AiConversationSummaryDto[]>(API_ROUTES.aiConversations),
        ]);
        if (!cancelled) {
          setStatus(statusRes.data);
          setConversations(convRes.data);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setError(
            err instanceof ApiClientError ? err.message : 'Unable to initialize Kottravai AI.',
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingList(false);
        }
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSelectConversation(id: string): Promise<void> {
    setActiveConversationId(id);
    setLoadingThread(true);
    setError(null);
    setLastFailedPrompt(null);
    try {
      const res = await apiRequest<AiConversationDetailDto>(`${API_ROUTES.aiConversations}/${id}`);
      setMessages([...res.data.messages]);
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to load conversation.');
    } finally {
      setLoadingThread(false);
    }
  }

  function handleNewChat(): void {
    setActiveConversationId(null);
    setMessages([]);
    setError(null);
    setLastFailedPrompt(null);
  }

  async function handleDeleteConversation(id: string): Promise<void> {
    setError(null);
    try {
      await apiRequest<{ deleted: true; id: string }>(`${API_ROUTES.aiConversations}/${id}`, {
        method: 'DELETE',
      });
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConversationId === id) {
        handleNewChat();
      }
    } catch (err: unknown) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to delete conversation.');
    }
  }

  async function sendMessage(textToSend: string): Promise<void> {
    const trimmed = textToSend.trim();
    if (!trimmed) {
      setError('Please enter a question.');
      return;
    }

    setSending(true);
    setError(null);
    setLastFailedPrompt(null);

    const optimisticId = `pending-${String(Date.now())}`;
    const optimisticUser: AiMessageDto = {
      id: optimisticId,
      conversationId: activeConversationId ?? 'pending',
      role: 'USER',
      content: trimmed,
      intent: null,
      providerConfigured: status?.providerConfigured ?? false,
      providerStatus: null,
      providerError: null,
      sources: [],
      toolsUsed: [],
      verifiedData: [],
      calculatedMetrics: [],
      missingInformation: [],
      retrievedAt: null,
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticUser]);
    setInput('');

    try {
      const res = await apiRequest<AiChatResponse>(API_ROUTES.aiChat, {
        method: 'POST',
        body: JSON.stringify({
          ...(activeConversationId ? { conversationId: activeConversationId } : {}),
          message: trimmed,
        }),
      });

      const { conversation, userMessage, assistantMessage } = res.data;
      setActiveConversationId(conversation.id);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticId),
        userMessage,
        assistantMessage,
      ]);
      setConversations((prev) => {
        const others = prev.filter((c) => c.id !== conversation.id);
        return [conversation, ...others];
      });
    } catch (err: unknown) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticId));
      setInput(trimmed);
      setLastFailedPrompt(trimmed);
      setError(err instanceof ApiClientError ? err.message : 'Unable to reach Kottravai AI.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="ai-shell">
      <ConversationSidebar
        conversations={conversations}
        activeId={activeConversationId}
        loading={loadingList}
        onSelect={(id) => {
          void handleSelectConversation(id);
        }}
        onNewChat={handleNewChat}
        onDelete={(id) => {
          void handleDeleteConversation(id);
        }}
      />

      <section className="ai-chat-main" aria-label="Kottravai AI Copilot">
        <header className="ai-chat-header">
          <div>
            <h2 style={{ margin: 0 }}>Kottravai AI — Operational Copilot</h2>
            <p className="ai-subtitle">
              Strictly read-only · Grounded in authorized PostgreSQL ERP records
            </p>
          </div>
          <div className="ai-header-badges">
            {status && (
              <>
                <span className={`badge ${status.providerConfigured ? '' : 'warning'}`}>
                  {status.providerConfigured
                    ? `LLM: ${status.model ?? status.providerName}`
                    : 'Grounded Tool Mode'}
                </span>
                <span className="badge">
                  {status.clusterScoped ? 'Cluster Scoped' : 'All Clusters'}
                </span>
              </>
            )}
            {(activeConversationId || messages.length > 0) && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  if (activeConversationId) {
                    void handleDeleteConversation(activeConversationId);
                  } else {
                    handleNewChat();
                  }
                }}
              >
                Clear Chat
              </button>
            )}
          </div>
        </header>

        <div style={{ padding: '0 1rem' }}>
          <AlertBanner kind="error" message={error} />
        </div>

        <MessageList
          messages={messages}
          loading={loadingThread}
          typing={sending}
          suggestedPrompts={suggestedPrompts}
          onSelectPrompt={(prompt) => {
            void sendMessage(prompt);
          }}
        />

        <ChatInput
          value={input}
          onChange={setInput}
          onSubmit={() => {
            void sendMessage(input);
          }}
          onRetry={() => {
            if (lastFailedPrompt) {
              void sendMessage(lastFailedPrompt);
            }
          }}
          canRetry={Boolean(lastFailedPrompt) && !sending}
          disabled={sending}
        />
      </section>
    </div>
  );
}
