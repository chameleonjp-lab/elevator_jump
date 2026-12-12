import manifest from "../../ranking-manifest.json";
import { maxScore, PHYSICS, RULESET } from "../game/run";
import type { Run } from "../game/types";
import { makeReceiptBackup } from "./receipt-backup.mjs";
import { createReceiptBatchClient, createReceiptOutbox } from "./start-batch.mjs";

type RankedMode = "normal" | "hard";
export type Receipt = {
  status:
    | "accepted"
    | "pending_retry"
    | "rejected"
    | "ineligible"
    | "unavailable";
};
type Terminal = "accepted" | "rejected";
type RankedEnd = "clear" | "game_over" | "retire";
type StartEvent = {
  kind: "start";
  id: string;
  mode: RankedMode;
  slug: string;
  version: string;
  name: string;
  batchStartedAt?: number;
};
type FinishEvent = Omit<StartEvent, "kind"> & {
  kind: "finish";
  end: RankedEnd;
  score: number;
  clears: number;
};
type Event = StartEvent | FinishEvent;
type Completed = { event: Event; status: Terminal };
type Entry = { rank: number; name: string; score: number };
export type Ranking = {
  status: "accepted" | "pending_retry" | "rejected" | "unavailable";
  entries: Entry[];
};

const version = `${RULESET}/${PHYSICS}`;
const namespace = "elevator-jump:lab:1:";
const batchNamespace = "elevator-jump:lab:batch:1:";
const deferredNamespace = "elevator-jump:lab:deferred:1:";
const idFormat =
  /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;
const inFlight = new Map<string, { event: Event; promise: Promise<Receipt> }>();
const outcomes = {
  allClear: "clear",
  gameOver: "game_over",
  retired: "retire",
} as const;

const projectUrl = "https://mlpnjgezrnhdxsxolyzj.supabase.co";
const rankingPage = (globalThis.location?.origin === "https://chameleonjp.com" ? "https://chameleonjp.com/chameleonjp_lab/ranking.html" : "https://chameleonjp-lab.github.io/chameleonjp_lab/ranking.html");

function configuration(mode: RankedMode) {
  const apiKey = import.meta.env.VITE_LAB_PUBLISHABLE_KEY;
  const gameUrl = new URL(manifest.canonical_url);
  if (
    typeof apiKey !== "string" || !apiKey.startsWith("sb_publishable_") ||
    (location.origin !== gameUrl.origin && location.origin !== "https://chameleonjp.com") ||
    !location.pathname.startsWith(gameUrl.pathname) ||
    manifest.client_version !== version
  ) return null;
  const row = manifest.ranking_entries.find(entry => entry.mode_id === mode);
  if (!row) return null;
  return {
    slug: row.game_slug,
    detail: rankingPage + "?game=" + manifest.game_id + "&difficulty=" + mode,
    endpoint: new URL("/rest/v1/rpc/", projectUrl),
    key: apiKey,
    finishRpc: manifest.submission.rpc,
  };
}
type Configuration = NonNullable<ReturnType<typeof configuration>>;

function key(event: Pick<Event, "kind" | "id" | "batchStartedAt">, done = false) {
  return `${event.batchStartedAt === undefined ? namespace : batchNamespace}${done ? "done" : "pending"}:${event.kind}:${event.id}`;
}

function read<T>(storageKey: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(storageKey) ?? "null") as T | null;
  } catch {
    return null;
  }
}

function write(storageKey: string, value: unknown): boolean {
  try {
    localStorage.setItem(storageKey, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function remove(storageKey: string) {
  try {
    localStorage.removeItem(storageKey);
  } catch {
    /* A saved terminal receipt takes precedence. */
  }
}

function backup() {
  if (typeof indexedDB === "undefined") return null;
  if (!receiptBackup) {
    receiptBackup = makeReceiptBackup<Event>(indexedDB, (a, b) => validStoredEvent(a) && matches(a, b));
  }
  return receiptBackup;
}
let receiptBackup: ReturnType<typeof makeReceiptBackup<Event>> | undefined;

async function terminal(event: Event, status: Terminal): Promise<Receipt> {
  try {
    const journal = backup();
    const fallback = await journal?.get(event.kind, event.id);
    if (fallback || !write(key(event, true), { event, status })) {
      if (!(await journal?.put(event, status))) return { status: "pending_retry" };
    }
  } catch { return { status: "pending_retry" }; }
  remove(key(event));
  return { status };
}

function matches(a: Event, b: Event) {
  return (
    a.kind === b.kind &&
    a.id === b.id &&
    a.mode === b.mode &&
    a.slug === b.slug &&
    a.version === b.version &&
    a.name === b.name &&
    a.batchStartedAt === b.batchStartedAt &&
    (a.kind === "start" ||
      (b.kind === "finish" &&
        a.score === b.score &&
        a.clears === b.clears &&
        a.end === b.end))
  );
}

function validStoredEvent(value: unknown): value is Event {
  if (!value || typeof value !== "object") return false;
  const event = value as Event;
  return (
    (event.kind === "start" || event.kind === "finish") &&
    typeof event.id === "string" &&
    idFormat.test(event.id) &&
    (event.mode === "normal" || event.mode === "hard") &&
    event.version === version &&
    typeof event.slug === "string" &&
    typeof event.name === "string" &&
    (event.batchStartedAt === undefined ||
      (Number.isSafeInteger(event.batchStartedAt) && event.batchStartedAt >= 0 &&
        event.batchStartedAt <= 253402214399999)) &&
    Array.from(event.name).length <= 20 &&
    (event.kind === "start" ||
      (Object.values(outcomes).includes(event.end) &&
        Number.isInteger(event.score) &&
        event.score >= 0 &&
        event.score <= maxScore(event.mode) &&
        Number.isInteger(event.clears) &&
        event.clears >= 0 &&
        event.clears <= 9))
  );
}

function queuedEvent(eventKey: string): Event | null {
  const value = read<unknown>(eventKey);
  return validStoredEvent(value) ? value : null;
}

function completedEvent(eventKey: string): Completed | null {
  const value = read<unknown>(eventKey);
  if (!value || typeof value !== "object") return null;
  const receipt = value as Completed;
  return validStoredEvent(receipt.event) &&
    (receipt.status === "accepted" || receipt.status === "rejected")
    ? receipt
    : null;
}

export function retryAfterSeconds(value: string | null, now = Date.now()): number {
  const header = value?.trim();
  if (!header) return 0;
  const seconds = /^\d+$/.test(header) ? Number(header) : Math.ceil((Date.parse(header) - now) / 1000);
  return Number.isSafeInteger(seconds) && seconds > 0 ? Math.min(3600, seconds) : 0;
}

async function rpc(
  config: Configuration,
  method: string,
  payload: Record<string, unknown>,
  keepalive = false,
) {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    manifest.submission.timeout_ms,
  );
  try {
    const response = await fetch(
      new URL(encodeURIComponent(method), config.endpoint),
      {
        method: "POST",
        headers: { apikey: config.key, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
        keepalive,
      },
    );
    if (
      response.status === 408 ||
      response.status === 425 ||
      response.status === 429 ||
      response.status >= 500
    ) {
      const delay = (method === "elevator_jump_start_batch_v1" || method === manifest.play_count.rpc)
        && (response.status === 429 || response.status === 503)
        ? retryAfterSeconds(response.headers.get("retry-after")) : 0;
      return delay ? { status: "pending_retry", retryAfterSeconds: delay } as const
        : { status: "pending_retry" } as const;
    }
    if (!response.ok) return { status: "rejected" } as const;
    return {
      status: "accepted",
      data: (await response.json()) as unknown,
    } as const;
  } catch {
    return { status: "pending_retry" } as const;
  } finally {
    clearTimeout(timeout);
  }
}

function deferredKey(event: Pick<Event, "kind" | "id">) {
  return deferredNamespace + event.kind + ":" + event.id;
}

function defer(event: Event): Receipt {
  if (!validStoredEvent(event)) return { status: "rejected" };
  const k = deferredKey(event);
  try {
    // Never change the saved route and date on repeat clicks or reloads.
    const value = localStorage.getItem(k);
    if (value !== null)
      return { status: validStoredEvent(JSON.parse(value)) ? "pending_retry" : "unavailable" };
    return { status: write(k, event) ? "pending_retry" : "unavailable" };
  } catch { return { status: "unavailable" }; }
}

function readDeferred(kind: Event["kind"], id: string) {
  const event = queuedEvent(deferredKey({ kind, id }));
  return event?.kind === kind && event.id === id ? event : null;
}

function sameStartIdentity(a: Event, b: StartEvent): boolean {
  return a.id === b.id && a.mode === b.mode && a.slug === b.slug &&
    a.version === b.version && a.name === b.name;
}

function primaryEntries(kind: Event["kind"], id: string): Array<{ event: Event; status: Terminal | "pending" }> {
  const legacy = { kind, id };
  const batch = { ...legacy, batchStartedAt: 0 };
  return [legacy, batch].flatMap(probe => {
    const pending = queuedEvent(key(probe));
    const done = completedEvent(key(probe, true));
    return [...(done ? [done] : []), ...(pending ? [{ event: pending, status: "pending" as const }] : [])];
  });
}

async function savedStart(id: string): Promise<StartEvent | null | undefined> {
  const candidates = primaryEntries("start", id);
  try {
    const other = await backup()?.get("start", id);
    if (other) {
      if (!validStoredEvent(other.event)) return undefined;
      candidates.push(other);
    }
  } catch { return undefined; }
  const event = candidates[0]?.event;
  if (event && candidates.some(x => !matches(x.event, event))) return undefined;
  return event?.kind === "start" ? event : null;
}

export async function sendQueuedStartBatch(
  mode: RankedMode, body: Record<string, unknown>, config = configuration(mode),
) {
  if (!config) return null;
  const result = await rpc(config, "elevator_jump_start_batch_v1", {
    ...body, p_game_slug: config.slug, p_client_version: version,
  }, true);
  // HTTP pressure and unavailable migrations are not per-play rejections.
  if (result.status === "accepted") return result.data;
  return result.status === "pending_retry" && result.retryAfterSeconds
    ? { status: "retry", retry_after_seconds: result.retryAfterSeconds } : null;
}
const batches = new Map<RankedMode, ReturnType<typeof createReceiptBatchClient>>();
function batchFor(mode: RankedMode, config: Configuration, existing = false) {
  let batch = batches.get(mode);
  if (!batch && (existing || import.meta.env.VITE_ELEVATOR_START_BATCH === "1") &&
      typeof indexedDB !== "undefined" && typeof IDBKeyRange !== "undefined" &&
      typeof globalThis.crypto?.randomUUID === "function") {
    const uuid = () => crypto.randomUUID();
    batch = createReceiptBatchClient({
      outbox: createReceiptOutbox({
        indexedDB, keyRange: IDBKeyRange, uuid,
        dbName: `elevator-jump-start-receipts:v2:${mode}`,
      }),
      uuid,
      online: () => navigator.onLine !== false,
      transport: body => sendQueuedStartBatch(mode, body, config),
    });
    batches.set(mode, batch);
  }
  return batch;
}

const memoryLegacyWait = new Map<RankedMode, number>();
const legacyWaitKey = (mode: RankedMode) => namespace + "start-retry-until:" + mode;

async function legacyRetryAt(mode: RankedMode) {
  const local = read<number>(legacyWaitKey(mode));
  const durable = await backup()?.getRetryAt(mode) ?? 0;
  return Math.max(memoryLegacyWait.get(mode) ?? 0, typeof local === "number" && Number.isSafeInteger(local) && local > 0 ? local : 0, durable);
}

async function keepLegacyRetryAt(mode: RankedMode, seconds: number) {
  const requested = Date.now() + seconds * 1000;
  // Keep a local deadline even if a storage failure follows the server response.
  const stored = read<number>(legacyWaitKey(mode));
  const until = Math.max(requested, memoryLegacyWait.get(mode) ?? 0,
    typeof stored === "number" && Number.isSafeInteger(stored) && stored > 0 ? stored : 0);
  memoryLegacyWait.set(mode, until);
  write(legacyWaitKey(mode), until);
  // Record the maximum in an atomic transaction even if the primary write
  // succeeded: another tab may replace or lose its primary storage view.
  try { await backup()?.keepRetryAt(mode, until); }
  catch { /* The current page still respects the known deadline. */ }
}

async function send(event: Event, config: Configuration, urgent: boolean): Promise<Receipt> {
  if (event.kind === "finish") {
    const { score, clears, end, ...startFields } = event;
    const start: StartEvent = { ...startFields, kind: "start" };
    const originalStart = await savedStart(start.id);
    if (originalStart === undefined) return { status: "pending_retry" };
    if (!originalStart || !matches(originalStart, start))
      return terminal(event, "rejected");
    let startReceipt = await dispatch(start, config);
    if (urgent && start.batchStartedAt !== undefined && startReceipt.status === "pending_retry") {
      try {
        const batch = batchFor(start.mode, config, true);
        if (await batch?.ensureReceipt(start.id)) startReceipt = await terminal(start, "accepted");
      } catch { /* retain the start and named finish for retry */ }
    }
    if (startReceipt.status === "pending_retry") return startReceipt;
    if (startReceipt.status !== "accepted") return terminal(event, "rejected");
    const result = await rpc(config, config.finishRpc, {
      p_play_id: event.id,
      p_display_name: event.name,
      p_game_slug: event.slug,
      p_client_version: event.version,
      p_score: score,
      p_cleared_stages: clears,
      p_result_type: end,
    });
    if (result.status === "pending_retry") return result;
    if (result.status === "rejected") return terminal(event, "rejected");
    const data = result.data as {
      accepted?: unknown;
      play_id?: unknown;
    } | null;
    if (data?.accepted === false) return terminal(event, "rejected");
    if (data?.accepted !== true || data.play_id !== event.id)
      return { status: "pending_retry" };
    return terminal(event, "accepted");
  }

  if (event.batchStartedAt !== undefined) {
    const batch = batchFor(event.mode, config, true);
    try {
      await batch?.append(event.id, event.batchStartedAt);
      if ((await batch?.getStatus(event.id))?.accepted)
        return terminal(event, "accepted");
    } catch { /* sync journal remains intact if IndexedDB cannot commit */ }
    return { status: "pending_retry" };
  }

  try {
    if ((await legacyRetryAt(event.mode)) > Date.now()) return { status: "pending_retry" };
  } catch {
    // A temporarily unreadable fallback can contain another tab's newer deadline.
    return { status: "pending_retry" };
  }
  const result = await rpc(config, manifest.play_count.rpc, {
    p_play_id: event.id,
    p_game_slug: event.slug,
  });
  if (result.status === "pending_retry") {
    if (result.retryAfterSeconds) await keepLegacyRetryAt(event.mode, result.retryAfterSeconds);
    return { status: "pending_retry" };
  }
  if (result.status === "rejected" || result.data === false)
    return terminal(event, "rejected");
  if (result.data !== true) return { status: "pending_retry" };
  return terminal(event, "accepted");
}

function dispatch(event: Event, config: Configuration, urgent = false): Promise<Receipt> {
  const eventKey = key(event);
  const flightKey = event.kind + ":" + event.id;
  const current = inFlight.get(flightKey);
  if (current) return matches(current.event, event) ? current.promise : Promise.resolve({ status: "rejected" });
  const promise = (async (): Promise<Receipt> => {
    let journal: ReturnType<typeof backup>;
    let fallback;
    try {
      journal = backup();
      fallback = await journal?.get(event.kind, event.id);
    }
    catch { return { status: "pending_retry" }; }
    const stored = primaryEntries(event.kind, event.id);
    if (stored.some(row => !matches(row.event, event))) return { status: "rejected" };
    if (fallback && (!validStoredEvent(fallback.event) || !matches(fallback.event, event)))
      return { status: "rejected" };
    const completed = [...stored, ...(fallback ? [fallback] : [])].filter(x => x.status !== "pending");
    if (completed.some(x => x.status !== completed[0]?.status)) return { status: "pending_retry" };
    if (completed[0]?.status === "accepted" || completed[0]?.status === "rejected")
      return { status: completed[0].status };
    if (!fallback && stored.length === 0 && !write(eventKey, event)) {
      try { if (!(await journal?.put(event))) return { status: "unavailable" }; }
      catch { return { status: "unavailable" }; }
    }
    return send(event, config, urgent);
  })().finally(() => inFlight.delete(flightKey));
  inFlight.set(flightKey, { event, promise });
  return promise;
}

export async function recordRunStart(run: Run): Promise<Receipt> {
  if (run.mode === "experiment" || run.endReason)
    return { status: "ineligible" };
  const config = configuration(run.mode);
  if (!config) return { status: "unavailable" };
  const existing = await savedStart(run.id);
  const intent = readDeferred("start", run.id);
  const event: StartEvent = {
    kind: "start",
    id: run.id,
    mode: run.mode,
    slug: config.slug,
    version,
    name: run.name,
    batchStartedAt: existing ? existing.batchStartedAt :
      intent ? intent.batchStartedAt : import.meta.env.VITE_ELEVATOR_START_BATCH === "1" ? Date.now() : undefined,
  };
  if (intent && intent.kind === "start" && !sameStartIdentity(event, intent)) return { status: "pending_retry" };
  if (existing === undefined) return defer(event);
  const result = validStoredEvent(event)
    ? await dispatch(event, config)
    : { status: "rejected" as const };
  if (result.status === "accepted" && intent && matches(intent, event)) remove(deferredKey(intent));
  return result;
}

export async function submitRunResult(run: Run): Promise<Receipt> {
  if (
    run.mode === "experiment" ||
    !run.endReason ||
    run.endReason === "experimentEnd"
  )
    return { status: "ineligible" };
  const config = configuration(run.mode);
  if (!config) return { status: run.name ? "unavailable" : "ineligible" };
  const known = await savedStart(run.id);
  const intent = readDeferred("start", run.id);
  const start = known ?? (intent?.kind === "start" ? intent : null);
  if (!start || !start.name) return { status: "ineligible" };
  if (
    start.mode !== run.mode ||
    start.version !== version ||
    start.slug !== config.slug
  )
    return { status: "ineligible" };
  const event: FinishEvent = {
    ...start,
    kind: "finish",
    score: run.score,
    clears: run.clears,
    end: outcomes[run.endReason],
  };
  if (!known) return defer(event);
  const result = validStoredEvent(event) ? await dispatch(event, config, true) : { status: "rejected" as const };
  const preserved = readDeferred("finish", event.id);
  if (result.status === "accepted" && preserved && matches(preserved, event)) remove(deferredKey(preserved));
  return result;
}

let backupRetryTimer: ReturnType<typeof setTimeout> | undefined;
let backupRetryAt = 0, backupFailures = 0;
let retryBothRoutes = false;
let backupScan: Promise<Event[]> | undefined;

function scheduleBackupRetry(batchOnly: boolean) {
  retryBothRoutes ||= !batchOnly;
  if (backupRetryTimer !== undefined || globalThis.navigator?.onLine === false) return;
  backupRetryTimer = setTimeout(() => {
    backupRetryTimer = undefined;
    void retryPending(!retryBothRoutes).catch(() => {});
  }, Math.max(1000, backupRetryAt - Date.now()));
}

export async function retryPending(batchOnly = false, force = false): Promise<void> {
  if (backupRetryAt > Date.now()) {
    if (!force) scheduleBackupRetry(batchOnly);
    return;
  }
  let fallbackEvents: Event[];
  try {
    backupScan ??= (async() => await backup()?.pending() ?? [])().finally(() => { backupScan = undefined; });
    fallbackEvents = await backupScan;
  } catch {
    if (!force) {
      const now = Date.now();
      if (backupRetryAt <= now) {
        backupRetryAt = now + Math.min(300000, 15000 * 2**backupFailures);
        backupFailures = Math.min(backupFailures + 1, 5);
      }
      scheduleBackupRetry(batchOnly);
    }
    return;
  }
  // Wait for a complete comparison before retrying IDs seen in either store.
  // A normal recovery sweep must not turn into a batch-only sweep.
  if (!force) {
    if (retryBothRoutes) batchOnly = false;
    retryBothRoutes = false;
    backupRetryAt = 0;
    backupFailures = 0;
    if (backupRetryTimer !== undefined) {
      clearTimeout(backupRetryTimer);
      backupRetryTimer = undefined;
    }
  }
  let keys: string[];
  try {
    keys = Array.from({ length: localStorage.length }, (_, index) =>
      localStorage.key(index),
    ).filter(
      (value): value is string =>
        value?.startsWith(deferredNamespace) === true ||
        value?.startsWith(`${batchNamespace}pending:`) === true ||
        (!batchOnly && value?.startsWith(`${namespace}pending:`) === true),
    );
  } catch {
    keys = [];
  }
  const localEvents = keys.flatMap((storageKey) => {
    const event = read<unknown>(storageKey);
    return validStoredEvent(event) && key(event) === storageKey ? [event] : [];
  });
  const retryDeferred = async (kind: Event["kind"]) => {
    await Promise.all(keys.filter(k => k.startsWith(deferredNamespace + kind + ":")).map(async k => {
      const intent = queuedEvent(k);
      if (!intent || deferredKey(intent) !== k || intent.kind !== kind ||
          (batchOnly && intent.batchStartedAt === undefined)) return;
      const config = configuration(intent.mode);
      if (config?.slug !== intent.slug) return;
      const stored = await savedStart(intent.id);
      if (stored === undefined || (stored && !sameStartIdentity(intent, stored))) return;
      if (!stored && intent.kind === "finish") return;
      const exact = stored ? { ...intent, batchStartedAt: stored.batchStartedAt } : intent;
      const outcome = await dispatch(exact, config);
      // Without a durable accepted marker the original intent remains recoverable.
      if (outcome.status === "accepted" && matches(queuedEvent(k) ?? intent, intent)) remove(k);
    }));
  };
  await retryDeferred("start");
  // Include events promoted during this sweep even if their primary outbox is
  // the only writable backend or the feature flag changed after the start.
  const deferredStarts = keys.flatMap(k => {
    const event = k.startsWith(deferredNamespace + "start:") ? queuedEvent(k) : null;
    return event && deferredKey(event) === k ? [event] : [];
  });
  const combined = new Map<string, Event>();
  const conflicts = new Set<string>();
  for (const event of [...localEvents, ...fallbackEvents]) {
    if (!validStoredEvent(event) || (batchOnly && event.batchStartedAt === undefined)) continue;
    const id = event.kind + ":" + event.id;
    const previous = combined.get(id);
    if (previous && !matches(previous, event)) conflicts.add(id);
    else combined.set(id, event);
  }
  const events = [...combined].filter(([id]) => !conflicts.has(id)).map(([,event]) => event);
  const replay = async (event: Event) => {
    const config = configuration(event.mode);
    if (config?.slug === event.slug) await dispatch(event, config);
  };
  // Snapshot starts first; bounded per-mode network attempts then publish confirmed results.
  const startEvents = events.filter(event => event.kind === "start");
  await Promise.all(startEvents.map(replay));
  await Promise.all((["normal", "hard"] as const).map(async mode => {
    const config = configuration(mode);
    if (!config) return;
    const exists = [...events, ...deferredStarts].some(event => event.mode === mode && event.batchStartedAt !== undefined);
    await batchFor(mode, config, exists)?.flush(force);
  }));
  if (force) return; // closing a page only attempts transport for already-queued starts.
  await Promise.all(startEvents.filter(event => event.batchStartedAt !== undefined).map(replay));
  await Promise.all(events.filter(event => event.kind === "finish").map(replay));
  await retryDeferred("start");
  await retryDeferred("finish");
}

export async function fetchTop30(mode: RankedMode): Promise<Ranking> {
  const config = configuration(mode);
  if (!config) return { status: "unavailable", entries: [] };
  const result = await rpc(config, "lab_ranking_page_v1", {
    p_game_slug: config.slug,
    p_tab: "best",
    p_offset: 0,
    p_limit: 30,
  });
  if (result.status !== "accepted")
    return { status: result.status, entries: [] };
  if (!Array.isArray(result.data) || result.data.length > 30)
    return { status: "pending_retry", entries: [] };
  const entries: Entry[] = [];
  for (const row of result.data) {
    if (
      !row ||
      !Number.isSafeInteger(row.rank_no) ||
      row.rank_no < 1 ||
      typeof row.display_name !== "string" ||
      !Number.isInteger(row.best_score) ||
      row.best_score < 0 ||
      row.best_score > maxScore(mode)
    ) {
      return { status: "pending_retry", entries: [] };
    }
    entries.push({
      rank: row.rank_no,
      name: row.display_name,
      score: row.best_score,
    });
  }
  return { status: "accepted", entries };
}

export function detailUrl(mode: RankedMode): string | null {
  return configuration(mode)?.detail ?? null;
}
