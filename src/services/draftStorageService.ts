import { PositionAuditState, VisualElementAuditState } from '../types';

const DB_NAME = 'visualapp_audits_db';
const DB_VERSION = 1;
const STORE_DRAFTS = 'audit_drafts';
const STORE_POSM = 'posm_drafts';
const META_PREFIX = 'brand_audit_draft_meta_';

export interface DraftMeta {
  count: number;
  updatedAt: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not supported'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
        db.createObjectStore(STORE_DRAFTS);
      }
      if (!db.objectStoreNames.contains(STORE_POSM)) {
        db.createObjectStore(STORE_POSM);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export class DraftStorageService {
  static getDraftMeta(tiendaId: string): DraftMeta | null {
    try {
      const raw = localStorage.getItem(`${META_PREFIX}${tiendaId}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.count === 'number' && parsed.count > 0) {
        return parsed as DraftMeta;
      }
      return null;
    } catch {
      return null;
    }
  }

  static setDraftMeta(tiendaId: string, count: number) {
    try {
      if (count <= 0) {
        localStorage.removeItem(`${META_PREFIX}${tiendaId}`);
      } else {
        const meta: DraftMeta = {
          count,
          updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        };
        localStorage.setItem(`${META_PREFIX}${tiendaId}`, JSON.stringify(meta));
      }
    } catch {
      // Ignore storage quota errors on metadata
    }
  }

  static async saveAuditDraft(tiendaId: string, positions: PositionAuditState[]): Promise<void> {
    this.setDraftMeta(tiendaId, positions.length);
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_DRAFTS, 'readwrite');
        const store = tx.objectStore(STORE_DRAFTS);
        store.put(positions, tiendaId);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      });
    } catch (err) {
      console.warn('Error guardando borrador en IndexedDB:', err);
    }
  }

  static async getAuditDraft(tiendaId: string): Promise<PositionAuditState[] | null> {
    try {
      const db = await openDb();
      const result = await new Promise<PositionAuditState[] | null>((resolve, reject) => {
        const tx = db.transaction(STORE_DRAFTS, 'readonly');
        const store = tx.objectStore(STORE_DRAFTS);
        const req = store.get(tiendaId);
        req.onsuccess = () => {
          db.close();
          resolve(Array.isArray(req.result) ? req.result : null);
        };
        req.onerror = () => {
          db.close();
          reject(req.error);
        };
      });
      return result;
    } catch (err) {
      console.warn('Error leyendo borrador de IndexedDB:', err);
      return null;
    }
  }

  static async clearAuditDraft(tiendaId: string): Promise<void> {
    try {
      localStorage.removeItem(`${META_PREFIX}${tiendaId}`);
    } catch {}
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_DRAFTS, 'readwrite');
        tx.objectStore(STORE_DRAFTS).delete(tiendaId);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      });
    } catch {}
  }

  static async savePosmDraft(tiendaId: string, posmStates: Record<string, VisualElementAuditState>): Promise<void> {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_POSM, 'readwrite');
        tx.objectStore(STORE_POSM).put(posmStates, tiendaId);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      });
    } catch {}
  }

  static async getPosmDraft(tiendaId: string): Promise<Record<string, VisualElementAuditState> | null> {
    try {
      const db = await openDb();
      return await new Promise<Record<string, VisualElementAuditState> | null>((resolve, reject) => {
        const tx = db.transaction(STORE_POSM, 'readonly');
        const req = tx.objectStore(STORE_POSM).get(tiendaId);
        req.onsuccess = () => {
          db.close();
          resolve(req.result || null);
        };
        req.onerror = () => {
          db.close();
          reject(req.error);
        };
      });
    } catch {
      return null;
    }
  }

  static async clearPosmDraft(tiendaId: string): Promise<void> {
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_POSM, 'readwrite');
        tx.objectStore(STORE_POSM).delete(tiendaId);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
      });
    } catch {}
  }
}
