export interface Checkpoint {
  schemaVersion: 1;
  sessionId: string;
  ownerTabId: string;
  filename: string;
  sourceFormat: 'mscz';
  engineBuildId: string;
  writerSchema: string;
  contentToken: string;
  updatedAt: number;
  bytes: Blob;
}
function record(value: unknown): value is Checkpoint {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return (
    item.schemaVersion === 1 &&
    ['sessionId', 'ownerTabId', 'filename', 'engineBuildId', 'writerSchema', 'contentToken'].every(
      (key) => typeof item[key] === 'string' && String(item[key]).length <= 512,
    ) &&
    item.sourceFormat === 'mscz' &&
    typeof item.updatedAt === 'number' &&
    Number.isFinite(item.updatedAt) &&
    item.bytes instanceof Blob &&
    item.bytes.size <= 20 * 1024 * 1024
  );
}
// ArrayBuffer storage also works on WebKit ports whose IndexedDB cannot persist Blobs.
// Accept older Blob checkpoints without changing the external recovery contract.
function checkpoints(values: unknown[]): Checkpoint[] {
  return values
    .map((value) => {
      if (
        value &&
        typeof value === 'object' &&
        'bytes' in value &&
        value.bytes instanceof ArrayBuffer
      )
        return { ...value, bytes: new Blob([value.bytes]) };
      return value;
    })
    .filter(record);
}
export class RecoveryRepository {
  private database: Promise<IDBDatabase> | null = null;
  private open(): Promise<IDBDatabase> {
    this.database ??= new Promise((resolve, reject) => {
      const request = indexedDB.open('musescore-web', 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('checkpoints'))
          db.createObjectStore('checkpoints', { keyPath: 'sessionId' });
        if (!db.objectStoreNames.contains('preferences')) db.createObjectStore('preferences');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error('Recovery storage unavailable'));
      request.onblocked = () =>
        reject(new Error('Close older editor tabs to update recovery storage'));
    });
    return this.database;
  }
  async list(): Promise<Checkpoint[]> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const request = db.transaction('checkpoints').objectStore('checkpoints').getAll();
      request.onsuccess = () =>
        resolve(checkpoints(request.result as unknown[]).sort((a, b) => b.updatedAt - a.updatedAt));
      request.onerror = () => reject(new Error('Recovery storage unavailable'));
    });
  }
  async enabled(): Promise<boolean> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const request = db.transaction('preferences').objectStore('preferences').get('local');
      request.onsuccess = () => resolve(request.result?.recoveryEnabled === true);
      request.onerror = () => reject(new Error('Recovery preference unavailable'));
    });
  }
  async setEnabled(enabled: boolean): Promise<void> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('preferences', 'readwrite');
      transaction
        .objectStore('preferences')
        .put({ schemaVersion: 1, recoveryEnabled: enabled }, 'local');
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(new Error('Recovery preference unavailable'));
    });
  }
  async save(checkpoint: Checkpoint): Promise<void> {
    if (!record(checkpoint)) throw new Error('Invalid recovery checkpoint');
    const stored = { ...checkpoint, bytes: await checkpoint.bytes.arrayBuffer() };
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('checkpoints', 'readwrite'),
        store = transaction.objectStore('checkpoints');
      let reason = 'Recovery storage quota exceeded';
      const request = store.getAll();
      request.onsuccess = () => {
        const all = checkpoints(request.result as unknown[]).filter(
          (item) => item.sessionId !== checkpoint.sessionId,
        );
        const existing = checkpoints(request.result as unknown[]).find(
          (item) => item.sessionId === checkpoint.sessionId,
        );
        if (existing && existing.ownerTabId !== checkpoint.ownerTabId) {
          reason = 'Another tab owns this recovery copy';
          transaction.abort();
          return;
        }
        const owned = all
          .filter((item) => item.ownerTabId === checkpoint.ownerTabId)
          .sort((a, b) => a.updatedAt - b.updatedAt);
        while (
          all.length >= 3 ||
          all.reduce((sum, item) => sum + item.bytes.size, checkpoint.bytes.size) >
            100 * 1024 * 1024
        ) {
          const oldest = owned.shift();
          if (!oldest) {
            transaction.abort();
            return;
          }
          store.delete(oldest.sessionId);
          all.splice(all.indexOf(oldest), 1);
        }
        store.put(stored);
      };
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(new Error(reason));
      transaction.onabort = () => reject(new Error(reason));
    });
  }
  async remove(sessionId: string): Promise<void> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('checkpoints', 'readwrite');
      transaction.objectStore('checkpoints').delete(sessionId);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(new Error('Could not delete recovery copy'));
    });
  }
}
