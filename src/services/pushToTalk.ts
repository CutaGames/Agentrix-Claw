/**
 * Global push-to-talk (phone M0 / M2, owner 10-07 "M1 / M2 纯代码也冲"). Off unless the build sets
 * EXPO_PUBLIC_MOBILE_GLOBAL_PTT=1: then every four-zone tab except 伙伴 (whose chat has its own hold-to-talk) shows a mic
 * button. Hold it, speak, release: the words are transcribed through the same POST /voice/transcribe-json the chat's
 * hold-to-talk uses and handed to AgentChatScreen as a pending prefill that sends itself. A tap (shorter than
 * PTT_MIN_HOLD_MS) just opens the chat. Nothing is recorded before the press and the recording is dropped after upload.
 * Before the microphone is allowed, a tap still just opens the chat and a hold first says why the microphone is
 * needed; the system prompt comes only after that (mobile audit M-27).
 */
export function globalPttEnabled(value: unknown): boolean {
  return value === '1';
}

// Read as a literal member expression so the Expo build inlines it.
export const GLOBAL_PTT_ENABLED = globalPttEnabled(process.env.EXPO_PUBLIC_MOBILE_GLOBAL_PTT);

/**
 * Extra bottom padding for a scrolling zone screen under the floating mic (T7 r1, 10-16): the 60 pt button sits
 * 16 pt above the tab bar, so without it the last row's chevron and text stay under the button.
 */
export function globalPttScrollInset(enabled: boolean): number {
  return enabled ? 88 : 0;
}
/** The room on the first page of 需要你, 分身 and 我的, the only pages the mic shows on (globalPttOnTabHome). */
export const GLOBAL_PTT_HOME_SCROLL_INSET = globalPttScrollInset(GLOBAL_PTT_ENABLED);
/**
 * The room on every page opened from a tab's first page. Since QA-3 ① (12-01) the mic is not shown there, so the 88 pt
 * those 40-odd pages kept at the bottom was empty space (C-120 #7, release-1203 gaps #2): none now. Kept as a name so the
 * pages keep one line for the mic's room in case it comes back.
 */
export const GLOBAL_PTT_SCROLL_INSET = 0;

/** The first page of each four-zone tab that shows the mic (FourZoneTabNavigator; 我的 is MeStackNavigator's MyHome). */
export const GLOBAL_PTT_TAB_HOMES: Readonly<Record<string, string>> = { Matters: 'MattersHome', Twin: 'TwinHome', My: 'MyHome' };

type PttNavStateLike = { index?: number; routes?: ReadonlyArray<{ name: string; state?: PttNavStateLike }> } | undefined;

function focusedRoute(state: PttNavStateLike) {
  const routes = state?.routes;
  if (!routes || routes.length === 0) return undefined;
  return routes[typeof state?.index === 'number' ? state.index : routes.length - 1];
}

/**
 * QA-3 ① (12-01): the mic sat over the bottom-right of every page, and on a page with buttons there (「行 / 不行」 on a
 * huddle, 「去问」…) a tap meant for the button opened the chat instead and dropped what was half done. The scroll inset
 * only helps the last row. So the mic shows on the first page of 需要你, 分身 and 我的, and steps aside on the pages
 * opened from them, where those buttons are; back on the first page it is there again. Read from the root state
 * (the focused root route is Main, then the focused tab, then that tab's stack). A stack not built yet is on its first
 * page. A tab with no first page listed here (the hidden legacy ones) shows it only on the bottom page of its stack, so
 * no page opened from another one has the mic over it (those pages leave no room for it, GLOBAL_PTT_SCROLL_INSET).
 */
export function globalPttOnTabHome(rootState: PttNavStateLike): boolean {
  const tab = focusedRoute(focusedRoute(rootState)?.state);
  if (!tab) return true;
  const home = GLOBAL_PTT_TAB_HOMES[tab.name];
  const stack = tab.state;
  if (!home) {
    const routes = stack?.routes;
    if (!routes || routes.length === 0) return true;
    const index = typeof stack?.index === 'number' ? stack.index : routes.length - 1;
    return index === 0;
  }
  const page = focusedRoute(stack);
  return !page || page.name === home;
}

export const PTT_MIN_HOLD_MS = 350;
export const PTT_MAX_HOLD_MS = 60_000;
export const PTT_TRANSCRIBE_TIMEOUT_MS = 45_000;

export type PttFailure = 'empty' | 'unauthenticated' | 'http' | 'timeout' | 'network';
export type PttTranscription = { ok: true; text: string } | { ok: false; reason: PttFailure };

export interface PttTranscribeDeps {
  apiBase: string;
  token: string | null;
  lang: 'zh' | 'en';
  readBase64(uri: string): Promise<string>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export async function transcribePttRecording(uri: string, deps: PttTranscribeDeps): Promise<PttTranscription> {
  if (!deps.token) return { ok: false, reason: 'unauthenticated' };
  let audioBase64: string;
  try {
    audioBase64 = await deps.readBase64(uri);
  } catch {
    return { ok: false, reason: 'empty' };
  }
  if (!audioBase64) return { ok: false, reason: 'empty' };
  const doFetch = deps.fetchImpl ?? fetch;
  const timeoutMs = deps.timeoutMs ?? PTT_TRANSCRIBE_TIMEOUT_MS;
  const ac = typeof AbortController === 'function' ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  // Some RN builds never reject an aborted fetch, so the timeout is raced as its own promise.
  const timedOut = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => {
      ac?.abort();
      resolve('timeout');
    }, timeoutMs);
  });
  try {
    const response = await Promise.race([
      doFetch(`${deps.apiBase.replace(/\/+$/, '')}/voice/transcribe-json?lang=${deps.lang}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${deps.token}` },
        body: JSON.stringify({ audioBase64, mimeType: 'audio/m4a', lang: deps.lang }),
        ...(ac ? { signal: ac.signal } : {}),
      }),
      timedOut,
    ]);
    if (response === 'timeout') return { ok: false, reason: 'timeout' };
    if (response.status === 401 || response.status === 403) return { ok: false, reason: 'unauthenticated' };
    if (!response.ok) return { ok: false, reason: 'http' };
    const body = (await response.json().catch((): null => null)) as { text?: unknown; transcript?: unknown } | null;
    const raw = typeof body?.text === 'string' ? body.text : typeof body?.transcript === 'string' ? body.transcript : '';
    const text = raw.trim();
    return text ? { ok: true, text } : { ok: false, reason: 'empty' };
  } catch (error) {
    return { ok: false, reason: (error as { name?: string } | null)?.name === 'AbortError' ? 'timeout' : 'network' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Whether the microphone may be used: allowed, not yet (the system can still ask), or refused for good. */
export type PttMicPermission = 'granted' | 'can_ask' | 'blocked';

export function micPermissionFrom(answer: { granted: boolean; canAskAgain?: boolean }): PttMicPermission {
  if (answer.granted) return 'granted';
  return answer.canAskAgain === false ? 'blocked' : 'can_ask';
}

export interface PttRecorder {
  /** Reads the microphone permission without asking. */
  permission?(): Promise<PttMicPermission>;
  /** Shows the system prompt. */
  requestPermission?(): Promise<PttMicPermission>;
  /** Asks for the microphone if needed and starts recording. */
  start(): Promise<'recording' | 'denied'>;
  /** Stops and returns the file URI (null when nothing was captured). */
  stop(): Promise<string | null>;
  /** Stops and throws the recording away. */
  cancel(): Promise<void>;
}

export type PttPhase = 'idle' | 'starting' | 'recording' | 'transcribing' | 'unpermitted';
export type PttNotice = 'mic_denied' | 'nothing_heard' | 'transcribe_failed' | 'signed_out';

export interface PttControllerDeps {
  recorder: PttRecorder;
  transcribe(uri: string): Promise<PttTranscription>;
  /** Hand the words to the chat (pending prefill that sends itself) and open it. */
  deliver(text: string): void;
  /** A tap: open the chat without sending anything. */
  openChat(): void;
  notify(notice: PttNotice): void;
  /**
   * A hold before the microphone is allowed: say why it is needed (and offer the system prompt) instead of
   * recording. Without it, start() asks the system straight away as before.
   */
  explainMic?(permission: Exclude<PttMicPermission, 'granted'>): void;
  onPhase?(phase: PttPhase): void;
  now?(): number;
}

export interface PttController {
  pressIn(): Promise<void>;
  pressOut(): Promise<void>;
  phase(): PttPhase;
}

const NOTICE_FOR: Record<PttFailure, PttNotice> = {
  empty: 'nothing_heard',
  unauthenticated: 'signed_out',
  http: 'transcribe_failed',
  timeout: 'transcribe_failed',
  network: 'transcribe_failed',
};

export function createPttController(deps: PttControllerDeps): PttController {
  const now = deps.now ?? Date.now;
  let phase: PttPhase = 'idle';
  let startedAt = 0;
  let releasedWhileStarting = false;
  let micNotAllowed: Exclude<PttMicPermission, 'granted'> = 'can_ask';
  const set = (next: PttPhase) => {
    phase = next;
    deps.onPhase?.(next);
  };

  const finish = async () => {
    const held = now() - startedAt;
    if (held < PTT_MIN_HOLD_MS) {
      await deps.recorder.cancel().catch(() => undefined);
      set('idle');
      deps.openChat();
      return;
    }
    const uri = await deps.recorder.stop().catch((): null => null);
    if (!uri) {
      set('idle');
      deps.notify('nothing_heard');
      return;
    }
    set('transcribing');
    const result = await deps.transcribe(uri).catch((): PttTranscription => ({ ok: false, reason: 'network' }));
    set('idle');
    if ('text' in result) deps.deliver(result.text);
    else deps.notify(NOTICE_FOR[result.reason]);
  };

  const releaseWithoutMic = () => {
    const held = now() - startedAt;
    set('idle');
    if (held < PTT_MIN_HOLD_MS) deps.openChat();
    else deps.explainMic?.(micNotAllowed);
  };

  return {
    phase: () => phase,
    async pressIn() {
      if (phase !== 'idle') return;
      releasedWhileStarting = false;
      startedAt = now();
      set('starting');
      if (deps.explainMic && deps.recorder.permission) {
        const permission = await deps.recorder.permission().catch((): PttMicPermission => 'can_ask');
        if (permission !== 'granted') {
          micNotAllowed = permission;
          set('unpermitted');
          if (releasedWhileStarting) releaseWithoutMic();
          return;
        }
      }
      const started = await deps.recorder.start().catch((): 'denied' => 'denied');
      if (started === 'denied') {
        set('idle');
        deps.notify('mic_denied');
        return;
      }
      set('recording');
      if (releasedWhileStarting) await finish();
    },
    async pressOut() {
      if (phase === 'starting') {
        releasedWhileStarting = true;
        return;
      }
      if (phase === 'unpermitted') {
        releaseWithoutMic();
        return;
      }
      if (phase !== 'recording') return;
      await finish();
    },
  };
}
