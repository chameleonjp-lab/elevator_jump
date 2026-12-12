import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRun } from "../../src/game/run";
import type { Run } from "../../src/game/types";

const fetchMock = vi.fn<typeof fetch>();
type RequestBody = { p_play_id: string; [name: string]: unknown };

function body(call = 0): RequestBody {
  return JSON.parse(String(fetchMock.mock.calls[call][1]?.body)) as RequestBody;
}

function useStorage() {
  const saved = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return saved.size;
    },
    getItem: (key) => saved.get(key) ?? null,
    setItem: (key, value) => {
      saved.set(key, value);
    },
    removeItem: (key) => {
      saved.delete(key);
    },
    clear: () => saved.clear(),
    key: (index) => Array.from(saved.keys())[index] ?? null,
  };
  vi.stubGlobal("localStorage", storage);
}

function finish(
  run: Run,
  reason: Run["endReason"] = "gameOver",
  score = 0,
  clears = 0,
) {
  return { ...run, endReason: reason, score, clears };
}

async function adapter() {
  return await import("../../src/integration/lab");
}

beforeEach(() => {
  vi.stubGlobal("location", new URL("https://chameleonjp-lab.github.io/elevator_jump/"));
  vi.resetModules();
  vi.stubEnv("VITE_LAB_PUBLISHABLE_KEY", "sb_publishable_mock");
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (_url, request) => {
    const data = JSON.parse(String(request?.body)) as RequestBody;
    return data.p_result_type
      ? Response.json({ accepted: true, play_id: data.p_play_id })
      : Response.json(true);
  });
  vi.stubGlobal("fetch", fetchMock);
  useStorage();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Lab rankings", () => {
  it("does not call a server or promote runs played with a disabled catalog", async () => {
    const lab = await adapter();
    vi.stubEnv("VITE_LAB_PUBLISHABLE_KEY", "");
    const run = createRun("normal", "太郎", 10);
    expect(await lab.recordRunStart(run)).toEqual({ status: "unavailable" });
    expect(await lab.submitRunResult(finish(run))).toEqual({
      status: "unavailable",
    });
    expect(await lab.fetchTop30("normal")).toEqual({
      status: "unavailable",
      entries: [],
    });
    expect(lab.detailUrl("normal")).toBeNull();
    vi.stubEnv("VITE_LAB_PUBLISHABLE_KEY", "sb_publishable_mock");
    await lab.retryPending();
    expect(await lab.submitRunResult(finish(run))).toEqual({
      status: "ineligible",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("counts anonymous starts without a name and keeps experimental play out", async () => {
    const lab = await adapter();
    const guest = createRun("normal", "", 4);
    const experiment = createRun("experiment", "太郎", 5);
    expect(await lab.recordRunStart(experiment)).toEqual({
      status: "ineligible",
    });
    expect(await lab.recordRunStart(guest)).toEqual({ status: "accepted" });
    expect(
      await lab.submitRunResult(finish({ ...guest, name: "太郎" })),
    ).toEqual({ status: "ineligible" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(body()).toEqual({
      p_play_id: guest.id,
      p_game_slug: "elevator_jump_normal_ej6_lift5",
    });
  });

  it.each([
    ["allClear", "clear", 6300, 9],
    ["gameOver", "game_over", 0, 0],
    ["retired", "retire", 800, 1],
  ] as const)(
    "sends %s once, with the name fixed at the start",
    async (reason, result, score, clears) => {
      const lab = await adapter();
      const run = createRun("hard", "太郎", 4);
      const ended = finish({ ...run, name: "" }, reason, score, clears);
      await lab.recordRunStart(run);
      expect(await lab.submitRunResult(ended)).toEqual({ status: "accepted" });
      expect(await lab.submitRunResult(ended)).toEqual({ status: "accepted" });
      expect(await lab.submitRunResult({ ...ended, score: score + 1 })).toEqual(
        { status: "rejected" },
      );
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(body(1)).toEqual({
        p_display_name: "太郎",
        p_game_slug: "elevator_jump_hard_ej6_lift5",
        p_client_version: "ej-6/lift-5",
        p_play_id: run.id,
        p_score: score,
        p_result_type: result,
        p_cleared_stages: clears,
      });
    },
  );

  it("reuses the queued ID after interruption in two independent tabs", async () => {
    const firstTab = await adapter();
    const first = createRun("normal", "二人", 11);
    const second = createRun("hard", "三人", 12);
    fetchMock
      .mockRejectedValueOnce(new Error("network"))
      .mockRejectedValueOnce(new Error("network"));
    expect(await firstTab.recordRunStart(first)).toEqual({
      status: "pending_retry",
    });
    vi.resetModules();
    const secondTab = await adapter();
    expect(await secondTab.recordRunStart(second)).toEqual({
      status: "pending_retry",
    });
    await Promise.all([firstTab.retryPending(), secondTab.retryPending()]);
    expect(
      fetchMock.mock.calls.slice(2).map((_, i) => body(i + 2).p_play_id),
    ).toEqual(expect.arrayContaining([first.id, second.id]));
    const count = fetchMock.mock.calls.length;
    await secondTab.retryPending();
    expect(fetchMock).toHaveBeenCalledTimes(count);
    expect(await firstTab.submitRunResult(finish(first))).toEqual({
      status: "accepted",
    });
    expect(await secondTab.submitRunResult(finish(second))).toEqual({
      status: "accepted",
    });
  });

  it("waits for the start before sending a result and keeps the exact result for retry", async () => {
    const lab = await adapter();
    const run = createRun("normal", "太郎", 13);
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    expect(await lab.recordRunStart(run)).toEqual({ status: "pending_retry" });
    expect(await lab.submitRunResult(finish(run))).toEqual({
      status: "pending_retry",
    });
    expect(fetchMock.mock.calls.map((_, i) => body(i).p_result_type)).toEqual([
      undefined,
      undefined,
    ]);
    await lab.retryPending();
    expect(body(2)).toEqual(body(0));
    expect(body(3).p_play_id).toBe(run.id);
    expect(body(3).p_result_type).toBe("game_over");
  });

  it("rejects a hard client error and retains a mismatched receipt for retry", async () => {
    const lab = await adapter();
    const denied = createRun("normal", "太郎", 14);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 403 }));
    expect(await lab.recordRunStart(denied)).toEqual({ status: "rejected" });
    expect(await lab.submitRunResult(finish(denied))).toEqual({
      status: "rejected",
    });
    const run = createRun("normal", "太郎", 15);
    await lab.recordRunStart(run);
    fetchMock.mockResolvedValueOnce(
      Response.json({ accepted: true, play_id: denied.id }),
    );
    expect(await lab.submitRunResult(finish(run))).toEqual({
      status: "pending_retry",
    });
    await lab.retryPending();
    expect(body(2)).toEqual(body(3));
  });

  it("accepts a perfect game in both ranked modes and rejects an oversized score", async () => {
    const lab = await adapter();
    const row = [{ rank_no: 1, display_name: "九階", best_score: 6300 }];
    fetchMock.mockResolvedValueOnce(Response.json(row)).mockResolvedValueOnce(Response.json(row));
    expect((await lab.fetchTop30("hard")).entries[0].score).toBe(6300);
    expect((await lab.fetchTop30("normal")).entries[0].score).toBe(6300);
    fetchMock.mockResolvedValueOnce(Response.json([{ ...row[0], best_score: 6301 }]));
    expect((await lab.fetchTop30("normal")).entries).toEqual([]);
  });

  it("reads up to 30 best-score entries per mode, keeping ties and empty boards", async () => {
    const lab = await adapter();
    fetchMock
      .mockResolvedValueOnce(
        Response.json([
          { rank_no: 1, display_name: "太郎", best_score: 100 },
          { rank_no: 1, display_name: "三人", best_score: 100 },
          { rank_no: 3, display_name: "二人", best_score: 0 },
        ]),
      )
      .mockResolvedValueOnce(Response.json([]));
    expect(await lab.fetchTop30("normal")).toEqual({
      status: "accepted",
      entries: [
        { rank: 1, name: "太郎", score: 100 },
        { rank: 1, name: "三人", score: 100 },
        { rank: 3, name: "二人", score: 0 },
      ],
    });
    expect(await lab.fetchTop30("hard")).toEqual({
      status: "accepted",
      entries: [],
    });
    expect(body()).toEqual({
      p_game_slug: "elevator_jump_normal_ej6_lift5",
      p_tab: "best",
      p_limit: 30,
      p_offset: 0,
    });
    expect(body(1).p_game_slug).toBe("elevator_jump_hard_ej6_lift5");
    expect(lab.detailUrl("hard")).toContain("game=elevator_jump&difficulty=hard");
  });
});

it("preserves the send interval across tabs without blocking a result's explicit start check", async () => {
  const { createReceiptOutbox } = await import("../../src/integration/start-batch.mjs");
  let state = {owner:"first",producer:"fixture",last:2,ack:0,leaseUntil:20_000,failures:0};
  const request = (read: () => unknown) => {
    const req: any = {};
    queueMicrotask(() => { req.result=read();req.onsuccess(); });
    return req;
  };
  const db = {open:()=>request(()=>({transaction() {
    const tx: any = {objectStore:()=>({
      get:()=>request(()=>structuredClone(state)),
      put:(row:typeof state)=>request(()=>{state=structuredClone(row);}),
      getAll:(floor:number)=>request(()=>[{seq:2}].filter(row=>row.seq>=floor)),
    })};
    setTimeout(()=>tx.oncomplete(),0);
    return tx;
  }}))};
  const args={indexedDB:db as unknown as IDBFactory,keyRange:{lowerBound:(n:number)=>n} as unknown as typeof IDBKeyRange,uuid:()=>"fixture",dbName:"fixture"};
  const a=createReceiptOutbox(args), b=createReceiptOutbox(args);
  await a.settle({owner:"first", rows:[{seq:1}]}, {status:"accepted",accepted_through:1},60_000,()=>0.5);
  expect(await b.claim(60_001,true,"closing")).toBeNull();
  expect(await b.claim(119_999,true,"edge")).toBeNull();
  const named=await b.claim(60_002,"named-result","named");
  expect(named?.first).toBe(2);
  state.owner="";state.leaseUntil=0;
  expect((await b.claim(120_000,true,"due"))?.first).toBe(2);
});

it("keeps a progressing partial receipt at the normal interval without acknowledging its tail", async () => {
  const { createReceiptOutbox } = await import("../../src/integration/start-batch.mjs");
  for (const mode of ["normal","hard"]) {
    let state = {owner:"first",producer:"fixture",last:36,ack:0,leaseUntil:20_000,failures:0};
    const request = (read: () => unknown) => {
      const req: any = {};
      queueMicrotask(() => { req.result=read();req.onsuccess(); });
      return req;
    };
    const db = {open:()=>request(()=>({transaction() {
      const tx: any = {objectStore:()=>({
        get:()=>request(()=>structuredClone(state)),
        put:(row:typeof state)=>request(()=>{state=structuredClone(row);}),
        getAll:(floor:number,limit:number)=>request(()=>
          Array.from({length:state.last-floor+1},(_,i)=>({seq:floor+i})).slice(0,limit)),
      })};
      setTimeout(()=>tx.oncomplete(),0);
      return tx;
    }}))};
    const args={indexedDB:db as unknown as IDBFactory,keyRange:{lowerBound:(n:number)=>n} as unknown as typeof IDBKeyRange,uuid:()=>"fixture",dbName:"fixture-"+mode};
    const a=createReceiptOutbox(args), b=createReceiptOutbox(args);
    let packet={owner:"first",rows:Array.from({length:30},(_,i)=>({seq:i+1}))};
    let time=60_000;
    for (let n=1;n<=4;n++) {
      const wait=n===1 ? 90_000 : 60_000;
      await a.settle(packet,{status:"accepted",accepted_through:n,retry_after_seconds:n===1?90:0},time,()=>0.5);
      expect(state.ack).toBe(n);
      expect(await b.claim(time+wait-1,true,"too-early")).toBeNull();
      time+=wait;
      const next=await b.claim(time,false,"tab-"+n);
      expect(next?.first).toBe(n+1);
      expect(next?.rows[0].seq).toBe(n+1);
      expect(await a.claim(time,true,"other-tab")).toBeNull();
      if (!next) throw new Error("Expected a pending receipt suffix");
      packet=next;
    }
    for (const wait of [60_000,120_000]) {
      await a.settle(packet,{status:"accepted",accepted_through:4},time,()=>0.5);
      expect(state.ack).toBe(4);
      expect(await b.claim(time+wait-1,true,"delay-still-active")).toBeNull();
      time+=wait;
      const retry=await b.claim(time,false,"retry-"+wait);
      expect(retry?.first).toBe(5);
      if (!retry) throw new Error("Expected the same unacknowledged suffix");
      packet=retry;
    }
  }
});

describe("uncertain start identities", () => {
  it("leaves both journals intact when one play exists under two routes", async () => {
    const lab = await adapter();
    const run = createRun("normal", "端末", 11);
    const start = {
      kind: "start", id: run.id, mode: "normal", name: run.name,
      slug: "elevator_jump_normal_ej6_lift5", version: "ej-6/lift-5",
    };
    const legacy = "elevator-jump:lab:1:pending:start:" + run.id;
    const batch = "elevator-jump:lab:batch:1:pending:start:" + run.id;
    localStorage.setItem(legacy, JSON.stringify(start));
    localStorage.setItem(batch, JSON.stringify({ ...start, batchStartedAt: 1796767199999 }));
    expect(await lab.recordRunStart(run)).toEqual({ status: "pending_retry" });
    expect(await lab.submitRunResult(finish(run))).toEqual({ status: "pending_retry" });
    await lab.retryPending();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(localStorage.getItem(legacy)).toContain(run.id);
    expect(localStorage.getItem(batch)).toContain(run.id);
  });
});

describe("temporarily unreadable backup storage", () => {
  it("preserves an unsent start and named result until local journals can be reconciled", async () => {
    vi.stubEnv("VITE_ELEVATOR_START_BATCH", "0");
    vi.stubGlobal("indexedDB", { open: () => { throw new Error("Backup temporarily unreadable"); } });
    const lab = await adapter();
    const run = createRun("hard", "端末", 15);
    expect(await lab.recordRunStart(run)).toEqual({ status: "pending_retry" });
    expect(await lab.submitRunResult(finish(run))).toEqual({ status: "pending_retry" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(localStorage.getItem("elevator-jump:lab:deferred:1:start:" + run.id)).toContain(run.id);
    expect(localStorage.getItem("elevator-jump:lab:deferred:1:finish:" + run.id)).toContain(run.id);
    vi.stubGlobal("indexedDB", undefined);
    await lab.retryPending();
    await lab.retryPending();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(body(0).p_play_id).toBe(run.id);
    expect(body(1).p_display_name).toBe("端末");
  });
});

it("uses the same wait for Retry-After seconds or an HTTP date", async () => {
  const { retryAfterSeconds } = await import("../../src/integration/lab");
  const now = Date.parse("2026-12-06T14:59:59Z");
  expect(retryAfterSeconds("600", now)).toBe(600);
  expect(retryAfterSeconds(new Date(now + 600_000).toUTCString(), now)).toBe(600);
  expect(retryAfterSeconds(null, now)).toBe(0);
  expect(retryAfterSeconds("not-a-date", now)).toBe(0);
  expect(retryAfterSeconds("7200", now)).toBe(3600);
});

it("does not add batch timing fields to the existing named receipt contract",async()=>{
  const lab=await adapter();
  fetchMock.mockResolvedValueOnce(new Response(null,{status:503,headers:{"Retry-After":"600"}}));
  const run=createRun("normal","端末",11);
  expect(await lab.recordRunStart(run)).toEqual({status:"pending_retry"});
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("passes the actual HTTP wait to the batch transport for Normal and Hard",async()=>{
  const lab=await adapter();
  const now=Date.parse("2026-12-06T14:59:59Z");
  vi.spyOn(Date,"now").mockReturnValue(now);
  try{
    const payload={p_producer_id:"fixture",p_from:1,p_play_ids:["fixture-start"],p_play_days:["2026-12-06"]};
    fetchMock
      .mockResolvedValueOnce(new Response(null,{status:429,headers:{"Retry-After":"600"}}))
      .mockResolvedValueOnce(new Response(null,{status:503,headers:{"Retry-After":new Date(now+600000).toUTCString()}}))
      .mockResolvedValueOnce(new Response(null,{status:503}));
    expect(await lab.sendQueuedStartBatch("normal",payload)).toEqual({status:"retry",retry_after_seconds:600});
    expect(await lab.sendQueuedStartBatch("hard",payload)).toEqual({status:"retry",retry_after_seconds:600});
    expect(await lab.sendQueuedStartBatch("hard",payload)).toBeNull();
    expect(body(0).p_game_slug).toBe("elevator_jump_normal_ej6_lift5");
    expect(body(1).p_game_slug).toBe("elevator_jump_hard_ej6_lift5");
  }finally{vi.restoreAllMocks();}
});

it("blocks handoff and rechecks storage after a temporary IndexedDB getter denial", async () => {
  vi.useFakeTimers();
  const property=Object.getOwnPropertyDescriptor(globalThis,"indexedDB");
  let denied=true;
  Object.defineProperty(globalThis,"indexedDB",{configurable:true,get(){
    if(denied)throw new DOMException("fixture blocks IndexedDB","SecurityError");
    return undefined;
  }});
  try{
    const lab=await adapter();
    const run=createRun("normal","",29);
    expect(await lab.recordRunStart(run)).toEqual({status:"pending_retry"});
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(lab.retryPending(true,true)).resolves.toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
    await expect(lab.retryPending(true)).resolves.toBeUndefined();
    await expect(lab.retryPending()).resolves.toBeUndefined();
    expect(vi.getTimerCount()).toBe(1);
    expect(fetchMock).not.toHaveBeenCalled();
    denied=false;
    await vi.advanceTimersByTimeAsync(14999);
    expect(fetchMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(body().p_play_id).toBe(run.id);
  }finally{
    if(property)Object.defineProperty(globalThis,"indexedDB",property);
    else Reflect.deleteProperty(globalThis,"indexedDB");
    vi.useRealTimers();
  }
});

it("preserves the old start wait across a new tab and does not stop the other ranked mode", async () => {
  const first = await adapter();
  const startedAt = Date.parse("2026-12-11T14:59:59Z");
  const clock = vi.spyOn(Date,"now").mockReturnValue(startedAt);
  try {
    fetchMock.mockResolvedValueOnce(new Response(null,{status:429,headers:{"Retry-After":"600"}}));
    const normal = createRun("normal", "", 11);
    const hard = createRun("hard", "", 13);
    expect(await first.recordRunStart(normal)).toEqual({status:"pending_retry"});
    vi.resetModules();
    const reopened = await adapter();
    clock.mockReturnValue(startedAt+599_999);
    await reopened.retryPending(false,true); // Page exit must not shorten the wait.
    await reopened.retryPending();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await reopened.recordRunStart(hard)).toEqual({status:"accepted"});
    expect(body(1).p_game_slug).toBe("elevator_jump_hard_ej6_lift5");
    clock.mockReturnValue(startedAt+600_000);
    await reopened.retryPending();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(body(2)).toEqual(body(0));
    expect(body(2).p_play_id).toBe(normal.id);
  } finally { clock.mockRestore(); }
});

it("keeps the mode deadline if the primary deadline disappears after a successful write", async () => {
  let durable = 0;
  vi.stubGlobal("indexedDB", {});
  vi.doMock("../../src/integration/receipt-backup.mjs", () => ({
    makeReceiptBackup: () => ({
      get: async () => undefined,
      pending: async () => [],
      getRetryAt: async () => durable,
      keepRetryAt: async (_mode: string, until: number) => { durable = Math.max(durable,until); },
    }),
  }));
  const start = Date.parse("2026-12-11T14:59:59Z");
  const clock = vi.spyOn(Date,"now").mockReturnValue(start);
  try {
    const lab = await adapter();
    const run = createRun("normal", "", 11);
    fetchMock.mockResolvedValueOnce(new Response(null,{status:503,headers:{"Retry-After":"600"}}));
    expect(await lab.recordRunStart(run)).toEqual({status:"pending_retry"});
    const waitKey="elevator-jump:lab:1:start-retry-until:normal";
    expect(localStorage.getItem(waitKey)).not.toBeNull();
    localStorage.removeItem(waitKey);
    vi.resetModules();
    const reopened = await adapter();
    clock.mockReturnValue(start+599_999);
    await reopened.retryPending();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    clock.mockReturnValue(start+600_000);
    await reopened.retryPending();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(body(0)).toEqual(body(1));
    expect(body(1).p_play_id).toBe(run.id);
  } finally {
    clock.mockRestore();
    vi.doUnmock("../../src/integration/receipt-backup.mjs");
  }
});
