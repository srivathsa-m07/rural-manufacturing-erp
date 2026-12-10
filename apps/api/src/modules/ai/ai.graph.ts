import { END, START, StateGraph } from '@langchain/langgraph';
import { buildCopilotSystemPrompt } from './ai.prompts.js';
import { CopilotGraphAnnotation, type CopilotGraphState } from './ai.state.js';
import {
  LlmProviderError,
  type LlmChatMessage,
  type LlmProvider,
} from './providers/llm-provider.js';
import { sanitizeAiAnswer } from './safety/output-validator.js';
import type { ToolRegistry } from './tools/tool-registry.js';

export const MAX_TOOL_STEPS = 4;

interface FallbackToolPlan {
  intent: string;
  isGreeting?: boolean;
  calls: Array<{ name: string; args: Record<string, unknown> }>;
}

const GREETING_PATTERN =
  /^(hi|hello|hey|good\s+(morning|afternoon|evening)|help|what\s+can\s+you\s+do|who\s+are\s+you)[!.\s?]*$/i;

function inferFallbackToolPlan(
  question: string,
  history: readonly LlmChatMessage[],
  availableToolNames: ReadonlySet<string>,
): FallbackToolPlan {
  const trimmed = question.trim();
  if (GREETING_PATTERN.test(trimmed)) {
    return { intent: 'general', isGreeting: true, calls: [] };
  }

  let q = trimmed.toLowerCase();
  // Enrich short pronoun follow-ups with the previous user message context.
  if (/\b(them|those|these|it|that|overdue|more|details)\b/i.test(trimmed)) {
    const prevUser = [...history].reverse().find((m) => m.role === 'user');
    if (prevUser) {
      q = `${prevUser.content.toLowerCase()} ${q}`;
    }
  }

  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  let intent = 'summary';

  const addIfAvailable = (name: string, args: Record<string, unknown> = {}) => {
    if (availableToolNames.has(name) && !calls.some((c) => c.name === name)) {
      calls.push({ name, args });
    }
  };

  const orderMatch = /\b(SO-[A-Z0-9-]+)\b/i.exec(trimmed);
  if (orderMatch?.[1]) {
    intent = 'orders';
    addIfAvailable('get_order_details', { orderNumber: orderMatch[1] });
  }

  const batchMatch = /\b(BATCH-[A-Z0-9-]+)\b/i.exec(trimmed);
  if (batchMatch?.[1]) {
    intent = 'production';
    addIfAvailable('get_batch_details', { batchNumber: batchMatch[1] });
  }

  const qiMatch = /\b(QI-[A-Z0-9-]+)\b/i.exec(trimmed);
  if (qiMatch?.[1]) {
    intent = 'quality';
    addIfAvailable('get_quality_inspection_details', { inspectionNumber: qiMatch[1] });
  }

  if (/\b(reorder|low\s+stock|threshold|thresholds)\b/i.test(q)) {
    intent = 'inventory';
    addIfAvailable('get_reorder_alerts');
  }
  if (/\b(movement|movements|stock\s+history|receipt|receipts|issue|issued)\b/i.test(q)) {
    intent = 'inventory';
    addIfAvailable('get_stock_movement_history');
  }
  if (/\b(inventory|stock|balance|balances)\b/i.test(q)) {
    intent = 'inventory';
    addIfAvailable('get_inventory_balance');
  }
  if (/\b(bom|bill\s+of\s+materials?|requirement|requirements|shortage|shortages)\b/i.test(q)) {
    intent = 'bom';
    const skuMatch = /\b(PRD-[A-Z0-9-]+)\b/i.exec(trimmed);
    const unitsMatch = /\b(\d+)\s*(?:unit|units|pcs|pieces)\b/i.exec(trimmed);
    addIfAvailable('calculate_bom_requirements', {
      ...(skuMatch?.[1] ? { productQuery: skuMatch[1] } : {}),
      ...(unitsMatch?.[1] ? { targetUnits: Number(unitsMatch[1]) } : {}),
    });
  }
  if (/\b(risk|risks|overdue|delay|delayed)\b/i.test(q)) {
    intent = 'orders';
    addIfAvailable('get_order_risks');
  }
  if (/\b(order|orders|dispatch|dispatches|customer|customers)\b/i.test(q)) {
    if (/\b(purchase|po|pos|supplier|suppliers)\b/i.test(q)) {
      intent = 'procurement';
      addIfAvailable('get_purchase_order_summary');
    } else {
      intent = 'orders';
      addIfAvailable('get_order_summary');
    }
  }
  if (/\b(purchase|procurement|supplier|suppliers|po|pos)\b/i.test(q)) {
    intent = 'procurement';
    addIfAvailable('get_purchase_order_summary');
  }
  if (/\b(batch|batches|production|plan|plans)\b/i.test(q)) {
    intent = 'production';
    addIfAvailable('get_production_summary');
  }
  if (/\b(quality|inspection|inspections|reject|rejected|rework)\b/i.test(q)) {
    intent = 'quality';
    addIfAvailable('get_quality_summary');
  }
  if (/\b(attendance|artisan|artisans|work\s+logs?)\b/i.test(q)) {
    intent = 'artisans';
    addIfAvailable('get_artisan_work_summary');
  }
  if (/\b(earning|earnings|wage|wages)\b/i.test(q)) {
    intent = 'payments';
    addIfAvailable('get_earnings_summary');
  }
  if (/\b(payment|payments|payout|payouts|finance|paid)\b/i.test(q)) {
    intent = 'payments';
    addIfAvailable('get_payment_summary');
  }
  if ((q.startsWith('search ') || q.startsWith('find ')) && calls.length === 0) {
    intent = 'search';
    const queryTerm = trimmed.replace(/^(search|find)\s+(?:for\s+)?/i, '').trim();
    if (queryTerm) {
      addIfAvailable('search_erp_records', { query: queryTerm });
    }
  }

  if (calls.length === 0) {
    intent = 'summary';
    addIfAvailable('get_order_summary');
    addIfAvailable('get_reorder_alerts');
    addIfAvailable('get_production_summary');
    addIfAvailable('get_quality_summary');
    addIfAvailable('get_earnings_summary');
  }

  return { intent, calls };
}

export interface CopilotGraphDeps {
  llmProvider: LlmProvider;
  toolRegistry: ToolRegistry;
}

export function createCopilotGraph(deps: CopilotGraphDeps) {
  const workflow = new StateGraph(CopilotGraphAnnotation)
    .addNode('load_context', (state: CopilotGraphState) => {
      const authorized = deps.toolRegistry.getAuthorizedTools(state.principal);
      const historyTail = state.history.slice(-10);
      const messages: LlmChatMessage[] = [
        ...historyTail,
        { role: 'user', content: state.question },
      ];

      const missingInfo =
        authorized.length === 0
          ? [
              'Your account currently has no read permissions or cluster scope for ERP data queries.',
            ]
          : [];

      return {
        messages,
        pendingToolCalls: [],
        stepCount: 0,
        missingInformation: missingInfo,
        retrievedAt: new Date().toISOString(),
      };
    })
    .addNode('agent_reason', async (state: CopilotGraphState) => {
      if (!deps.llmProvider.isConfigured) {
        return {
          providerStatus: 'unconfigured' as const,
          providerError:
            'Live Gemini LLM credentials are not configured on the backend; showing grounded ERP tool results.',
        };
      }

      const authorizedTools = deps.toolRegistry.getAuthorizedTools(state.principal);
      const declarations = deps.toolRegistry.getAuthorizedDeclarations(state.principal);
      const systemInstruction = buildCopilotSystemPrompt(
        state.principal,
        authorizedTools.map((t) => t.name),
      );

      try {
        const output = await deps.llmProvider.generate({
          systemInstruction,
          messages: state.messages,
          tools: declarations,
          temperature: 0.1,
        });

        if (output.toolCalls.length > 0 && state.stepCount < MAX_TOOL_STEPS) {
          const assistantTurn: LlmChatMessage = {
            role: 'assistant',
            content: output.text,
            toolCalls: output.toolCalls,
            ...(output.rawModelContent !== undefined
              ? { rawModelContent: output.rawModelContent }
              : {}),
          };

          const firstTool = output.toolCalls[0];
          const inferredIntent = firstTool
            ? (deps.toolRegistry.getTool(firstTool.name)?.module ?? state.intent)
            : state.intent;

          return {
            messages: [...state.messages, assistantTurn],
            pendingToolCalls: output.toolCalls,
            providerStatus: 'live' as const,
            providerError: null,
            intent: inferredIntent,
          };
        }

        const fallbackFromTools = [...state.calculatedMetrics, ...state.verifiedData].join('; ');
        return {
          draftAnswer:
            output.text ||
            fallbackFromTools ||
            'I checked your authorized ERP records, and no matching items were found.',
          pendingToolCalls: [],
          providerStatus: 'live' as const,
          providerError: null,
        };
      } catch (err: unknown) {
        const message =
          err instanceof LlmProviderError
            ? err.message
            : 'Live LLM provider is temporarily unavailable.';
        return {
          providerStatus: 'fallback_on_error' as const,
          providerError: message,
          pendingToolCalls: [],
        };
      }
    })
    .addNode('execute_tools', async (state: CopilotGraphState) => {
      const nextMessages = [...state.messages];
      const toolsUsed: string[] = [];
      const verifiedData: string[] = [];
      const calculatedMetrics: string[] = [];
      const missingInformation: string[] = [];
      const sources = [];
      let latestTimestamp = state.retrievedAt;

      for (const call of state.pendingToolCalls) {
        const res = await deps.toolRegistry.executeTool(call.name, call.args, state.principal);
        if (res.ok) {
          toolsUsed.push(res.toolName);
          verifiedData.push(...res.output.verifiedFacts);
          calculatedMetrics.push(...res.output.calculatedMetrics);
          missingInformation.push(...res.output.missingInformation);
          sources.push(...res.output.sources);
          latestTimestamp = res.output.retrievedAt;
          nextMessages.push({
            role: 'tool',
            toolName: call.name,
            toolCallId: call.id,
            result: {
              summary: res.output.summary,
              data: res.output.data,
              retrievedAt: res.output.retrievedAt,
              missingInformation: res.output.missingInformation,
            },
          });
        } else {
          if (res.missingInformation) {
            missingInformation.push(res.missingInformation);
          }
          nextMessages.push({
            role: 'tool',
            toolName: call.name,
            toolCallId: call.id,
            result: {
              error: res.errorCode,
              message: res.message,
            },
          });
        }
      }

      return {
        messages: nextMessages,
        pendingToolCalls: [],
        stepCount: state.stepCount + 1,
        toolsUsed,
        verifiedData,
        calculatedMetrics,
        missingInformation,
        sources,
        retrievedAt: latestTimestamp,
      };
    })
    .addNode('deterministic_fallback', async (state: CopilotGraphState) => {
      const authorizedTools = deps.toolRegistry.getAuthorizedTools(state.principal);
      const availableSet = new Set(authorizedTools.map((t) => t.name));

      // If tools already ran during this turn before the LLM errored on final synthesis, reuse them.
      if (state.toolsUsed.length > 0) {
        const parts: string[] = [];
        if (state.calculatedMetrics.length > 0) {
          parts.push(...state.calculatedMetrics.slice(0, 8).map((m) => `- ${m}`));
        }
        if (state.verifiedData.length > 0) {
          parts.push(...state.verifiedData.slice(0, 10).map((d) => `- ${d}`));
        }
        const notice = state.providerError ? `${state.providerError}\n\n` : '';
        return {
          draftAnswer:
            parts.length > 0
              ? `${notice}Verified ERP records:\n${parts.join('\n')}`
              : `${notice}No authorized ERP records matched your query.`,
        };
      }

      const plan = inferFallbackToolPlan(state.question, state.history, availableSet);
      if (plan.isGreeting) {
        return {
          intent: 'general',
          draftAnswer:
            "Hello! I'm Kottravai AI, your read-only ERP operational assistant. Ask me about orders, inventory reorder alerts, BOM shortages, purchase orders, production batches, quality inspections, artisans, or earnings.",
        };
      }

      const toolsUsed: string[] = [];
      const verifiedData: string[] = [];
      const calculatedMetrics: string[] = [];
      const missingInformation: string[] = [];
      const sources = [];
      const summaries: string[] = [];
      let latestTimestamp = state.retrievedAt;

      for (const call of plan.calls) {
        const res = await deps.toolRegistry.executeTool(call.name, call.args, state.principal);
        if (res.ok) {
          toolsUsed.push(res.toolName);
          summaries.push(res.output.summary);
          verifiedData.push(...res.output.verifiedFacts);
          calculatedMetrics.push(...res.output.calculatedMetrics);
          missingInformation.push(...res.output.missingInformation);
          sources.push(...res.output.sources);
          latestTimestamp = res.output.retrievedAt;
        } else if (res.missingInformation) {
          missingInformation.push(res.missingInformation);
        }
      }

      const sections: string[] = [];
      if (summaries.length > 0) {
        sections.push(summaries.join('\n'));
      }
      if (calculatedMetrics.length > 0) {
        sections.push(
          `Key metrics:\n${calculatedMetrics
            .slice(0, 8)
            .map((m) => `- ${m}`)
            .join('\n')}`,
        );
      }
      if (verifiedData.length > 0) {
        sections.push(
          `Matching records:\n${verifiedData
            .slice(0, 12)
            .map((d) => `- ${d}`)
            .join('\n')}`,
        );
      }

      const groundedText =
        sections.length > 0
          ? sections.join('\n\n')
          : 'No authorized ERP records matched your question (or your role lacks read permissions for that domain).';

      return {
        intent: plan.intent,
        toolsUsed,
        verifiedData,
        calculatedMetrics,
        missingInformation,
        sources,
        retrievedAt: latestTimestamp,
        draftAnswer: groundedText,
      };
    })
    .addNode('finalize_answer', (state: CopilotGraphState) => {
      const fallbackText =
        [...state.calculatedMetrics, ...state.verifiedData].join('; ') ||
        'No authorized ERP records matched your question.';
      const finalAnswer = sanitizeAiAnswer(state.draftAnswer, fallbackText);
      return {
        finalAnswer,
      };
    })
    .addEdge(START, 'load_context')
    .addEdge('load_context', 'agent_reason')
    .addConditionalEdges(
      'agent_reason',
      (state: CopilotGraphState) => {
        if (
          state.providerStatus === 'unconfigured' ||
          state.providerStatus === 'fallback_on_error'
        ) {
          return 'deterministic_fallback';
        }
        if (state.pendingToolCalls.length > 0) {
          return 'execute_tools';
        }
        return 'finalize_answer';
      },
      {
        deterministic_fallback: 'deterministic_fallback',
        execute_tools: 'execute_tools',
        finalize_answer: 'finalize_answer',
      },
    )
    .addEdge('execute_tools', 'agent_reason')
    .addEdge('deterministic_fallback', 'finalize_answer')
    .addEdge('finalize_answer', END);

  return workflow.compile();
}
