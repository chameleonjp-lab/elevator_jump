type Saved<E> = { event: E; status: "pending" | "accepted" | "rejected" };

export function makeReceiptBackup<E extends { kind: string; id: string }>(
  dbFactory: IDBFactory,
  matches: (left: E, right: E) => boolean,
  dbName?: string,
): {
  get(kind: E["kind"], id: string): Promise<Saved<E> | undefined>;
  put(event: E, status?: Saved<E>["status"]): Promise<boolean>;
  getRetryAt(mode: string): Promise<number>;
  keepRetryAt(mode: string, retryAt: number): Promise<void>;
  pending(): Promise<E[]>;
};
