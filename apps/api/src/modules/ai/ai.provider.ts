import { env } from '../../config/env.js';
import { GeminiLlmProvider } from './providers/gemini.provider.js';
import { UnconfiguredLlmProvider, type LlmProvider } from './providers/llm-provider.js';

export interface AiProviderInput {
  question: string;
  intent: string;
  contextSummary: string;
}

export interface AiProvider {
  readonly isConfigured: boolean;
  generateAnswer(input: AiProviderInput): Promise<string>;
}

export class GroundedFallbackProvider implements AiProvider {
  public readonly isConfigured = false;

  generateAnswer(input: AiProviderInput): Promise<string> {
    if (!input.contextSummary.trim()) {
      return Promise.resolve(
        'No authorized ERP records matched your question. Live AI provider is not configured; this response is generated from verified server-side queries only.',
      );
    }
    return Promise.resolve(`Grounded ERP summary (${input.intent}): ${input.contextSummary}`);
  }
}

export class OpenAiCompatibleProvider implements AiProvider {
  public readonly isConfigured = true;
  private readonly url: string;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly timeoutMs: number;

  constructor(config: { url: string; apiKey: string; model: string; timeoutMs: number }) {
    this.url = config.url;
    this.apiKey = config.apiKey;
    this.model = config.model;
    this.timeoutMs = config.timeoutMs;
  }

  async generateAnswer(input: AiProviderInput): Promise<string> {
    const res = await fetch(this.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        temperature: 0.1,
        messages: [
          {
            role: 'system',
            content:
              'You are a read-only Rural Manufacturing ERP assistant. Answer ONLY using the provided verified ERP records. Never invent numbers or suggest bypassing permissions.',
          },
          {
            role: 'user',
            content: `Question: ${input.question}\n\nVerified ERP Context:\n${input.contextSummary}`,
          },
        ],
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!res.ok) {
      throw new Error(`AI provider returned HTTP ${String(res.status)}`);
    }

    const body = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = body.choices?.[0]?.message?.content?.trim();
    if (!content) {
      throw new Error('AI provider returned an empty or malformed response.');
    }
    return content;
  }
}

export class LlmBackedAiProvider implements AiProvider {
  public readonly isConfigured: boolean;
  private readonly llm: LlmProvider;

  constructor(llm: LlmProvider) {
    this.llm = llm;
    this.isConfigured = llm.isConfigured;
  }

  async generateAnswer(input: AiProviderInput): Promise<string> {
    const out = await this.llm.generate({
      systemInstruction:
        'You are Kottravai AI, a strictly read-only Rural Manufacturing ERP assistant. Answer ONLY using the provided verified ERP records. Never invent numbers or suggest bypassing permissions.',
      messages: [
        {
          role: 'user',
          content: `Question: ${input.question}\n\nVerified ERP Context:\n${input.contextSummary}`,
        },
      ],
      temperature: 0.1,
    });
    if (!out.text) {
      throw new Error('LLM provider returned an empty response.');
    }
    return out.text;
  }
}

export function createDefaultLlmProvider(): LlmProvider {
  if (env.geminiApiKey) {
    return new GeminiLlmProvider({
      apiKey: env.geminiApiKey,
      model: env.geminiModel,
      timeoutMs: env.aiTimeoutMs,
    });
  }
  return new UnconfiguredLlmProvider();
}
