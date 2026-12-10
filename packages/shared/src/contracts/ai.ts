export interface AiQueryRequest {
  question: string;
}

export interface AiSourceReference {
  entityType: string;
  entityId?: string;
  label: string;
  module: string;
  retrievedAt: string;
}

export type AiProviderStatus = 'live' | 'unconfigured' | 'fallback_on_error';

export interface AiQueryResponse {
  answer: string;
  intent: string;
  providerConfigured: boolean;
  providerStatus?: AiProviderStatus;
  providerError?: string | null;
  verifiedData: readonly string[];
  calculatedMetrics: readonly string[];
  missingInformation: readonly string[];
  disclaimer: string;
  sources?: readonly AiSourceReference[];
  toolsUsed?: readonly string[];
  retrievedAt?: string;
}

export interface AiStatusResponse {
  status: 'ready' | 'fallback_only';
  providerConfigured: boolean;
  providerName: string;
  model: string | null;
  readOnly: true;
  authorizedDomains: readonly string[];
  clusterScoped: boolean;
}

export type AiFeedbackRating = 'HELPFUL' | 'NOT_HELPFUL';

export interface AiFeedbackRequest {
  conversationId?: string;
  messageId?: string;
  question?: string;
  rating: AiFeedbackRating;
  comment?: string;
}

export interface AiFeedbackResponse {
  recorded: true;
  rating: AiFeedbackRating;
  recordedAt: string;
}

export interface AiChatRequest {
  conversationId?: string;
  message: string;
}

export interface AiMessageDto {
  id: string;
  conversationId: string;
  role: 'USER' | 'ASSISTANT';
  content: string;
  intent?: string | null;
  providerConfigured: boolean;
  providerStatus?: AiProviderStatus | null;
  providerError?: string | null;
  sources: readonly AiSourceReference[];
  toolsUsed: readonly string[];
  verifiedData: readonly string[];
  calculatedMetrics: readonly string[];
  missingInformation: readonly string[];
  retrievedAt?: string | null;
  createdAt: string;
}

export interface AiConversationSummaryDto {
  id: string;
  title: string;
  messageCount: number;
  lastMessagePreview?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AiConversationDetailDto {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: readonly AiMessageDto[];
}

export interface AiChatResponse {
  conversation: AiConversationSummaryDto;
  userMessage: AiMessageDto;
  assistantMessage: AiMessageDto;
  disclaimer: string;
}
