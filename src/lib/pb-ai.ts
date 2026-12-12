import { currentUser, pb } from './pocketbase';

export interface AiSettingsStatus {
  configured: boolean;
  provider: 'gemini';
  model: string;
  key_hint: string | null;
}

export interface AiToolTrace {
  name: string;
  ok: boolean;
  summary: string;
}

export interface ProposedChangeSetRef {
  id: string;
  title: string;
  command_count: number;
}

export interface AiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  toolTraces?: AiToolTrace[];
  proposedChangeSets?: ProposedChangeSetRef[];
  error?: string;
}

export interface AiSessionRecord {
  id: string;
  user: string;
  title: string;
  messages: AiChatMessage[];
  created: string;
  updated: string;
}

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export interface GeminiModelOption {
  id: string;
  label: string;
}

export const GEMINI_MODEL_PRESETS: readonly GeminiModelOption[] = [
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (Recommended)' },
  { id: 'gemini-3.5-flash', label: 'Gemini 3.5 Flash' },
  { id: 'gemini-3.5-pro', label: 'Gemini 3.5 Pro' },
];

function mapSession(rec: Record<string, unknown>): AiSessionRecord {
  return {
    id: String(rec.id),
    user: String(rec.user ?? ''),
    title: String(rec.title ?? 'New chat'),
    messages: Array.isArray(rec.messages) ? (rec.messages as AiChatMessage[]) : [],
    created: String(rec.created ?? ''),
    updated: String(rec.updated ?? ''),
  };
}

export async function getAiSettings(): Promise<AiSettingsStatus> {
  try {
    const res = await pb.send<AiSettingsStatus>('/api/haversack/ai/settings', {
      method: 'GET',
      requestKey: null,
    });
    return {
      configured: Boolean(res?.configured),
      provider: 'gemini',
      model: res?.model || DEFAULT_GEMINI_MODEL,
      key_hint: res?.key_hint ?? null,
    };
  } catch {
    return {
      configured: false,
      provider: 'gemini',
      model: DEFAULT_GEMINI_MODEL,
      key_hint: null,
    };
  }
}

export async function saveAiSettings(input: {
  api_key?: string;
  model?: string;
}): Promise<AiSettingsStatus> {
  const res = await pb.send<AiSettingsStatus>('/api/haversack/ai/settings', {
    method: 'PUT',
    body: {
      api_key: input.api_key?.trim() || undefined,
      model: input.model?.trim() || undefined,
    },
    requestKey: null,
  });
  return {
    configured: Boolean(res?.configured),
    provider: 'gemini',
    model: res?.model || DEFAULT_GEMINI_MODEL,
    key_hint: res?.key_hint ?? null,
  };
}

export async function deleteAiSettings(): Promise<AiSettingsStatus> {
  const res = await pb.send<AiSettingsStatus>('/api/haversack/ai/settings', {
    method: 'DELETE',
    requestKey: null,
  });
  return {
    configured: Boolean(res?.configured),
    provider: 'gemini',
    model: res?.model || DEFAULT_GEMINI_MODEL,
    key_hint: res?.key_hint ?? null,
  };
}

export async function listAvailableGeminiModels(): Promise<GeminiModelOption[]> {
  try {
    const res = await pb.send<{ models?: GeminiModelOption[] }>('/api/haversack/ai/models', {
      method: 'GET',
      requestKey: null,
    });
    return Array.isArray(res?.models) ? res.models : [];
  } catch {
    return [];
  }
}

export async function callGeminiProxy(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  return pb.send<Record<string, unknown>>('/api/haversack/ai/generate', {
    method: 'POST',
    body: payload,
    requestKey: null,
  });
}

export async function listAiSessions(): Promise<AiSessionRecord[]> {
  try {
    const rows = await pb.collection('ai_sessions').getFullList({
      sort: '-updated',
      requestKey: null,
    });
    return rows.map((r) => mapSession(r as Record<string, unknown>));
  } catch {
    return [];
  }
}

export async function createAiSession(
  title: string,
  messages: AiChatMessage[],
): Promise<AiSessionRecord> {
  const userId = currentUser()?.id;
  if (!userId) throw new Error('You must be signed in to save AI sessions.');
  const rec = await pb.collection('ai_sessions').create(
    {
      user: userId,
      title: title.trim() || 'New chat',
      messages,
    },
    { requestKey: null },
  );
  return mapSession(rec as Record<string, unknown>);
}

export async function updateAiSession(
  id: string,
  patch: { title?: string; messages?: AiChatMessage[] },
): Promise<AiSessionRecord> {
  const body: Record<string, unknown> = {};
  if (patch.title !== undefined) body.title = patch.title.trim() || 'New chat';
  if (patch.messages !== undefined) body.messages = patch.messages;
  const rec = await pb.collection('ai_sessions').update(id, body, { requestKey: null });
  return mapSession(rec as Record<string, unknown>);
}

export async function deleteAiSession(id: string): Promise<void> {
  await pb.collection('ai_sessions').delete(id, { requestKey: null });
}
