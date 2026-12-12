// Same-origin backup for the complete start/finish event if the primary
// LocalStorage journal cannot write. A missing database is not a read failure.
export function makeReceiptBackup(dbFactory, matches, dbName = "elevator-jump:lab-rescue:v1") {
  const missing = Symbol();
  let opened;
  function readRequest(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  async function open(create) {
    if (!opened) {
      let absent = false;
      const request = dbFactory.open(dbName);
      request.onupgradeneeded = () => {
        if (!create) {
          absent = true;
          request.transaction.abort();
        } else request.result.createObjectStore("events", { keyPath: "key" });
      };
      const pending = readRequest(request).then(db => {
        db.onversionchange = () => { db.close(); if (opened === pending) opened = undefined; };
        return db;
      }).catch(error => {
        if (opened === pending) opened = undefined;
        throw absent ? missing : error;
      });
      opened = pending;
    }
    try { return await opened; }
    catch (error) {
      if (error !== missing) throw error;
      return create ? open(true) : null;
    }
  }
  async function tx(mode, work) {
    const db = await open(mode === "readwrite");
    if (!db) return undefined;
    const transaction = db.transaction("events", mode);
    const done = new Promise((resolve, reject) => {
      transaction.oncomplete = resolve;
      transaction.onabort = () => reject(transaction.error);
    });
    const working = Promise.resolve().then(() => work(transaction.objectStore("events"))).catch(error => {
      try { transaction.abort(); } catch { /* Already aborted. */ }
      throw error;
    });
    return (await Promise.all([working, done]))[0];
  }
  const keyOf = (kind, id) => kind + ":" + id;
  return {
    get(kind, id) { return tx("readonly", store => readRequest(store.get(keyOf(kind, id)))); },
    async put(event, status = "pending") {
      return await tx("readwrite", async store => {
        const key = keyOf(event.kind, event.id);
        const old = await readRequest(store.get(key));
        if (old && !matches(old.event, event)) return false;
        if (old && old.status !== "pending") return old.status === status || status === "pending";
        await readRequest(store.put({ key, event, status }));
        return true;
      }) ?? false;
    },
    async getRetryAt(mode) {
      const row = await tx("readonly", store => readRequest(store.get("retry:" + mode)));
      return Number.isSafeInteger(row?.retryAt) && row.retryAt > 0 ? row.retryAt : 0;
    },
    async keepRetryAt(mode, retryAt) {
      await tx("readwrite", async store => {
        const key = "retry:" + mode;
        const old = await readRequest(store.get(key));
        if (!Number.isSafeInteger(old?.retryAt) || old.retryAt < retryAt) {
          await readRequest(store.put({key, retryAt}));
        }
      });
    },
    async pending() {
      return await tx("readonly", async store => (await readRequest(store.getAll())).flatMap(row =>
        row?.status === "pending" ? [row.event] : [])) ?? [];
    }
  };
}
