import manifest from "../../ranking-manifest.json";
import { maxScore, PHYSICS, ruleset } from "../game/run";
import type { Run } from "../game/types";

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

const version = (mode: RankedMode) => `${ruleset(mode)}/${PHYSICS}`;
const namespace = "elevator-jump:lab:1:";
const idFormat =
  /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;
const inFlight = new Map<string, Promise<Receipt>>();
const outcomes = {
  allClear: "clear",
  gameOver: "game_over",
  retired: "retire",
} as const;

function httpsUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function configuration(mode: RankedMode) {
  const key = import.meta.env.VITE_LAB_PUBLISHABLE_KEY;
  const modes = manifest.ranking_entries as readonly {
    mode_id: string;
    client_version?: string;
    game_slug: string | null;
    detail_url: string | null;
  }[];
  const row = modes.find((entry) => entry.mode_id === mode);
  const finishRpc: string | null = manifest.submission.rpc;
  const normal = modes.find((entry) => entry.mode_id === "normal");
  const hard = modes.find((entry) => entry.mode_id === "hard");
  if (
    !manifest.enabled ||
    (row?.client_version ?? manifest.client_version) !== version(mode) ||
    !normal?.game_slug ||
    !hard?.game_slug ||
    normal.game_slug === hard.game_slug ||
    !httpsUrl(normal.detail_url) ||
    !httpsUrl(hard.detail_url) ||
    !row?.game_slug ||
    !finishRpc ||
    !httpsUrl(manifest.canonical_url) ||
    !httpsUrl(row.detail_url) ||
    !httpsUrl(manifest.lab.project_url) ||
    typeof key !== "string" ||
    !key.startsWith("sb_publishable_")
  )
    return null;
  return {
    slug: row.game_slug,
    detail: row.detail_url,
    endpoint: new URL("/rest/v1/rpc/", manifest.lab.project_url),
    key,
    finishRpc,
  };
}
type Configuration = NonNullable<ReturnType<typeof configuration>>;

function key(event: Pick<Event, "kind" | "id">, done = false) {
  return `${namespace}${done ? "done" : "pending"}:${event.kind}:${event.id}`;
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

function terminal(event: Event, status: Terminal): Receipt {
  if (write(key(event, true), { event, status })) remove(key(event));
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
    event.version === version(event.mode) &&
    typeof event.slug === "string" &&
    typeof event.name === "string" &&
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

async function rpc(
  config: Configuration,
  method: string,
  payload: Record<string, unknown>,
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
      },
    );
    if (
      response.status === 408 ||
      response.status === 425 ||
      response.status === 429 ||
      response.status >= 500
    ) {
      return { status: "pending_retry" } as const;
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

async function send(event: Event, config: Configuration): Promise<Receipt> {
  if (event.kind === "finish") {
    const { score, clears, end, ...startFields } = event;
    const start: StartEvent = { ...startFields, kind: "start" };
    const savedStart =
      completedEvent(key(start, true))?.event ?? queuedEvent(key(start));
    if (!savedStart || !matches(savedStart, start))
      return terminal(event, "rejected");
    const startReceipt = await dispatch(start, config);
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

  const result = await rpc(config, manifest.play_count.rpc, {
    p_play_id: event.id,
    p_game_slug: event.slug,
  });
  if (result.status === "pending_retry") return result;
  if (result.status === "rejected" || result.data === false)
    return terminal(event, "rejected");
  if (result.data !== true) return { status: "pending_retry" };
  return terminal(event, "accepted");
}

function dispatch(event: Event, config: Configuration): Promise<Receipt> {
  const eventKey = key(event);
  const saved = completedEvent(key(event, true));
  if (saved)
    return Promise.resolve({
      status: matches(saved.event, event) ? saved.status : "rejected",
    });
  const queued = queuedEvent(eventKey);
  if (queued && !matches(queued, event))
    return Promise.resolve({ status: "rejected" });
  const current = inFlight.get(eventKey);
  if (current) return current;
  if (!queued && !write(eventKey, event))
    return Promise.resolve({ status: "unavailable" });
  const promise = send(event, config).finally(() => inFlight.delete(eventKey));
  inFlight.set(eventKey, promise);
  return promise;
}

export async function recordRunStart(run: Run): Promise<Receipt> {
  if (run.mode === "experiment" || run.endReason)
    return { status: "ineligible" };
  const config = configuration(run.mode);
  if (!config) return { status: "unavailable" };
  const event: StartEvent = {
    kind: "start",
    id: run.id,
    mode: run.mode,
    slug: config.slug,
    version: version(run.mode),
    name: run.name,
  };
  return validStoredEvent(event)
    ? dispatch(event, config)
    : { status: "rejected" };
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
  const startKey = { kind: "start", id: run.id } as const;
  const start =
    completedEvent(key(startKey, true))?.event ?? queuedEvent(key(startKey));
  if (!start || !start.name) return { status: "ineligible" };
  if (
    start.mode !== run.mode ||
    start.version !== version(run.mode) ||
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
  return validStoredEvent(event)
    ? dispatch(event, config)
    : { status: "rejected" };
}

export async function retryPending(): Promise<void> {
  let keys: string[];
  try {
    keys = Array.from({ length: localStorage.length }, (_, index) =>
      localStorage.key(index),
    ).filter(
      (value): value is string =>
        value?.startsWith(`${namespace}pending:`) === true,
    );
  } catch {
    return;
  }
  await Promise.all(
    keys.map(async (storageKey) => {
      const event = read<unknown>(storageKey);
      if (!validStoredEvent(event) || key(event) !== storageKey) return;
      const config = configuration(event.mode);
      if (config?.slug === event.slug) await dispatch(event, config);
    }),
  );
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
