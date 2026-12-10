import type { AiMessageDto } from '@kottravai/shared';
import { FeedbackControls } from './FeedbackControls.tsx';
import { SourceReferences } from './SourceReferences.tsx';

export function ChatMessage({ message }: { message: AiMessageDto }) {
  const isUser = message.role === 'USER';
  const lines = message.content.split('\n');

  return (
    <article className={`ai-msg-row ${isUser ? 'ai-msg-user' : 'ai-msg-assistant'}`}>
      <div className={`ai-bubble ${isUser ? 'ai-bubble-user' : 'ai-bubble-assistant'}`}>
        <div className="ai-msg-header">
          <strong>{isUser ? 'You' : 'Kottravai AI'}</strong>
          <time dateTime={message.createdAt}>
            {new Date(message.createdAt).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </time>
        </div>

        <div className="ai-msg-body">
          {lines.map((line, idx) =>
            line.trim() === '' ? (
              <br key={idx} />
            ) : (
              <p key={idx} style={{ margin: '0 0 0.35rem 0' }}>
                {line}
              </p>
            ),
          )}
        </div>

        {!isUser && (
          <>
            <SourceReferences
              sources={message.sources}
              toolsUsed={message.toolsUsed}
              calculatedMetrics={message.calculatedMetrics}
              verifiedData={message.verifiedData}
              missingInformation={message.missingInformation}
              providerStatus={message.providerStatus}
              providerError={message.providerError}
              retrievedAt={message.retrievedAt}
            />
            <FeedbackControls conversationId={message.conversationId} messageId={message.id} />
          </>
        )}
      </div>
    </article>
  );
}
