import type { AiSourceReference } from '@kottravai/shared';
import { z } from 'zod';
import type { Permission } from '../../auth/permissions.js';
import type { AiPrincipal } from '../ai.types.js';
import type { LlmToolDeclaration } from '../providers/llm-provider.js';
import { hasAiPermission, resolveAiClusterScope } from '../safety/permission-guard.js';

export interface ErpToolExecutionOutput {
  summary: string;
  data: Record<string, unknown>;
  verifiedFacts: string[];
  calculatedMetrics: string[];
  sources: AiSourceReference[];
  missingInformation: string[];
  retrievedAt: string;
}

export interface ErpToolDefinition<TSchema extends z.ZodType = z.ZodType> {
  readonly name: string;
  readonly description: string;
  readonly module: string;
  readonly requiredPermissions: readonly Permission[];
  readonly clusterScoped: boolean;
  readonly inputSchema: TSchema;
  execute(input: z.infer<TSchema>, principal: AiPrincipal): Promise<ErpToolExecutionOutput>;
}

export type ErpToolExecutionResult =
  | {
      ok: true;
      toolName: string;
      output: ErpToolExecutionOutput;
    }
  | {
      ok: false;
      toolName: string;
      errorCode:
        | 'UNKNOWN_TOOL'
        | 'PERMISSION_DENIED'
        | 'CLUSTER_DENIED'
        | 'INVALID_INPUT'
        | 'EXECUTION_ERROR';
      message: string;
      missingInformation?: string;
    };

export function sanitizeUntrustedText(
  text: string | null | undefined,
  maxLength = 200,
): string | null {
  if (!text) return null;
  // Strip control characters and flatten excessive whitespace so DB notes cannot mimic prompt blocks.
  const cleaned = text
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength)}...` : cleaned;
}

function zodToToolJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const jsonSchema = z.toJSONSchema(schema) as Record<string, unknown>;
  const { $schema: _ignored, ...rest } = jsonSchema;
  return rest;
}

export class ToolRegistry {
  private readonly tools = new Map<string, ErpToolDefinition>();

  register<TSchema extends z.ZodType>(tool: ErpToolDefinition<TSchema>): void {
    if (this.tools.has(tool.name)) {
      throw new Error(`Duplicate AI tool registration: "${tool.name}"`);
    }
    this.tools.set(tool.name, tool);
  }

  registerMany(tools: readonly ErpToolDefinition[]): void {
    for (const tool of tools) {
      this.register(tool);
    }
  }

  listToolNames(): string[] {
    return [...this.tools.keys()];
  }

  getTool(name: string): ErpToolDefinition | undefined {
    return this.tools.get(name);
  }

  getAuthorizedTools(principal: AiPrincipal): ErpToolDefinition[] {
    const clusterScope = resolveAiClusterScope(principal);
    return [...this.tools.values()].filter((tool) => {
      const hasPerms = tool.requiredPermissions.every((perm) => hasAiPermission(principal, perm));
      if (!hasPerms) return false;
      if (tool.clusterScoped && clusterScope.mode === 'DENIED') return false;
      return true;
    });
  }

  getAuthorizedDeclarations(principal: AiPrincipal): LlmToolDeclaration[] {
    return this.getAuthorizedTools(principal).map((tool) => ({
      name: tool.name,
      description: tool.description,
      parametersJsonSchema: zodToToolJsonSchema(tool.inputSchema),
    }));
  }

  async executeTool(
    name: string,
    rawArgs: unknown,
    principal: AiPrincipal,
  ): Promise<ErpToolExecutionResult> {
    const tool = this.tools.get(name);
    if (!tool) {
      return {
        ok: false,
        toolName: name,
        errorCode: 'UNKNOWN_TOOL',
        message: `Tool "${name}" is not registered.`,
      };
    }

    for (const perm of tool.requiredPermissions) {
      if (!hasAiPermission(principal, perm)) {
        const msg = `Access denied: missing "${perm}" permission for ${tool.module}.`;
        return {
          ok: false,
          toolName: name,
          errorCode: 'PERMISSION_DENIED',
          message: msg,
          missingInformation: msg,
        };
      }
    }

    if (tool.clusterScoped && resolveAiClusterScope(principal).mode === 'DENIED') {
      const msg = `Access denied: ${tool.module} data requires an assigned artisan cluster or cluster:read_all permission.`;
      return {
        ok: false,
        toolName: name,
        errorCode: 'CLUSTER_DENIED',
        message: msg,
        missingInformation: msg,
      };
    }

    const parsed = tool.inputSchema.safeParse(rawArgs ?? {});
    if (!parsed.success) {
      const issueSummary = parsed.error.issues
        .map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`)
        .join('; ');
      return {
        ok: false,
        toolName: name,
        errorCode: 'INVALID_INPUT',
        message: `Invalid arguments for tool "${name}": ${issueSummary}`,
      };
    }

    try {
      const output = await tool.execute(parsed.data, principal);
      return {
        ok: true,
        toolName: name,
        output,
      };
    } catch (err: unknown) {
      const safeMsg =
        err instanceof Error && err.name === 'NotFoundError'
          ? err.message
          : `Unable to retrieve data from ${tool.module} at this time.`;
      return {
        ok: false,
        toolName: name,
        errorCode: 'EXECUTION_ERROR',
        message: safeMsg,
      };
    }
  }
}
