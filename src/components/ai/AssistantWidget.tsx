import { A, useLocation } from '@solidjs/router';
import { confirmDialog } from '@/lib/confirm-dialog';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  GitPullRequest,
  History,
  KeyRound,
  Plus,
  Send,
  Settings,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from 'lucide-solid';
import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  onMount,
} from 'solid-js';
import { MarkdownContent } from '@/components/MarkdownContent';
import { TimeAgoBadge } from '@/components/TimeAgoBadge';
import {
  deriveSessionTitle,
  extractPageContext,
  runAssistantTurn,
  testAiConnection,
} from '@/lib/ai-assistant';
import { createOnlineStatus } from '@/lib/network';
import {
  createAiSession,
  DEFAULT_GEMINI_MODEL,
  deleteAiSession,
  deleteAiSettings,
  GEMINI_MODEL_PRESETS,
  getAiSettings,
  listAiSessions,
  listAvailableGeminiModels,
  saveAiSettings,
  updateAiSession,
  type AiChatMessage,
  type AiSessionRecord,
  type AiSettingsStatus,
  type AiToolTrace,
  type GeminiModelOption,
} from '@/lib/pb-ai';

type PanelView = 'chat' | 'sessions' | 'settings';

function makeId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function AssistantWidget() {
  const location = useLocation();
  const isOnline = createOnlineStatus();

  const [open, setOpen] = createSignal(false);
  const [view, setView] = createSignal<PanelView>('chat');

  const [settings, setSettings] = createSignal<AiSettingsStatus>({
    configured: false,
    provider: 'gemini',
    model: DEFAULT_GEMINI_MODEL,
    key_hint: null,
  });
  const [sessions, setSessions] = createSignal<AiSessionRecord[]>([]);
  const [activeSessionId, setActiveSessionId] = createSignal<string | null>(null);
  const [draftMessages, setDraftMessages] = createSignal<AiChatMessage[]>([]);

  const [input, setInput] = createSignal('');
  const [sending, setSending] = createSignal(false);
  const [liveActivity, setLiveActivity] = createSignal<string | null>(null);
  const [chatError, setChatError] = createSignal<string | null>(null);

  // Settings form state
  const [apiKeyInput, setApiKeyInput] = createSignal('');
  const [showKey, setShowKey] = createSignal(false);
  const [modelInput, setModelInput] = createSignal(DEFAULT_GEMINI_MODEL);
  const [availableModels, setAvailableModels] = createSignal<GeminiModelOption[]>([]);
  const [customModel, setCustomModel] = createSignal(false);
  const [settingsBusy, setSettingsBusy] = createSignal(false);
  const [settingsMsg, setSettingsMsg] = createSignal<string | null>(null);
  const [settingsErr, setSettingsErr] = createSignal<string | null>(null);

  let messagesContainer: HTMLDivElement | undefined;

  const pageContext = createMemo(() => extractPageContext(location.pathname));

  const activeSession = createMemo(() => {
    const id = activeSessionId();
    if (!id) return null;
    return sessions().find((s) => s.id === id) ?? null;
  });

  const currentMessages = createMemo<AiChatMessage[]>(() => {
    const sess = activeSession();
    return sess ? sess.messages : draftMessages();
  });

  const modelOptions = createMemo<GeminiModelOption[]>(() => {
    const base = availableModels().length > 0 ? availableModels() : [...GEMINI_MODEL_PRESETS];
    const current = modelInput().trim();
    if (current && !base.some((m) => m.id === current)) {
      return [{ id: current, label: `${current} (current)` }, ...base];
    }
    return base;
  });

  const refreshData = async () => {
    const [cfg, list] = await Promise.all([getAiSettings(), listAiSessions()]);
    setSettings(cfg);
    setModelInput(cfg.model || DEFAULT_GEMINI_MODEL);
    setSessions(list);
    if (!activeSessionId() && list.length > 0 && draftMessages().length === 0) {
      setActiveSessionId(list[0].id);
    }
    if (cfg.configured) {
      const liveModels = await listAvailableGeminiModels();
      if (liveModels.length > 0) {
        setAvailableModels(liveModels);
      }
    }
  };

  onMount(() => {
    void refreshData();
  });

  // Scroll to bottom when messages change or panel opens
  createEffect(() => {
    const isOpen = open();
    const msgCount = currentMessages().length;
    const activity = liveActivity();
    if (isOpen && (msgCount >= 0 || activity !== null)) {
      queueMicrotask(() => {
        if (messagesContainer) {
          messagesContainer.scrollTop = messagesContainer.scrollHeight;
        }
      });
    }
  });

  const handleToggleOpen = () => {
    const next = !open();
    setOpen(next);
    if (next) {
      void refreshData();
    }
  };

  const handleNewChat = () => {
    setActiveSessionId(null);
    setDraftMessages([]);
    setChatError(null);
    setView('chat');
  };

  const handleSelectSession = (id: string) => {
    setActiveSessionId(id);
    setDraftMessages([]);
    setChatError(null);
    setView('chat');
  };

  const handleDeleteSession = async (id: string, e: Event) => {
    e.stopPropagation();
    if (
      !(await confirmDialog({
        title: 'Delete Chat Session',
        message: 'Delete this chat session?',
        confirmLabel: 'Delete',
      }))
    ) {
      return;
    }
    try {
      await deleteAiSession(id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      if (activeSessionId() === id) {
        setActiveSessionId(null);
        setDraftMessages([]);
      }
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Failed to delete session.');
    }
  };

  const persistMessages = async (
    nextMessages: AiChatMessage[],
    firstUserText: string,
  ): Promise<void> => {
    const currentId = activeSessionId();
    if (currentId) {
      const updated = await updateAiSession(currentId, { messages: nextMessages });
      setSessions((prev) => [updated, ...prev.filter((s) => s.id !== updated.id)]);
    } else {
      const title = deriveSessionTitle(firstUserText);
      const created = await createAiSession(title, nextMessages);
      setSessions((prev) => [created, ...prev]);
      setActiveSessionId(created.id);
      setDraftMessages([]);
    }
  };

  const sendMessage = async (promptText?: string) => {
    const text = (promptText ?? input()).trim();
    if (!text || sending()) return;
    if (!isOnline()) {
      setChatError('You are offline. Connect to the internet to use the AI Assistant.');
      return;
    }
    if (!settings().configured) {
      setView('settings');
      return;
    }

    setChatError(null);
    if (!promptText) setInput('');
    setSending(true);
    setLiveActivity('Thinking…');

    const priorHistory = currentMessages();
    const userMsg: AiChatMessage = {
      id: makeId(),
      role: 'user',
      text,
      createdAt: new Date().toISOString(),
    };
    const withUser = [...priorHistory, userMsg];

    // Optimistically display user message immediately
    if (activeSessionId()) {
      setSessions((prev) =>
        prev.map((s) => (s.id === activeSessionId() ? { ...s, messages: withUser } : s)),
      );
    } else {
      setDraftMessages(withUser);
    }

    try {
      const result = await runAssistantTurn({
        history: priorHistory,
        userText: text,
        pageContext: pageContext(),
        model: settings().model,
        onToolActivity: (trace: AiToolTrace) => {
          setLiveActivity(`Using ${trace.name}…`);
        },
      });

      const assistantMsg: AiChatMessage = {
        id: makeId(),
        role: 'assistant',
        text: result.text,
        createdAt: new Date().toISOString(),
        toolTraces: result.toolTraces.length > 0 ? result.toolTraces : undefined,
        proposedChangeSets:
          result.proposedChangeSets.length > 0 ? result.proposedChangeSets : undefined,
      };
      const finalMessages = [...withUser, assistantMsg];

      try {
        await persistMessages(finalMessages, text);
      } catch {
        // Still show the reply in-memory even if session persistence failed
        if (activeSessionId()) {
          setSessions((prev) =>
            prev.map((s) =>
              s.id === activeSessionId() ? { ...s, messages: finalMessages } : s,
            ),
          );
        } else {
          setDraftMessages(finalMessages);
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Assistant request failed.';
      setChatError(msg);
      const errMsg: AiChatMessage = {
        id: makeId(),
        role: 'assistant',
        text: '',
        error: msg,
        createdAt: new Date().toISOString(),
      };
      const withErr = [...withUser, errMsg];
      if (activeSessionId()) {
        setSessions((prev) =>
          prev.map((s) => (s.id === activeSessionId() ? { ...s, messages: withErr } : s)),
        );
      } else {
        setDraftMessages(withErr);
      }
    } finally {
      setSending(false);
      setLiveActivity(null);
    }
  };

  const handleSaveSettings = async (e: Event) => {
    e.preventDefault();
    setSettingsErr(null);
    setSettingsMsg(null);
    setSettingsBusy(true);
    try {
      const enteredKey = apiKeyInput().trim();
      const updated = await saveAiSettings({
        api_key: enteredKey || undefined,
        model: modelInput().trim() || DEFAULT_GEMINI_MODEL,
      });
      setSettings(updated);
      setModelInput(updated.model || DEFAULT_GEMINI_MODEL);
      setApiKeyInput('');
      setSettingsMsg('Saved Gemini settings for your account.');
      if (updated.configured && (enteredKey || availableModels().length === 0)) {
        const liveModels = await listAvailableGeminiModels();
        if (liveModels.length > 0) setAvailableModels(liveModels);
      }
    } catch (err) {
      setSettingsErr(
        err instanceof Error
          ? err.message
          : 'Failed to save settings. Make sure PocketBase has been restarted with the latest migration & hooks.',
      );
    } finally {
      setSettingsBusy(false);
    }
  };

  const handleTestConnection = async () => {
    setSettingsErr(null);
    setSettingsMsg(null);
    setSettingsBusy(true);
    try {
      const reply = await testAiConnection(modelInput().trim() || settings().model);
      setSettingsMsg(`Connection successful (${settings().model}): "${reply}"`);
    } catch (err) {
      setSettingsErr(err instanceof Error ? err.message : 'Connection test failed.');
    } finally {
      setSettingsBusy(false);
    }
  };

  const handleRemoveKey = async () => {
    if (
      !(await confirmDialog({
        title: 'Remove API Key',
        message: 'Remove your saved Gemini API key from the server?',
        confirmLabel: 'Remove',
      }))
    ) {
      return;
    }
    setSettingsErr(null);
    setSettingsMsg(null);
    setSettingsBusy(true);
    try {
      const cleared = await deleteAiSettings();
      setSettings(cleared);
      setApiKeyInput('');
      setSettingsMsg('API key removed.');
    } catch (err) {
      setSettingsErr(err instanceof Error ? err.message : 'Failed to remove API key.');
    } finally {
      setSettingsBusy(false);
    }
  };

  const starterPrompts = createMemo(() => {
    if (pageContext().tripId) {
      return [
        "Review this trip's packing list and spot anything I might be missing.",
        'What items have I added late most often on past trips?',
        'Summarize this trip’s itinerary and budget.',
      ];
    }
    return [
      'What items have I added late or skipped most often on past trips?',
      'Preview what Haversack would pack for a 5-day summer camping trip.',
      'Help me brainstorm a new trip and draft a proposed Change Set.',
    ];
  });

  return (
    <>
      <Show when={open()}>
        <section
          class="ai-panel"
          role="dialog"
          aria-label="Haversack AI Planning Assistant"
        >
          <header class="ai-header">
            <div class="ai-header-title">
              <Sparkles size={16} aria-hidden="true" />
              <span class="ai-header-label">
                {view() === 'sessions'
                  ? 'Chat Sessions'
                  : view() === 'settings'
                    ? 'AI Settings (BYOK)'
                    : activeSession()?.title || 'Planning Assistant'}
              </span>
            </div>
            <div class="ai-header-actions">
              <button
                type="button"
                class="icon-btn"
                classList={{ active: view() === 'sessions' }}
                title="Chat sessions"
                aria-label="Chat sessions"
                onClick={() => setView((v) => (v === 'sessions' ? 'chat' : 'sessions'))}
              >
                <History size={16} />
              </button>
              <button
                type="button"
                class="icon-btn"
                title="New chat"
                aria-label="New chat"
                onClick={handleNewChat}
              >
                <Plus size={16} />
              </button>
              <button
                type="button"
                class="icon-btn"
                classList={{ active: view() === 'settings' }}
                title="AI settings"
                aria-label="AI settings"
                onClick={() => {
                  setSettingsErr(null);
                  setSettingsMsg(null);
                  setView((v) => (v === 'settings' ? 'chat' : 'settings'));
                }}
              >
                <Settings size={16} />
              </button>
              <button
                type="button"
                class="icon-btn"
                title="Close assistant"
                aria-label="Close assistant"
                onClick={() => setOpen(false)}
              >
                <X size={16} />
              </button>
            </div>
          </header>

          {/* VIEW 1: CHAT */}
          <Show when={view() === 'chat'}>
            <Show
              when={settings().configured}
              fallback={
                <div class="ai-empty-state">
                  <KeyRound size={28} aria-hidden="true" />
                  <h3>Connect Google Gemini</h3>
                  <p>
                    Bring your own Google AI Studio API key to brainstorm trips, inspect your
                    packing rules, and draft reviewable Change Sets. Your key is stored privately
                    for your account on the server and synced across your devices.
                  </p>
                  <button
                    type="button"
                    class="btn btn-primary btn-sm"
                    onClick={() => setView('settings')}
                  >
                    Configure Gemini Key
                  </button>
                </div>
              }
            >
              <div class="ai-messages" ref={messagesContainer}>
                <Show when={currentMessages().length === 0}>
                  <div class="ai-welcome">
                    <p class="ai-welcome-lead">
                      Ask about your catalog, rules, past trips, or ask me to propose template
                      updates and new trips.
                    </p>
                    <Show when={pageContext().tripId}>
                      <div class="pill ai-context-pill">Context: Current Trip</div>
                    </Show>
                    <div class="ai-starter-list">
                      <For each={starterPrompts()}>
                        {(prompt) => (
                          <button
                            type="button"
                            class="ai-starter-btn"
                            disabled={sending() || !isOnline()}
                            onClick={() => void sendMessage(prompt)}
                          >
                            {prompt}
                          </button>
                        )}
                      </For>
                    </div>
                  </div>
                </Show>

                <For each={currentMessages()}>
                  {(msg) => (
                    <div class={`ai-msg ai-msg-${msg.role}`}>
                      <Show when={msg.toolTraces && msg.toolTraces.length > 0}>
                        <div class="ai-tool-traces">
                          <For each={msg.toolTraces}>
                            {(t) => (
                              <span
                                class="ai-tool-pill"
                                classList={{ 'is-err': !t.ok }}
                                title={t.summary}
                              >
                                <Wrench size={11} aria-hidden="true" />
                                <span>{t.name}</span>
                              </span>
                            )}
                          </For>
                        </div>
                      </Show>

                      <Show when={msg.error}>
                        <div class="error-banner ai-inline-err" role="alert">
                          <AlertTriangle size={14} aria-hidden="true" />
                          <span>{msg.error}</span>
                        </div>
                      </Show>

                      <Show when={msg.text}>
                        <div class="ai-bubble">
                          <Show
                            when={msg.role === 'assistant'}
                            fallback={<span>{msg.text}</span>}
                          >
                            <MarkdownContent content={msg.text} />
                          </Show>
                        </div>
                      </Show>

                      <Show when={msg.proposedChangeSets && msg.proposedChangeSets.length > 0}>
                        <div class="ai-changeset-list">
                          <For each={msg.proposedChangeSets}>
                            {(cs) => (
                              <div class="ai-changeset-card">
                                <div class="ai-changeset-card-info">
                                  <GitPullRequest size={15} aria-hidden="true" />
                                  <div>
                                    <strong>{cs.title}</strong>
                                    <div class="ai-changeset-sub">
                                      {cs.command_count} proposed command
                                      {cs.command_count === 1 ? '' : 's'}
                                    </div>
                                  </div>
                                </div>
                                <A
                                  href="/changes"
                                  class="btn btn-primary btn-sm"
                                  onClick={() => setOpen(false)}
                                >
                                  Review &amp; Apply →
                                </A>
                              </div>
                            )}
                          </For>
                        </div>
                      </Show>
                    </div>
                  )}
                </For>

                <Show when={liveActivity()}>
                  <div class="ai-activity">
                    <Sparkles size={13} aria-hidden="true" />
                    <span>{liveActivity()}</span>
                  </div>
                </Show>
              </div>

              <Show when={chatError()}>
                <div class="ai-composer-err">{chatError()}</div>
              </Show>

              <form
                class="ai-composer"
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendMessage();
                }}
              >
                <textarea
                  class="ai-composer-input"
                  rows={2}
                  placeholder={
                    isOnline()
                      ? 'Ask about trips, gear, rules, or propose changes…'
                      : 'Offline — reconnect to chat'
                  }
                  disabled={sending() || !isOnline()}
                  value={input()}
                  onInput={(e) => setInput(e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void sendMessage();
                    }
                  }}
                />
                <button
                  type="submit"
                  class="btn btn-primary ai-send-btn"
                  disabled={sending() || !isOnline() || !input().trim()}
                  aria-label="Send message"
                >
                  <Send size={16} />
                </button>
              </form>
            </Show>
          </Show>

          {/* VIEW 2: SESSIONS */}
          <Show when={view() === 'sessions'}>
            <div class="ai-subview">
              <div class="ai-subview-bar">
                <span class="ai-subview-hint">
                  Synced privately to your account ({sessions().length})
                </span>
                <button type="button" class="btn btn-primary btn-sm" onClick={handleNewChat}>
                  <Plus size={14} aria-hidden="true" />
                  <span>New Chat</span>
                </button>
              </div>

              <Show
                when={sessions().length > 0}
                fallback={
                  <div class="ai-empty-state">
                    <History size={24} aria-hidden="true" />
                    <p>No saved chat sessions yet.</p>
                  </div>
                }
              >
                <div class="ai-session-list">
                  <For each={sessions()}>
                    {(s) => (
                      <div
                        class="ai-session-row"
                        classList={{ active: s.id === activeSessionId() }}
                        onClick={() => handleSelectSession(s.id)}
                      >
                        <div class="ai-session-info">
                          <div class="ai-session-title">{s.title}</div>
                          <div class="ai-session-meta">
                            <span>
                              {s.messages.length} msg{s.messages.length === 1 ? '' : 's'}
                            </span>
                            <Show when={s.updated}>
                              <span>·</span>
                              <TimeAgoBadge date={s.updated} />
                            </Show>
                          </div>
                        </div>
                        <button
                          type="button"
                          class="icon-btn"
                          title="Delete session"
                          aria-label="Delete session"
                          onClick={(e) => void handleDeleteSession(s.id, e)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
            </div>
          </Show>

          {/* VIEW 3: SETTINGS (USER-SCOPED SERVER-SIDE BYOK) */}
          <Show when={view() === 'settings'}>
            <form class="ai-subview ai-settings-form" onSubmit={handleSaveSettings}>
              <div class="ai-settings-status">
                <span class="pill" classList={{ 'changeset-status-applied': settings().configured }}>
                  {settings().configured
                    ? `Connected (${settings().key_hint ?? 'saved'})`
                    : 'Not configured'}
                </span>
              </div>

              <p class="ai-subview-hint">
                Stored privately on your PocketBase server for your account only (never exposed
                back to the browser or shared with other users). Get a key from{' '}
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noreferrer"
                >
                  Google AI Studio
                </a>
                .
              </p>

              <Show when={settingsMsg()}>
                <div class="info-banner" role="status">
                  <CheckCircle2 size={15} aria-hidden="true" />
                  <span>{settingsMsg()}</span>
                </div>
              </Show>

              <Show when={settingsErr()}>
                <div class="error-banner" role="alert">
                  <AlertTriangle size={15} aria-hidden="true" />
                  <span>{settingsErr()}</span>
                </div>
              </Show>

              <div class="field">
                <label for="ai-gemini-key">
                  Google Gemini API Key{' '}
                  <Show when={settings().configured}>
                    <span class="ai-subview-hint">(leave blank to keep existing)</span>
                  </Show>
                </label>
                <div class="ai-key-input-row">
                  <input
                    id="ai-gemini-key"
                    type={showKey() ? 'text' : 'password'}
                    class="text-input"
                    placeholder={
                      settings().configured
                        ? `Saved (${settings().key_hint ?? '••••'})`
                        : 'AIza…'
                    }
                    autocomplete="off"
                    value={apiKeyInput()}
                    onInput={(e) => setApiKeyInput(e.currentTarget.value)}
                  />
                  <button
                    type="button"
                    class="icon-btn"
                    aria-label={showKey() ? 'Hide API key' : 'Show API key'}
                    onClick={() => setShowKey((s) => !s)}
                  >
                    <Show when={showKey()} fallback={<Eye size={16} />}>
                      <EyeOff size={16} />
                    </Show>
                  </button>
                </div>
              </div>

              <div class="field">
                <label for="ai-gemini-model">Gemini Model</label>
                <Show
                  when={!customModel()}
                  fallback={
                    <input
                      id="ai-gemini-model"
                      type="text"
                      class="text-input"
                      placeholder="gemini-3.5-flash-lite"
                      value={modelInput()}
                      onInput={(e) => setModelInput(e.currentTarget.value)}
                    />
                  }
                >
                  <select
                    id="ai-gemini-model"
                    class="select-input"
                    value={modelInput()}
                    onChange={(e) => setModelInput(e.currentTarget.value)}
                  >
                    <For each={modelOptions()}>
                      {(preset) => (
                        <option value={preset.id} selected={preset.id === modelInput()}>
                          {preset.label}
                        </option>
                      )}
                    </For>
                  </select>
                </Show>
                <label class="checkbox-row ai-custom-model-toggle">
                  <input
                    type="checkbox"
                    checked={customModel()}
                    onChange={(e) => setCustomModel(e.currentTarget.checked)}
                  />
                  <span>Use custom model ID</span>
                </label>
              </div>

              <div class="editor-actions ai-settings-actions">
                <Show when={settings().configured}>
                  <button
                    type="button"
                    class="btn btn-danger btn-sm"
                    disabled={settingsBusy()}
                    onClick={() => void handleRemoveKey()}
                  >
                    Remove Key
                  </button>
                </Show>
                <div class="ai-settings-right">
                  <Show when={settings().configured}>
                    <button
                      type="button"
                      class="btn btn-sm"
                      disabled={settingsBusy() || !isOnline()}
                      onClick={() => void handleTestConnection()}
                    >
                      Test
                    </button>
                  </Show>
                  <button
                    type="submit"
                    class="btn btn-primary btn-sm"
                    disabled={
                      settingsBusy() || (!settings().configured && !apiKeyInput().trim())
                    }
                  >
                    {settingsBusy() ? 'Saving…' : 'Save'}
                  </button>
                </div>
              </div>
            </form>
          </Show>
        </section>
      </Show>

      <button
        type="button"
        class="ai-fab"
        classList={{ open: open() }}
        aria-label={open() ? 'Close AI Planning Assistant' : 'Open AI Planning Assistant'}
        aria-expanded={open()}
        title="AI Planning Assistant"
        onClick={handleToggleOpen}
      >
        <Show when={open()} fallback={<Sparkles size={22} />}>
          <X size={22} />
        </Show>
      </button>
    </>
  );
}
