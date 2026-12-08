type OutboxPacket = { owner: string; rows: { seq: number }[] };
type ReceiptState = { known: boolean; accepted: boolean };
type Body = { p_producer_id: string; p_from: number; p_play_ids: string[]; p_play_days: string[] };
export function createReceiptOutbox(options: {
  indexedDB: IDBFactory; keyRange: typeof IDBKeyRange; uuid(): string; dbName: string;
}): {
  append(id: string, startedAt: number): Promise<unknown>;
  getStatus(id: string): Promise<ReceiptState>;
  claim(now: number, force: boolean | 'named-result', owner: string): Promise<(OutboxPacket & { producer: string; first: number }) | null>;
  settle(sent: OutboxPacket, reply: unknown, now: number, random: () => number): Promise<boolean>;
};
export function createReceiptBatchClient(options: {
  outbox: ReturnType<typeof createReceiptOutbox>;
  transport(body: Body): Promise<unknown>; uuid(): string;
  online(): boolean;
}): ReturnType<typeof createReceiptOutbox> & {
  flush(force?: boolean): Promise<boolean | undefined>;
  ensureReceipt(id: string): Promise<boolean>;
};
