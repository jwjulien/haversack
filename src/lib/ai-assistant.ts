import { z } from 'zod';
import {
  createPocketBaseDataSource,
  type HaversackDataSource,
  type McpChangeSetRecord,
} from '@/mcp/data';
import { createHaversackMcpTools, type HaversackMcpTool } from '@/mcp/tools';
import {
  callGeminiProxy,
  type AiChatMessage,
  type AiToolTrace,
  type ProposedChangeSetRef,
} from './pb-ai';
import { notifyChangeSetsChanged } from './pb-change-sets';
import { activeHouseholdId } from './pb-households';
import { pb } from './pocketbase';

export interface GeminiFunctionDeclaration {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

interface GeminiPart {
  text?: string;
  functionCall?: {
    name: string;
    args?: Record<string, unknown>;
  };
  functionResponse?: {
    name: string;
    response: Record<string, unknown>;
  };
}

interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

interface GeminiResponse {
  candidates?: Array<{
    content?: {
      role?: string;
      parts?: GeminiPart[];
    };
    finishReason?: string;
  }>;
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

export interface AssistantPageContext {
  pathname: string;
  tripId?: string | null;
  destinationId?: string | null;
}

export interface AssistantTurnResult {
  text: string;
  toolTraces: AiToolTrace[];
  proposedChangeSets: ProposedChangeSetRef[];
}

export type GeminiGenerateFn = (payload: Record<string, unknown>) => Promise<Record<string, unknown>>;

const MAX_TOOL_ROUNDS = 8;

/**
 * Normalizes a Zod-generated JSON Schema into the OpenAPI 3.0 subset accepted by
 * Gemini's `functionDeclarations[].parameters`.
 */
function sanitizeSchemaForGemini(node: unknown): Record<string, unknown> {
  if (!node || typeof node !== 'object' || Array.isArray(node)) {
    return { type: 'object', properties: {} };
  }

  const src = node as Record<string, unknown>;

  // Collapse anyOf: [T, { type: "null" }] -> { ...T, nullable: true }
  if (Array.isArray(src.anyOf)) {
    const nonNull = src.anyOf.filter(
      (branch) => !(branch && typeof branch === 'object' && (branch as Record<string, unknown>).type === 'null'),
    );
    const hasNull = nonNull.length < src.anyOf.length;
    if (nonNull.length === 1) {
      const inner = sanitizeSchemaForGemini(nonNull[0]);
      if (hasNull) inner.nullable = true;
      if (typeof src.description === 'string' && !inner.description) {
        inner.description = src.description;
      }
      return inner;
    }
    return {
      type: 'string',
      description: typeof src.description === 'string' ? src.description : 'JSON value',
    };
  }

  const out: Record<string, unknown> = {};

  if (Array.isArray(src.type)) {
    const nonNull = src.type.filter((t) => t !== 'null');
    out.type = nonNull[0] ?? 'string';
    if (src.type.includes('null')) out.nullable = true;
  } else if (typeof src.type === 'string') {
    out.type = src.type;
  }

  if (typeof src.description === 'string') {
    out.description = src.description;
  }
  if (Array.isArray(src.enum)) {
    out.enum = src.enum;
  }

  if (src.properties && typeof src.properties === 'object' && !Array.isArray(src.properties)) {
    const cleanProps: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(src.properties as Record<string, unknown>)) {
      cleanProps[k] = sanitizeSchemaForGemini(v);
    }
    out.properties = cleanProps;
    if (!out.type) out.type = 'object';
  }

  if (Array.isArray(src.required) && src.required.length > 0) {
    out.required = src.required;
  }

  if (src.items) {
    out.items = sanitizeSchemaForGemini(src.items);
    if (!out.type) out.type = 'array';
  }

  // Gemini rejects empty object schemas without a type
  if (!out.type) {
    out.type = 'object';
  }

  return out;
}

export function buildGeminiToolDeclarations(
  tools: HaversackMcpTool<any>[],
): GeminiFunctionDeclaration[] {
  return tools.map((tool) => {
    const rawJsonSchema = z.toJSONSchema(z.object(tool.inputSchema), {
      unrepresentable: 'any',
    });
    return {
      name: tool.name,
      description: tool.description,
      parameters: sanitizeSchemaForGemini(rawJsonSchema),
    };
  });
}

export function deriveSessionTitle(firstUserMessage: string): string {
  const cleaned = firstUserMessage.replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'New chat';
  return cleaned.length > 60 ? `${cleaned.slice(0, 57)}…` : cleaned;
}

export function extractPageContext(pathname: string): AssistantPageContext {
  const tripMatch = /^\/trips\/([^/]+)/.exec(pathname);
  const destMatch = /^\/destinations\/([^/]+)/.exec(pathname);
  return {
    pathname,
    tripId: tripMatch ? tripMatch[1] : null,
    destinationId: destMatch ? destMatch[1] : null,
  };
}

function buildSystemInstruction(
  ctx?: AssistantPageContext,
  openChangeSet?: McpChangeSetRecord | null,
): string {
  const lines = [
    'You are the Haversack AI Planning Assistant for a personal travel-planning and packing-list app.',
    'Use the provided tools to inspect the user’s real catalog, modules, rules, order-form questions, saved places, trips, itineraries, household taste profile (`get_household_taste_profile`), nearby/region discoveries (`discover_places_nearby`), and past review findings before answering.',
    'Never invent item IDs, module IDs, destination IDs, or rule IDs—look them up first with the read tools.',
    'CRITICAL SAFETY RULE: You can NEVER modify live data directly. Whenever the user asks to create or update items, modules, rules, questions, places, trips, lodgings, transits, or trip documents, call `propose_change_set` so the user can review and approve the bundle on the Changes page (/changes).',
    'When chaining new entities in a single Change Set (e.g. a new item added to a module, a new place linked to a visit on a trip, or a new trip with lodgings and transits), use `$tempId` strings (like `"$item_1"`, `"$dest_1"`, `"$trip_1"`, `"$lodging_1"`, or `"$transit_1"`).',
    'Keep responses concise, practical, and formatted in clean Markdown.',
  ];

  if (openChangeSet) {
    lines.push(
      `OPEN PLAN IN THIS CONVERSATION: There is already a pending (proposed) Change Set with id "${openChangeSet.id}" titled "${openChangeSet.title}".`,
      'When the user asks to tweak, add to, or revise the plan, MODIFY this open Change Set in-place by calling `propose_change_set` with `change_set_id: "' +
        openChangeSet.id +
        '"` and the COMPLETE revised `commands` array (keep unchanged commands and apply the requested edits). Do NOT create a duplicate plan.',
      `Current commands in "${openChangeSet.id}": ${JSON.stringify(openChangeSet.commands)}`,
    );
  }

  if (ctx?.tripId) {
    lines.push(
      `Current user page context: viewing Trip ID "${ctx.tripId}" (${ctx.pathname}). If the user says "this trip", use trip_id "${ctx.tripId}".`,
    );
  } else if (ctx?.destinationId) {
    lines.push(
      `Current user page context: viewing Destination ID "${ctx.destinationId}" (${ctx.pathname}).`,
    );
  }

  return lines.join('\n');
}

function findLatestProposedChangeSetId(history: AiChatMessage[]): string | null {
  for (let i = history.length - 1; i >= 0; i--) {
    const list = history[i].proposedChangeSets;
    if (list && list.length > 0) {
      return list[list.length - 1].id;
    }
  }
  return null;
}

function toGeminiHistory(messages: AiChatMessage[]): GeminiContent[] {
  return messages
    .filter((m) => m.text.trim().length > 0 && !m.error)
    .map((m) => ({
      role: m.role === 'user' ? 'user' : 'model',
      parts: [{ text: m.text }],
    }));
}

export async function runAssistantTurn(options: {
  history: AiChatMessage[];
  userText: string;
  pageContext?: AssistantPageContext;
  model?: string;
  dataSource?: HaversackDataSource;
  generateFn?: GeminiGenerateFn;
  onToolActivity?: (trace: AiToolTrace) => void;
}): Promise<AssistantTurnResult> {
  const ds =
    options.dataSource ?? createPocketBaseDataSource(pb, { householdId: activeHouseholdId() });
  const generateFn = options.generateFn ?? callGeminiProxy;

  // Check if this conversation already has an open (still `proposed`) Change Set to edit in-place.
  let openChangeSet: McpChangeSetRecord | null = null;
  const latestChangeSetId = findLatestProposedChangeSetId(options.history);
  if (latestChangeSetId) {
    try {
      const proposed = await ds.listChangeSets('proposed');
      openChangeSet = proposed.find((cs) => cs.id === latestChangeSetId) ?? null;
    } catch {
      openChangeSet = null;
    }
  }

  const tools = createHaversackMcpTools(ds, {
    defaultSource: 'ai_assistant',
    activeProposedChangeSetId: openChangeSet?.id ?? null,
  });
  const toolByName = new Map(tools.map((t) => [t.name, t]));
  const functionDeclarations = buildGeminiToolDeclarations(tools);

  const contents: GeminiContent[] = [
    ...toGeminiHistory(options.history),
    { role: 'user', parts: [{ text: options.userText }] },
  ];

  const toolTraces: AiToolTrace[] = [];
  const proposedChangeSets: ProposedChangeSetRef[] = [];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const rawResp = (await generateFn({
      model: options.model,
      systemInstruction: {
        parts: [{ text: buildSystemInstruction(options.pageContext, openChangeSet) }],
      },
      contents,
      tools: [{ functionDeclarations }],
    })) as GeminiResponse;

    if (rawResp.error) {
      throw new Error(rawResp.error.message || 'Gemini API returned an error.');
    }

    const candidate = rawResp.candidates?.[0];
    const parts = candidate?.content?.parts ?? [];
    const functionCalls = parts.filter((p) => Boolean(p.functionCall));

    if (functionCalls.length === 0) {
      const text = parts
        .map((p) => p.text ?? '')
        .join('')
        .trim();
      return {
        text: text || 'Done.',
        toolTraces,
        proposedChangeSets,
      };
    }

    // Append model's tool-call turn verbatim
    contents.push({ role: 'model', parts });

    const responseParts: GeminiPart[] = [];
    for (const part of functionCalls) {
      const call = part.functionCall!;
      const tool = toolByName.get(call.name);
      if (!tool) {
        const trace: AiToolTrace = {
          name: call.name,
          ok: false,
          summary: `Unknown tool "${call.name}"`,
        };
        toolTraces.push(trace);
        options.onToolActivity?.(trace);
        responseParts.push({
          functionResponse: {
            name: call.name,
            response: { error: `Unknown tool "${call.name}"` },
          },
        });
        continue;
      }

      try {
        const result = await tool.handler(call.args ?? {});
        const rawText = result.content.map((c) => c.text).join('\n');
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(rawText) as Record<string, unknown>;
        } catch {
          parsed = result.isError ? { error: rawText } : { result: rawText };
        }

        const ok = !result.isError;
        const trace: AiToolTrace = {
          name: call.name,
          ok,
          summary: ok ? `Ran ${call.name}` : `${call.name} returned validation error`,
        };
        toolTraces.push(trace);
        options.onToolActivity?.(trace);

        if (
          call.name === 'propose_change_set' &&
          ok &&
          typeof parsed.id === 'string' &&
          typeof parsed.title === 'string'
        ) {
          notifyChangeSetsChanged();
          proposedChangeSets.push({
            id: parsed.id,
            title: parsed.title,
            command_count:
              typeof parsed.command_count === 'number' ? parsed.command_count : 1,
          });
        }

        responseParts.push({
          functionResponse: {
            name: call.name,
            response: parsed,
          },
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const trace: AiToolTrace = {
          name: call.name,
          ok: false,
          summary: `${call.name} failed: ${msg}`,
        };
        toolTraces.push(trace);
        options.onToolActivity?.(trace);
        responseParts.push({
          functionResponse: {
            name: call.name,
            response: { error: msg },
          },
        });
      }
    }

    contents.push({ role: 'user', parts: responseParts });
  }

  return {
    text: 'I reached the maximum number of tool steps for a single turn. Please ask a follow-up to continue.',
    toolTraces,
    proposedChangeSets,
  };
}

export async function testAiConnection(model?: string): Promise<string> {
  const resp = (await callGeminiProxy({
    model,
    contents: [{ role: 'user', parts: [{ text: 'Reply with OK.' }] }],
    generationConfig: { maxOutputTokens: 16 },
  })) as GeminiResponse;

  if (resp.error) {
    throw new Error(resp.error.message || 'Gemini API connection test failed.');
  }
  const reply = resp.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? '')
    .join('')
    .trim();
  return reply || 'Connected';
}
