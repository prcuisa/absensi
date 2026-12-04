"use client";
import type { AttendanceSubmission } from "./schema";

/**
 * IndexedDB queue for attendance captured while offline.
 * Entries are NOT attendance records: they are requests the server will
 * validate on reconnection (server time is the official time; delayed
 * submissions are sent to HR review).
 */
const DB_NAME = "absensi-offline";
const STORE = "pending-attendance";

export interface PendingAttendance {
  clientEventId: string;
  payload: AttendanceSubmission;
  createdAt: string;
  lastError?: string;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "clientEventId" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    t.oncomplete = () => db.close();
  });
}

export const offlineQueue = {
  add: (item: PendingAttendance) => tx("readwrite", (s) => s.put(item)),
  remove: (id: string) => tx("readwrite", (s) => s.delete(id)),
  all: () => tx<PendingAttendance[]>("readonly", (s) => s.getAll() as IDBRequest<PendingAttendance[]>),
};

export type SyncOutcome =
  | { kind: "synced"; item: PendingAttendance; result: AttendanceResult }
  | { kind: "failed"; item: PendingAttendance; error: string; permanent: boolean };

export interface AttendanceResult {
  status: "accepted" | "flagged" | "pending_review" | "rejected";
  occurredAt: string;
  replay: boolean;
  message: string;
  risk: { score: number; level: string; rules: { code: string; detail: string }[] };
}

export async function postAttendance(payload: AttendanceSubmission): Promise<
  { ok: true; result: AttendanceResult } | { ok: false; error: string; status: number }
> {
  const res = await fetch("/api/attendance", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    credentials: "same-origin",
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, error: body.error ?? "Gagal mengirim absen.", status: res.status };
  return { ok: true, result: body as AttendanceResult };
}

/** Sends every queued entry once. Network errors keep the entry queued. */
export async function flushOfflineQueue(): Promise<SyncOutcome[]> {
  const items = (await offlineQueue.all()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const outcomes: SyncOutcome[] = [];
  for (const item of items) {
    try {
      const r = await postAttendance(item.payload);
      if (r.ok) {
        await offlineQueue.remove(item.clientEventId);
        outcomes.push({ kind: "synced", item, result: r.result });
      } else {
        // 4xx = the server decided (e.g. already checked in): drop it, show why.
        const permanent = r.status >= 400 && r.status < 500 && r.status !== 401 && r.status !== 429;
        if (permanent) await offlineQueue.remove(item.clientEventId);
        else await offlineQueue.add({ ...item, lastError: r.error });
        outcomes.push({ kind: "failed", item, error: r.error, permanent });
        if (r.status === 401) break;
      }
    } catch {
      outcomes.push({ kind: "failed", item, error: "Masih offline", permanent: false });
      break;
    }
  }
  return outcomes;
}
