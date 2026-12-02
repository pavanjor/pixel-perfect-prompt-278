import type { DayInput, DayRecord, OvertimeSettings } from "./overtime";

// Device-side copy of the owner's records plus a queue of changes made without internet.
export type PendingOp = { kind: "save"; day: DayInput } | { kind: "delete"; id: string; date: string } | { kind: "clear"; month: string; first: string; next: string };
const key = (userId: string, part: string) => `horas-extras:${userId}:${part}`;
function read<T>(name: string, fallback: T): T {
  try { const raw = localStorage.getItem(name); return raw ? (JSON.parse(raw) as T) : fallback; } catch { return fallback; }
}
function write(name: string, value: unknown) { try { localStorage.setItem(name, JSON.stringify(value)); } catch { /* storage full */ } }

export const readQueue = (userId: string) => read<PendingOp[]>(key(userId, "queue"), []);
const writeQueue = (userId: string, queue: PendingOp[]) => write(key(userId, "queue"), queue);
const readDays = (userId: string) => read<Record<string, DayRecord>>(key(userId, "days"), {});
const writeDays = (userId: string, days: Record<string, DayRecord>) => write(key(userId, "days"), days);

export function applyOp(days: Record<string, DayRecord>, op: PendingOp) {
  if (op.kind === "save") days[op.day.date] = { ...op.day, id: days[op.day.date]?.id ?? `offline-${op.day.date}` };
  else if (op.kind === "delete") delete days[op.date];
  else for (const date of Object.keys(days)) if (date >= op.first && date < op.next) delete days[date];
}

/** Stores fresh server rows for a period, keeping changes still waiting to be sent. */
export function storePeriod(userId: string, first: string, next: string, rows: DayRecord[]) {
  const days = readDays(userId);
  for (const date of Object.keys(days)) if (date >= first && date < next) delete days[date];
  for (const row of rows) days[row.date] = row;
  for (const op of readQueue(userId)) applyOp(days, op);
  writeDays(userId, days);
}
export function periodDays(userId: string, first: string, next: string) {
  return Object.values(readDays(userId)).filter((day) => day.date >= first && day.date < next).sort((a, b) => b.date.localeCompare(a.date));
}
export function hasCachedDays(userId: string) { return localStorage.getItem(key(userId, "days")) !== null; }

/** Records a change on the device; a delete of a never-sent day just drops its queued save. */
export function queueOp(userId: string, op: PendingOp) {
  let queue = readQueue(userId);
  if (op.kind === "delete" && op.id.startsWith("offline-")) queue = queue.filter((item) => !(item.kind === "save" && item.day.date === op.date));
  else if (op.kind === "save") queue = [...queue.filter((item) => !(item.kind === "save" && item.day.date === op.day.date)), op];
  else queue = [...queue, op];
  writeQueue(userId, queue);
  const days = readDays(userId);
  applyOp(days, op);
  writeDays(userId, days);
}

/** Sends queued changes in order; stops at the first failure so nothing is lost or reordered. */
export async function flushQueue(userId: string, send: (op: PendingOp) => Promise<unknown>) {
  let sent = 0;
  for (;;) {
    const [op] = readQueue(userId);
    if (!op) return sent;
    await send(op);
    writeQueue(userId, readQueue(userId).slice(1));
    sent += 1;
  }
}

export const readSettings = (userId: string) => read<OvertimeSettings | null>(key(userId, "settings"), null);
export const storeSettings = (userId: string, settings: OvertimeSettings) => write(key(userId, "settings"), settings);
