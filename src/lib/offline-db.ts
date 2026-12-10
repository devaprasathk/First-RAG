import { openDB, type IDBPDatabase } from "idb";
import type { CachedSummary } from "./types";

const DB_NAME = "citemind-offline-db";
const DB_VERSION = 1;

interface SharedFileRecord {
  id: string;
  name: string;
  type: string;
  blob: Blob;
  receivedAt: number;
}

interface StoredSummaryRecord extends CachedSummary {
  key: string;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("summaries")) {
          db.createObjectStore("summaries", { keyPath: "key" });
        }
        if (!db.objectStoreNames.contains("shared_files")) {
          db.createObjectStore("shared_files", { keyPath: "id" });
        }
      },
    });
  }
  return dbPromise;
}

export function summaryCacheKey(
  workspaceId: string,
  subject: string,
  unit: string
): string {
  return `${workspaceId}::${subject.toLowerCase()}::${unit.toLowerCase()}`;
}

export async function saveSummaryOffline(summary: CachedSummary): Promise<void> {
  const db = await getDb();
  const key = summaryCacheKey(
    summary.workspace_id,
    summary.subject,
    summary.unit
  );
  const record: StoredSummaryRecord = { ...summary, key };
  await db.put("summaries", record);
}

export async function getOfflineSummaries(
  workspaceId: string
): Promise<CachedSummary[]> {
  const db = await getDb();
  const all = (await db.getAll("summaries")) as StoredSummaryRecord[];
  return all
    .filter((s) => s.workspace_id === workspaceId)
    .sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
}

export async function popLatestSharedFile(): Promise<File | null> {
  const db = await getDb();
  const record = (await db.get("shared_files", "latest")) as
    | SharedFileRecord
    | undefined;
  if (!record) return null;
  await db.delete("shared_files", "latest");
  return new File([record.blob], record.name, { type: record.type });
}
