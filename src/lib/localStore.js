const DB_NAME = "heartwise-local";
const STORE = "uploads";
function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
export async function saveLocal(file, extra = {}) {
  const db = await openDb();
  const record = { id: crypto.randomUUID(), name: file.name, size: file.size, type: file.type || "application/octet-stream",
    created_at: new Date().toISOString(), blob: file, ...extra };
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite"); tx.objectStore(STORE).put(record);
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
  });
  db.close(); return record;
}
export async function listLocal() {
  const db = await openDb();
  const rows = await new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result.sort((a,b) => new Date(b.created_at)-new Date(a.created_at)));
    req.onerror = () => reject(req.error);
  });
  db.close(); return rows;
}
export async function deleteLocal(id) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite"); tx.objectStore(STORE).delete(id);
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
  }); db.close();
}
