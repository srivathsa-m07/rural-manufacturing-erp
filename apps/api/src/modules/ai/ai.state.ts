import type { AiSourceReference } from '@kottravai/shared';
import { Annotation } from '@langchain/langgraph';
import type { AiPrincipal } from './ai.types.js';
import type { LlmChatMessage, LlmToolCall } from './providers/llm-provider.js';

export type GraphProviderStatus = 'live' | 'unconfigured' | 'fallback_on_error';

function appendUniqueStrings(left: string[], right: string[]): string[] {
  const seen = new Set(left);
  const merged = [...left];
  for (const item of right) {
    if (!seen.has(item)) {
      seen.add(item);
      merged.push(item);
    }
  }
  return merged;
}

function appendSources(left: AiSourceReference[], right: AiSourceReference[]): AiSourceReference[] {
  const seen = new Set(
    left.map((s) => `${s.module}:${s.entityType}:${s.entityId ?? ''}:${s.label}`),
  );
  const merged = [...left];
  for (const src of right) {
    const key = `${src.module}:${src.entityType}:${src.entityId ?? ''}:${src.label}`;
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(src);
    }
  }
  return merged;
}

export const CopilotGraphAnnotation = Annotation.Root({
  question: Annotation<string>(),
  principal: Annotation<AiPrincipal>(),
  history: Annotation<readonly LlmChatMessage[]>({
    reducer: (_left, right) => right,
    default: () => [],
  }),
  messages: Annotation<LlmChatMessage[]>({
    reducer: (_left, right) => right,
    default: () => [],
  }),
  pendingToolCalls: Annotation<LlmToolCall[]>({
    reducer: (_left, right) => right,
    default: () => [],
  }),
  stepCount: Annotation<number>({
    reducer: (_left, right) => right,
    default: () => 0,
  }),
  toolsUsed: Annotation<string[]>({
    reducer: appendUniqueStrings,
    default: () => [],
  }),
  verifiedData: Annotation<string[]>({
    reducer: appendUniqueStrings,
    default: () => [],
  }),
  calculatedMetrics: Annotation<string[]>({
    reducer: appendUniqueStrings,
    default: () => [],
  }),
  missingInformation: Annotation<string[]>({
    reducer: appendUniqueStrings,
    default: () => [],
  }),
  sources: Annotation<AiSourceReference[]>({
    reducer: appendSources,
    default: () => [],
  }),
  draftAnswer: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  finalAnswer: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => '',
  }),
  providerStatus: Annotation<GraphProviderStatus>({
    reducer: (_left, right) => right,
    default: () => 'unconfigured',
  }),
  providerError: Annotation<string | null>({
    reducer: (_left, right) => right,
    default: () => null,
  }),
  retrievedAt: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => new Date().toISOString(),
  }),
  intent: Annotation<string>({
    reducer: (_left, right) => right,
    default: () => 'general',
  }),
});

export type CopilotGraphState = typeof CopilotGraphAnnotation.State;
