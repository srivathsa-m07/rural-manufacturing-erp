import type {
  AiConversationDetailDto,
  AiConversationSummaryDto,
  AiFeedbackRating,
  AiMessageDto,
  AiProviderStatus,
  AiSourceReference,
} from '@kottravai/shared';
import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { NotFoundError } from '../../lib/http.js';
import { prisma } from '../../lib/prisma.js';

export interface AppendMessagePairInput {
  conversationId: string;
  userId: string;
  userContent: string;
  assistantContent: string;
  intent: string;
  providerConfigured: boolean;
  providerStatus: AiProviderStatus;
  providerError: string | null;
  sources: readonly AiSourceReference[];
  toolsUsed: readonly string[];
  verifiedData: readonly string[];
  calculatedMetrics: readonly string[];
  missingInformation: readonly string[];
  retrievedAt: string;
}

export interface SaveFeedbackInput {
  userId: string;
  conversationId?: string;
  messageId?: string;
  rating: AiFeedbackRating;
  comment?: string;
}

export interface AiConversationRepository {
  createConversation(input: {
    userId: string;
    clusterId: string | null;
    title: string;
  }): Promise<AiConversationSummaryDto>;
  listConversations(userId: string): Promise<AiConversationSummaryDto[]>;
  getConversation(conversationId: string, userId: string): Promise<AiConversationDetailDto>;
  archiveConversation(conversationId: string, userId: string): Promise<void>;
  appendMessagePair(input: AppendMessagePairInput): Promise<{
    conversation: AiConversationSummaryDto;
    userMessage: AiMessageDto;
    assistantMessage: AiMessageDto;
  }>;
  saveFeedback(input: SaveFeedbackInput): Promise<void>;
}

export function deriveConversationTitle(firstMessage: string): string {
  const normalized = firstMessage.replace(/\s+/g, ' ').trim();
  if (normalized.length <= 60) {
    return normalized || 'New conversation';
  }
  return `${normalized.slice(0, 57)}...`;
}

function parseJsonArray<T>(raw: unknown): T[] {
  return Array.isArray(raw) ? (raw as T[]) : [];
}

function parseProviderStatus(raw: string | null): AiProviderStatus | null {
  if (raw === 'live' || raw === 'unconfigured' || raw === 'fallback_on_error') {
    return raw;
  }
  return null;
}

function mapPrismaMessage(row: {
  id: string;
  conversationId: string;
  role: 'USER' | 'ASSISTANT';
  content: string;
  intent: string | null;
  providerConfigured: boolean;
  providerStatus: string | null;
  providerError: string | null;
  sourcesJson: unknown;
  toolsUsedJson: unknown;
  verifiedDataJson: unknown;
  calculatedMetricsJson: unknown;
  missingInfoJson: unknown;
  retrievedAt: Date | null;
  createdAt: Date;
}): AiMessageDto {
  return {
    id: row.id,
    conversationId: row.conversationId,
    role: row.role,
    content: row.content,
    intent: row.intent,
    providerConfigured: row.providerConfigured,
    providerStatus: parseProviderStatus(row.providerStatus),
    providerError: row.providerError,
    sources: parseJsonArray<AiSourceReference>(row.sourcesJson),
    toolsUsed: parseJsonArray<string>(row.toolsUsedJson),
    verifiedData: parseJsonArray<string>(row.verifiedDataJson),
    calculatedMetrics: parseJsonArray<string>(row.calculatedMetricsJson),
    missingInformation: parseJsonArray<string>(row.missingInfoJson),
    retrievedAt: row.retrievedAt ? row.retrievedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export const prismaAiConversationRepository: AiConversationRepository = {
  async createConversation(input) {
    const created = await prisma.aiConversation.create({
      data: {
        userId: input.userId,
        clusterId: input.clusterId,
        title: input.title,
      },
    });
    return {
      id: created.id,
      title: created.title,
      messageCount: 0,
      lastMessagePreview: null,
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    };
  },

  async listConversations(userId) {
    const rows = await prisma.aiConversation.findMany({
      where: { userId, isArchived: false },
      include: {
        _count: { select: { messages: true } },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { content: true },
        },
      },
      orderBy: { updatedAt: 'desc' },
      take: 50,
    });

    return rows.map((row) => {
      const last = row.messages[0]?.content ?? null;
      return {
        id: row.id,
        title: row.title,
        messageCount: row._count.messages,
        lastMessagePreview: last ? (last.length > 80 ? `${last.slice(0, 77)}...` : last) : null,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      };
    });
  },

  async getConversation(conversationId, userId) {
    const row = await prisma.aiConversation.findFirst({
      where: { id: conversationId, userId, isArchived: false },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          take: 100,
        },
      },
    });

    if (!row) {
      throw new NotFoundError('AI conversation not found.');
    }

    return {
      id: row.id,
      title: row.title,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      messages: row.messages.map(mapPrismaMessage),
    };
  },

  async archiveConversation(conversationId, userId) {
    const existing = await prisma.aiConversation.findFirst({
      where: { id: conversationId, userId, isArchived: false },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundError('AI conversation not found.');
    }

    await prisma.aiConversation.update({
      where: { id: existing.id },
      data: { isArchived: true },
    });
  },

  async appendMessagePair(input) {
    return prisma.$transaction(async (tx) => {
      const conv = await tx.aiConversation.findFirst({
        where: { id: input.conversationId, userId: input.userId, isArchived: false },
      });
      if (!conv) {
        throw new NotFoundError('AI conversation not found.');
      }

      const userRow = await tx.aiMessage.create({
        data: {
          conversationId: conv.id,
          role: 'USER',
          content: input.userContent,
        },
      });

      const assistantRow = await tx.aiMessage.create({
        data: {
          conversationId: conv.id,
          role: 'ASSISTANT',
          content: input.assistantContent,
          intent: input.intent,
          providerConfigured: input.providerConfigured,
          providerStatus: input.providerStatus,
          providerError: input.providerError,
          sourcesJson: input.sources as unknown as Prisma.InputJsonValue,
          toolsUsedJson: [...input.toolsUsed],
          verifiedDataJson: [...input.verifiedData],
          calculatedMetricsJson: [...input.calculatedMetrics],
          missingInfoJson: [...input.missingInformation],
          retrievedAt: new Date(input.retrievedAt),
        },
      });

      const updatedConv = await tx.aiConversation.update({
        where: { id: conv.id },
        data: { updatedAt: new Date() },
        include: { _count: { select: { messages: true } } },
      });

      return {
        conversation: {
          id: updatedConv.id,
          title: updatedConv.title,
          messageCount: updatedConv._count.messages,
          lastMessagePreview:
            input.assistantContent.length > 80
              ? `${input.assistantContent.slice(0, 77)}...`
              : input.assistantContent,
          createdAt: updatedConv.createdAt.toISOString(),
          updatedAt: updatedConv.updatedAt.toISOString(),
        },
        userMessage: mapPrismaMessage(userRow),
        assistantMessage: mapPrismaMessage(assistantRow),
      };
    });
  },

  async saveFeedback(input) {
    let validConversationId: string | null = null;
    if (input.conversationId) {
      const conv = await prisma.aiConversation.findFirst({
        where: { id: input.conversationId, userId: input.userId, isArchived: false },
        select: { id: true },
      });
      if (!conv) {
        throw new NotFoundError('AI conversation not found.');
      }
      validConversationId = conv.id;
    }

    let validMessageId: string | null = null;
    if (input.messageId) {
      const msg = await prisma.aiMessage.findFirst({
        where: {
          id: input.messageId,
          conversation: { userId: input.userId, isArchived: false },
        },
        select: { id: true },
      });
      if (!msg) {
        throw new NotFoundError('AI message not found.');
      }
      validMessageId = msg.id;
    }

    await prisma.aiFeedback.create({
      data: {
        userId: input.userId,
        conversationId: validConversationId,
        messageId: validMessageId,
        rating: input.rating,
        comment: input.comment ?? null,
      },
    });
  },
};

interface StoredInMemoryConversation {
  id: string;
  userId: string;
  clusterId: string | null;
  title: string;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
  messages: AiMessageDto[];
}

export class InMemoryAiConversationRepository implements AiConversationRepository {
  private readonly conversations = new Map<string, StoredInMemoryConversation>();
  private readonly feedbacks: SaveFeedbackInput[] = [];

  createConversation(input: {
    userId: string;
    clusterId: string | null;
    title: string;
  }): Promise<AiConversationSummaryDto> {
    const now = new Date().toISOString();
    const id = randomUUID();
    const conv: StoredInMemoryConversation = {
      id,
      userId: input.userId,
      clusterId: input.clusterId,
      title: input.title,
      isArchived: false,
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    this.conversations.set(id, conv);
    return Promise.resolve({
      id,
      title: conv.title,
      messageCount: 0,
      lastMessagePreview: null,
      createdAt: now,
      updatedAt: now,
    });
  }

  listConversations(userId: string): Promise<AiConversationSummaryDto[]> {
    const list = [...this.conversations.values()]
      .filter((c) => c.userId === userId && !c.isArchived)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((c) => {
        const last = c.messages.at(-1)?.content ?? null;
        return {
          id: c.id,
          title: c.title,
          messageCount: c.messages.length,
          lastMessagePreview: last ? (last.length > 80 ? `${last.slice(0, 77)}...` : last) : null,
          createdAt: c.createdAt,
          updatedAt: c.updatedAt,
        };
      });
    return Promise.resolve(list);
  }

  getConversation(conversationId: string, userId: string): Promise<AiConversationDetailDto> {
    const conv = this.conversations.get(conversationId);
    if (!conv || conv.userId !== userId || conv.isArchived) {
      return Promise.reject(new NotFoundError('AI conversation not found.'));
    }
    return Promise.resolve({
      id: conv.id,
      title: conv.title,
      createdAt: conv.createdAt,
      updatedAt: conv.updatedAt,
      messages: [...conv.messages],
    });
  }

  archiveConversation(conversationId: string, userId: string): Promise<void> {
    const conv = this.conversations.get(conversationId);
    if (!conv || conv.userId !== userId || conv.isArchived) {
      return Promise.reject(new NotFoundError('AI conversation not found.'));
    }
    conv.isArchived = true;
    return Promise.resolve();
  }

  appendMessagePair(input: AppendMessagePairInput): Promise<{
    conversation: AiConversationSummaryDto;
    userMessage: AiMessageDto;
    assistantMessage: AiMessageDto;
  }> {
    const conv = this.conversations.get(input.conversationId);
    if (!conv || conv.userId !== input.userId || conv.isArchived) {
      return Promise.reject(new NotFoundError('AI conversation not found.'));
    }

    const nowUser = new Date().toISOString();
    const userMessage: AiMessageDto = {
      id: randomUUID(),
      conversationId: conv.id,
      role: 'USER',
      content: input.userContent,
      intent: null,
      providerConfigured: false,
      providerStatus: null,
      providerError: null,
      sources: [],
      toolsUsed: [],
      verifiedData: [],
      calculatedMetrics: [],
      missingInformation: [],
      retrievedAt: null,
      createdAt: nowUser,
    };

    const nowAssistant = new Date().toISOString();
    const assistantMessage: AiMessageDto = {
      id: randomUUID(),
      conversationId: conv.id,
      role: 'ASSISTANT',
      content: input.assistantContent,
      intent: input.intent,
      providerConfigured: input.providerConfigured,
      providerStatus: input.providerStatus,
      providerError: input.providerError,
      sources: [...input.sources],
      toolsUsed: [...input.toolsUsed],
      verifiedData: [...input.verifiedData],
      calculatedMetrics: [...input.calculatedMetrics],
      missingInformation: [...input.missingInformation],
      retrievedAt: input.retrievedAt,
      createdAt: nowAssistant,
    };

    conv.messages.push(userMessage, assistantMessage);
    conv.updatedAt = nowAssistant;

    return Promise.resolve({
      conversation: {
        id: conv.id,
        title: conv.title,
        messageCount: conv.messages.length,
        lastMessagePreview:
          input.assistantContent.length > 80
            ? `${input.assistantContent.slice(0, 77)}...`
            : input.assistantContent,
        createdAt: conv.createdAt,
        updatedAt: conv.updatedAt,
      },
      userMessage,
      assistantMessage,
    });
  }

  saveFeedback(input: SaveFeedbackInput): Promise<void> {
    if (input.conversationId) {
      const conv = this.conversations.get(input.conversationId);
      if (!conv || conv.userId !== input.userId || conv.isArchived) {
        return Promise.reject(new NotFoundError('AI conversation not found.'));
      }
      if (input.messageId && !conv.messages.some((m) => m.id === input.messageId)) {
        return Promise.reject(new NotFoundError('AI message not found.'));
      }
    }
    this.feedbacks.push(input);
    return Promise.resolve();
  }
}
