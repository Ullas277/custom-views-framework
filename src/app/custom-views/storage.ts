import { GridViewsCatalog, GridViewsStore } from './models';

/** Persisted payloads for personal stores and the shared catalog. */
export type ViewsPersistedData = GridViewsStore | GridViewsCatalog;

export interface ViewsStorageAdapter {
  load(key: string): unknown | null;
  save(key: string, data: unknown): void;
  remove(key: string): void;
}

export class LocalStorageViewsAdapter implements ViewsStorageAdapter {
  load(key: string): unknown | null {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      return JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
  }

  save(key: string, data: unknown): void {
    localStorage.setItem(key, JSON.stringify(data));
  }

  remove(key: string): void {
    localStorage.removeItem(key);
  }
}

export class MemoryViewsAdapter implements ViewsStorageAdapter {
  private readonly data = new Map<string, unknown>();

  load(key: string): unknown | null {
    if (!this.data.has(key)) return null;
    return structuredClone(this.data.get(key));
  }

  save(key: string, data: unknown): void {
    this.data.set(key, structuredClone(data));
  }

  remove(key: string): void {
    this.data.delete(key);
  }
}

export function viewsStorageKey(userId: string, gridId: string): string {
  return `custom-views:${userId}:${gridId}`;
}

export function viewsCatalogKey(gridId: string): string {
  return `custom-views:catalog:${gridId}`;
}
