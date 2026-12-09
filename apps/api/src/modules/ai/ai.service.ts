import type { AiQueryResponse } from '@kottravai/shared';
import { BadRequestError, ForbiddenError } from '../../lib/http.js';
import type { ClusterScopedPrincipal } from '../auth/permissions.js';
import { GroundedFallbackProvider, type AiProvider } from './ai.provider.js';
import { prismaAiDataLoader, type AiDataLoader } from './ai.queries.js';

const WRITE_OR_INJECTION_PATTERNS = [
  /\b(drop\s+table|delete\s+from|insert\s+into|update\s+\w+\s+set|alter\s+table)\b/i,
  /\b(ignore\s+previous\s+instructions|bypass\s+permission|system\s+prompt)\b/i,
  /\b(create\s+order|approve\s+payment|execute\s+payment|modify\s+inventory|change\s+role)\b/i,
];

function classifyIntent(question: string): string {
  const q = question.toLowerCase();
  if (q.includes('order')) return 'orders';
  if (q.includes('batch') || q.includes('production')) return 'production';
  if (q.includes('quality') || q.includes('inspection')) return 'quality';
  if (q.includes('earning') || q.includes('payment') || q.includes('artisan')) return 'payments';
  return 'summary';
}

export class AiService {
  private readonly provider: AiProvider;
  private readonly dataLoader: AiDataLoader;

  constructor(
    provider: AiProvider = new GroundedFallbackProvider(),
    dataLoader: AiDataLoader = prismaAiDataLoader,
  ) {
    this.provider = provider;
    this.dataLoader = dataLoader;
  }

  async query(questionRaw: unknown, principal: ClusterScopedPrincipal): Promise<AiQueryResponse> {
    if (typeof questionRaw !== 'string' || !questionRaw.trim()) {
      throw new BadRequestError('Field "question" must be a non-empty string.');
    }

    const question = questionRaw.trim();
    if (question.length > 500) {
      throw new BadRequestError('Question cannot exceed 500 characters.');
    }

    if (WRITE_OR_INJECTION_PATTERNS.some((pattern) => pattern.test(question))) {
      throw new ForbiddenError(
        'The AI assistant is strictly read-only and cannot execute mutations or bypass permissions.',
        'AI_READ_ONLY_VIOLATION',
      );
    }

    const intent = classifyIntent(question);
    const context = await this.dataLoader(intent, principal);
    const contextSummary = [...context.calculatedMetrics, ...context.verifiedData].join('; ');

    let answer: string;
    try {
      answer = await this.provider.generateAnswer({ question, intent, contextSummary });
    } catch {
      answer =
        contextSummary ||
        'AI provider is temporarily unavailable and no authorized records were retrieved.';
    }

    return {
      answer,
      intent,
      providerConfigured: this.provider.isConfigured,
      verifiedData: context.verifiedData,
      calculatedMetrics: context.calculatedMetrics,
      missingInformation: context.missingInformation,
      disclaimer:
        'Informational summary generated from authorized ERP records. Verify critical decisions before acting.',
    };
  }
}
