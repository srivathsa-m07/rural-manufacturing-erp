import type {
  AiChatResponse,
  AiConversationDetailDto,
  AiConversationSummaryDto,
  AiFeedbackResponse,
  AiMessageDto,
  AiQueryResponse,
  AiStatusResponse,
} from '@kottravai/shared';
import { env } from '../../config/env.js';
import { recordAuditLog } from '../../lib/audit.js';
import { UnauthorizedError } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';
import { createCopilotGraph } from './ai.graph.js';
import {
  deriveConversationTitle,
  InMemoryAiConversationRepository,
  prismaAiConversationRepository,
  type AiConversationRepository,
} from './ai.memory.js';
import { createDefaultLlmProvider, type AiProvider } from './ai.provider.js';
import type { AiDataLoader } from './ai.queries.js';
import { parseAiChatBody, parseAiFeedbackBody, parseAiQueryQuestion } from './ai.schemas.js';
import type { AiPrincipal, AiServiceConfig } from './ai.types.js';
import type { LlmChatMessage, LlmProvider } from './providers/llm-provider.js';
import { sanitizeAiAnswer } from './safety/output-validator.js';
import {
  enforceReadOnlyInput,
  getAuthorizedAiDomains,
  resolveAiClusterScope,
} from './safety/permission-guard.js';
import { createErpToolRegistry, type ToolRegistry } from './tools/index.js';

export type AiAuditRecorder = (entry: {
  actorId: string;
  entityType: string;
  entityId: string;
  details: Record<string, unknown>;
}) => Promise<void>;

const defaultAuditRecorder: AiAuditRecorder = async (entry) => {
  if (!env.databaseUrl) {
    return;
  }
  await prisma.$transaction(async (tx) => {
    await recordAuditLog(tx, {
      actorId: entry.actorId,
      entityType: entry.entityType,
      entityId: entry.entityId,
      action: 'CREATE',
      changes: entry.details as never,
    });
  });
};

const DISCLAIMER =
  'Informational summary generated from authorized ERP records. Verify critical decisions before acting.';

function classifyLegacyIntent(question: string): string {
  const q = question.toLowerCase();
  if (q.includes('order')) return 'orders';
  if (q.includes('batch') || q.includes('production')) return 'production';
  if (q.includes('quality') || q.includes('inspection')) return 'quality';
  if (q.includes('earning') || q.includes('payment') || q.includes('artisan')) return 'payments';
  return 'summary';
}

function toLlmHistory(messages: readonly AiMessageDto[]): LlmChatMessage[] {
  return messages.map((m) =>
    m.role === 'USER'
      ? { role: 'user', content: m.content }
      : { role: 'assistant', content: m.content },
  );
}

export interface CopilotServiceDeps {
  llmProvider?: LlmProvider;
  toolRegistry?: ToolRegistry;
  conversationRepo?: AiConversationRepository;
  config?: Partial<AiServiceConfig>;
  auditRecorder?: AiAuditRecorder;
}

export class AiService {
  private readonly legacyProvider: AiProvider | undefined;
  private readonly legacyLoader: AiDataLoader | undefined;
  private readonly llmProvider: LlmProvider;
  private readonly toolRegistry: ToolRegistry;
  private readonly conversationRepo: AiConversationRepository;
  private readonly copilotGraph: ReturnType<typeof createCopilotGraph>;
  private readonly config: AiServiceConfig;
  private readonly auditRecorder: AiAuditRecorder;

  constructor(
    provider?: AiProvider,
    dataLoader?: AiDataLoader,
    config: Partial<AiServiceConfig> = {},
    auditRecorder: AiAuditRecorder = defaultAuditRecorder,
    copilotDeps: CopilotServiceDeps = {},
  ) {
    this.legacyProvider = provider;
    this.legacyLoader = dataLoader;
    this.llmProvider = copilotDeps.llmProvider ?? createDefaultLlmProvider();
    this.toolRegistry = copilotDeps.toolRegistry ?? createErpToolRegistry();
    this.conversationRepo =
      copilotDeps.conversationRepo ??
      (env.databaseUrl ? prismaAiConversationRepository : new InMemoryAiConversationRepository());
    this.copilotGraph = createCopilotGraph({
      llmProvider: this.llmProvider,
      toolRegistry: this.toolRegistry,
    });

    const isLegacy = Boolean(provider ?? dataLoader);
    this.config = {
      providerName:
        config.providerName ??
        copilotDeps.config?.providerName ??
        (isLegacy
          ? provider?.isConfigured
            ? 'configured-llm'
            : 'grounded-fallback'
          : this.llmProvider.providerName),
      model:
        config.model ??
        copilotDeps.config?.model ??
        (isLegacy ? (provider?.isConfigured ? env.geminiModel : null) : this.llmProvider.model),
      timeoutMs: config.timeoutMs ?? copilotDeps.config?.timeoutMs ?? env.aiTimeoutMs,
      auditEnabled: config.auditEnabled ?? copilotDeps.config?.auditEnabled ?? true,
    };
    this.auditRecorder = copilotDeps.auditRecorder ?? auditRecorder;
  }

  static createCopilot(deps: CopilotServiceDeps): AiService {
    return new AiService(undefined, undefined, deps.config, deps.auditRecorder, deps);
  }

  getStatus(principal: AiPrincipal): AiStatusResponse {
    const clusterScope = resolveAiClusterScope(principal);
    const configured = this.legacyProvider
      ? this.legacyProvider.isConfigured
      : this.llmProvider.isConfigured;

    return {
      status: configured ? 'ready' : 'fallback_only',
      providerConfigured: configured,
      providerName: this.config.providerName,
      model: this.config.model,
      readOnly: true,
      authorizedDomains: getAuthorizedAiDomains(principal.permissions),
      clusterScoped: clusterScope.mode !== 'ALL',
    };
  }

  async query(questionRaw: unknown, principal: AiPrincipal): Promise<AiQueryResponse> {
    const question = parseAiQueryQuestion(questionRaw);
    enforceReadOnlyInput(question);

    // Preserve explicit test/legacy injection path for backward compatibility.
    if (this.legacyProvider || this.legacyLoader) {
      return this.runLegacyQuery(question, principal);
    }

    const result = await this.copilotGraph.invoke({
      question,
      principal,
      history: [],
    });

    if (this.config.auditEnabled && principal.userId) {
      await this.tryRecordAudit({
        actorId: principal.userId,
        entityType: 'AiQuery',
        entityId: `query:${result.intent}`,
        details: {
          intent: result.intent,
          providerConfigured: this.llmProvider.isConfigured,
          providerStatus: result.providerStatus,
          toolsUsed: result.toolsUsed,
          verifiedCount: result.verifiedData.length,
        },
      });
    }

    return {
      answer: result.finalAnswer,
      intent: result.intent,
      providerConfigured: this.llmProvider.isConfigured,
      providerStatus: result.providerStatus,
      providerError: result.providerError,
      verifiedData: result.verifiedData,
      calculatedMetrics: result.calculatedMetrics,
      missingInformation: result.missingInformation,
      disclaimer: DISCLAIMER,
      sources: result.sources,
      toolsUsed: result.toolsUsed,
      retrievedAt: result.retrievedAt,
    };
  }

  async chat(bodyRaw: unknown, principal: AiPrincipal): Promise<AiChatResponse> {
    if (!principal.userId) {
      throw new UnauthorizedError('Authenticated user ID is required for conversations.');
    }

    const { conversationId, message } = parseAiChatBody(bodyRaw);
    enforceReadOnlyInput(message);

    let activeConversationId = conversationId;
    let priorHistory: LlmChatMessage[] = [];

    if (activeConversationId) {
      const existing = await this.conversationRepo.getConversation(
        activeConversationId,
        principal.userId,
      );
      priorHistory = toLlmHistory(existing.messages);
    } else {
      const created = await this.conversationRepo.createConversation({
        userId: principal.userId,
        clusterId: principal.clusterId,
        title: deriveConversationTitle(message),
      });
      activeConversationId = created.id;
    }

    const graphResult = await this.copilotGraph.invoke({
      question: message,
      principal,
      history: priorHistory,
    });

    const saved = await this.conversationRepo.appendMessagePair({
      conversationId: activeConversationId,
      userId: principal.userId,
      userContent: message,
      assistantContent: graphResult.finalAnswer,
      intent: graphResult.intent,
      providerConfigured: this.llmProvider.isConfigured,
      providerStatus: graphResult.providerStatus,
      providerError: graphResult.providerError,
      sources: graphResult.sources,
      toolsUsed: graphResult.toolsUsed,
      verifiedData: graphResult.verifiedData,
      calculatedMetrics: graphResult.calculatedMetrics,
      missingInformation: graphResult.missingInformation,
      retrievedAt: graphResult.retrievedAt,
    });

    if (this.config.auditEnabled) {
      await this.tryRecordAudit({
        actorId: principal.userId,
        entityType: 'AiChat',
        entityId: activeConversationId,
        details: {
          intent: graphResult.intent,
          providerConfigured: this.llmProvider.isConfigured,
          providerStatus: graphResult.providerStatus,
          toolsUsed: graphResult.toolsUsed,
          messageId: saved.assistantMessage.id,
        },
      });
    }

    return {
      conversation: saved.conversation,
      userMessage: saved.userMessage,
      assistantMessage: saved.assistantMessage,
      disclaimer: DISCLAIMER,
    };
  }

  async listConversations(principal: AiPrincipal): Promise<AiConversationSummaryDto[]> {
    if (!principal.userId) {
      throw new UnauthorizedError('Authenticated user ID is required.');
    }
    return this.conversationRepo.listConversations(principal.userId);
  }

  async getConversation(
    conversationId: string,
    principal: AiPrincipal,
  ): Promise<AiConversationDetailDto> {
    if (!principal.userId) {
      throw new UnauthorizedError('Authenticated user ID is required.');
    }
    return this.conversationRepo.getConversation(conversationId, principal.userId);
  }

  async deleteConversation(
    conversationId: string,
    principal: AiPrincipal,
  ): Promise<{ deleted: true; id: string }> {
    if (!principal.userId) {
      throw new UnauthorizedError('Authenticated user ID is required.');
    }
    await this.conversationRepo.archiveConversation(conversationId, principal.userId);

    if (this.config.auditEnabled) {
      await this.tryRecordAudit({
        actorId: principal.userId,
        entityType: 'AiConversation',
        entityId: conversationId,
        details: { action: 'ARCHIVE' },
      });
    }

    return { deleted: true, id: conversationId };
  }

  async recordFeedback(bodyRaw: unknown, principal: AiPrincipal): Promise<AiFeedbackResponse> {
    if (!principal.userId) {
      throw new UnauthorizedError('Authenticated user ID is required.');
    }

    const feedback = parseAiFeedbackBody(bodyRaw);
    const recordedAt = new Date().toISOString();

    await this.conversationRepo.saveFeedback({
      userId: principal.userId,
      rating: feedback.rating,
      ...(feedback.conversationId ? { conversationId: feedback.conversationId } : {}),
      ...(feedback.messageId ? { messageId: feedback.messageId } : {}),
      ...(feedback.comment ? { comment: feedback.comment } : {}),
    });

    if (this.config.auditEnabled) {
      await this.tryRecordAudit({
        actorId: principal.userId,
        entityType: 'AiFeedback',
        entityId: feedback.messageId ?? feedback.conversationId ?? `feedback:${recordedAt}`,
        details: {
          rating: feedback.rating,
          hasComment: Boolean(feedback.comment),
          conversationId: feedback.conversationId ?? null,
        },
      });
    }

    return {
      recorded: true,
      rating: feedback.rating,
      recordedAt,
    };
  }

  private async runLegacyQuery(question: string, principal: AiPrincipal): Promise<AiQueryResponse> {
    const intent = classifyLegacyIntent(question);
    if (!this.legacyLoader) {
      throw new Error('Legacy AI loader is not configured.');
    }
    const context = await this.legacyLoader(intent, principal);
    const retrievedAt = context.retrievedAt ?? new Date().toISOString();
    const contextSummary = [...context.calculatedMetrics, ...context.verifiedData].join('; ');
    const providerConfigured = this.legacyProvider?.isConfigured ?? false;

    let rawAnswer: string;
    let providerFailed = false;
    try {
      rawAnswer = this.legacyProvider
        ? await this.legacyProvider.generateAnswer({ question, intent, contextSummary })
        : contextSummary ||
          'No authorized ERP records matched your question. Live AI provider is not configured; this response is generated from verified server-side queries only.';
    } catch {
      providerFailed = true;
      rawAnswer =
        contextSummary ||
        'AI provider is temporarily unavailable and no authorized records were retrieved.';
    }

    const answer = sanitizeAiAnswer(
      rawAnswer,
      contextSummary || 'No authorized ERP records matched your question.',
    );

    if (this.config.auditEnabled && principal.userId) {
      await this.tryRecordAudit({
        actorId: principal.userId,
        entityType: 'AiQuery',
        entityId: `query:${intent}`,
        details: {
          intent,
          providerConfigured,
          providerFailed,
          verifiedCount: context.verifiedData.length,
          metricCount: context.calculatedMetrics.length,
        },
      });
    }

    return {
      answer,
      intent,
      providerConfigured,
      verifiedData: context.verifiedData,
      calculatedMetrics: context.calculatedMetrics,
      missingInformation: context.missingInformation,
      disclaimer: DISCLAIMER,
      ...(context.sources ? { sources: context.sources } : {}),
      retrievedAt,
    };
  }

  private async tryRecordAudit(entry: {
    actorId: string;
    entityType: string;
    entityId: string;
    details: Record<string, unknown>;
  }): Promise<void> {
    try {
      await this.auditRecorder(entry);
    } catch {
      // Audit logging failure should not leak internals or crash read-only queries.
    }
  }
}
