export interface LlmToolDeclaration {
  name: string;
  description: string;
  parametersJsonSchema: Record<string, unknown>;
}

export interface LlmToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface LlmUserMessage {
  role: 'user';
  content: string;
}

export interface LlmAssistantMessage {
  role: 'assistant';
  content: string;
  toolCalls?: readonly LlmToolCall[];
  rawModelContent?: unknown;
}

export interface LlmToolResultMessage {
  role: 'tool';
  toolName: string;
  toolCallId: string;
  result: unknown;
}

export type LlmChatMessage = LlmUserMessage | LlmAssistantMessage | LlmToolResultMessage;

export interface LlmGenerateInput {
  systemInstruction: string;
  messages: readonly LlmChatMessage[];
  tools?: readonly LlmToolDeclaration[];
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
}

export interface LlmGenerateOutput {
  text: string;
  toolCalls: LlmToolCall[];
  rawModelContent?: unknown;
  model?: string;
}

export type LlmErrorCode =
  'AI_NOT_CONFIGURED' | 'AI_TIMEOUT' | 'AI_PERMISSION_DENIED' | 'AI_PROVIDER_ERROR';

export class LlmProviderError extends Error {
  public readonly code: LlmErrorCode;
  public readonly statusCode: number;

  constructor(code: LlmErrorCode, message: string, statusCode = 502) {
    super(message);
    this.name = 'LlmProviderError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface LlmProvider {
  readonly providerName: string;
  readonly model: string | null;
  readonly isConfigured: boolean;
  generate(input: LlmGenerateInput): Promise<LlmGenerateOutput>;
}

export class UnconfiguredLlmProvider implements LlmProvider {
  public readonly providerName = 'unconfigured';
  public readonly model = null;
  public readonly isConfigured = false;

  generate(): Promise<LlmGenerateOutput> {
    return Promise.reject(
      new LlmProviderError(
        'AI_NOT_CONFIGURED',
        'Live LLM credentials are not configured on the backend.',
        503,
      ),
    );
  }
}
