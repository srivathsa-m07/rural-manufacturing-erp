import {
  FunctionCallingConfigMode,
  FunctionResponse,
  GoogleGenAI,
  type Content,
  type FunctionDeclaration,
  type Part,
} from '@google/genai';
import {
  LlmProviderError,
  type LlmChatMessage,
  type LlmGenerateInput,
  type LlmGenerateOutput,
  type LlmProvider,
  type LlmToolCall,
} from './llm-provider.js';

export interface GeminiProviderConfig {
  apiKey: string | undefined;
  model: string;
  timeoutMs: number;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function buildFunctionResponsePart(id: string, name: string, result: unknown): Part {
  const fnResponse = new FunctionResponse();
  fnResponse.id = id;
  fnResponse.name = name;
  fnResponse.response = isPlainRecord(result) ? result : { output: result };
  return { functionResponse: fnResponse };
}

function toGeminiContents(messages: readonly LlmChatMessage[]): Content[] {
  const contents: Content[] = [];

  for (let i = 0; i < messages.length; i += 1) {
    const msg = messages[i];
    if (!msg) continue;

    if (msg.role === 'user') {
      contents.push({
        role: 'user',
        parts: [{ text: msg.content }],
      });
      continue;
    }

    if (msg.role === 'assistant') {
      if (isPlainRecord(msg.rawModelContent) && Array.isArray(msg.rawModelContent.parts)) {
        contents.push(msg.rawModelContent);
        continue;
      }

      const parts: Part[] = [];
      if (msg.content) {
        parts.push({ text: msg.content });
      }
      if (msg.toolCalls) {
        for (const call of msg.toolCalls) {
          parts.push({
            functionCall: {
              id: call.id,
              name: call.name,
              args: call.args,
            },
          });
        }
      }
      if (parts.length > 0) {
        contents.push({ role: 'model', parts });
      }
      continue;
    }

    // Group consecutive tool results into a single user turn as required by Gemini API.
    const functionResponseParts: Part[] = [
      buildFunctionResponsePart(msg.toolCallId, msg.toolName, msg.result),
    ];
    while (i + 1 < messages.length && messages[i + 1]?.role === 'tool') {
      i += 1;
      const nextTool = messages[i];
      if (nextTool?.role === 'tool') {
        functionResponseParts.push(
          buildFunctionResponsePart(nextTool.toolCallId, nextTool.toolName, nextTool.result),
        );
      }
    }
    contents.push({
      role: 'user',
      parts: functionResponseParts,
    });
  }

  return contents;
}

function normalizeGeminiError(err: unknown): LlmProviderError {
  if (err instanceof LlmProviderError) {
    return err;
  }

  const rawMessage = err instanceof Error ? err.message : String(err);
  const lower = rawMessage.toLowerCase();

  if (err instanceof DOMException && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
    return new LlmProviderError('AI_TIMEOUT', 'Gemini request timed out.', 504);
  }
  if (lower.includes('timeout') || lower.includes('aborted')) {
    return new LlmProviderError('AI_TIMEOUT', 'Gemini request timed out.', 504);
  }

  if (
    lower.includes('403') ||
    lower.includes('permission_denied') ||
    lower.includes('free tier is not available') ||
    lower.includes('billing')
  ) {
    return new LlmProviderError(
      'AI_PERMISSION_DENIED',
      'Gemini API rejected the request (project permission or billing restriction).',
      502,
    );
  }

  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return new LlmProviderError(
      'AI_PROVIDER_ERROR',
      'Gemini API rate limit or quota was exceeded.',
      429,
    );
  }

  return new LlmProviderError(
    'AI_PROVIDER_ERROR',
    'Gemini provider is temporarily unavailable.',
    502,
  );
}

export class GeminiLlmProvider implements LlmProvider {
  public readonly providerName = 'google-gemini';
  public readonly model: string | null;
  public readonly isConfigured: boolean;
  private readonly client: GoogleGenAI | null;
  private readonly defaultTimeoutMs: number;

  constructor(config: GeminiProviderConfig) {
    const key = config.apiKey?.trim();
    this.isConfigured = Boolean(key);
    this.model = this.isConfigured ? config.model : null;
    this.defaultTimeoutMs = config.timeoutMs;
    this.client = key ? new GoogleGenAI({ apiKey: key }) : null;
  }

  async generate(input: LlmGenerateInput): Promise<LlmGenerateOutput> {
    if (!this.client || !this.model) {
      throw new LlmProviderError(
        'AI_NOT_CONFIGURED',
        'GEMINI_API_KEY is not configured on the backend.',
        503,
      );
    }

    const functionDeclarations: FunctionDeclaration[] = (input.tools ?? []).map((tool) => ({
      name: tool.name,
      description: tool.description,
      parametersJsonSchema: tool.parametersJsonSchema,
    }));

    const timeoutMs = input.timeoutMs ?? this.defaultTimeoutMs;

    try {
      const response = await this.client.models.generateContent({
        model: this.model,
        contents: toGeminiContents(input.messages),
        config: {
          systemInstruction: input.systemInstruction,
          temperature: input.temperature ?? 0.1,
          ...(input.maxOutputTokens !== undefined
            ? { maxOutputTokens: input.maxOutputTokens }
            : {}),
          abortSignal: AbortSignal.timeout(timeoutMs),
          ...(functionDeclarations.length > 0
            ? {
                tools: [{ functionDeclarations }],
                toolConfig: {
                  functionCallingConfig: {
                    mode: FunctionCallingConfigMode.AUTO,
                  },
                },
              }
            : {}),
        },
      });

      const rawCalls = response.functionCalls ?? [];
      const toolCalls: LlmToolCall[] = rawCalls
        .filter(
          (c): c is typeof c & { name: string } => typeof c.name === 'string' && c.name.length > 0,
        )
        .map((call, idx) => ({
          id: call.id ?? `call_${String(idx)}_${call.name}`,
          name: call.name,
          args: isPlainRecord(call.args) ? call.args : {},
        }));

      const text = (response.text ?? '').trim();
      const rawModelContent = response.candidates?.[0]?.content;

      return {
        text,
        toolCalls,
        ...(rawModelContent ? { rawModelContent } : {}),
        model: response.modelVersion ?? this.model,
      };
    } catch (err: unknown) {
      throw normalizeGeminiError(err);
    }
  }
}
