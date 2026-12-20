/**
 * Persistência local em IndexedDB apenas para edições do jogador por chunk.
 * Terreno procedural puro NUNCA é salvo (reconstruído deterministicamente pela seed).
 */

import type { EdicaoTileSalva } from '../tipos';

const DB_NAME = 'arquipelago_edicoes_v1';
const STORE_NAME = 'chunks_editados';
const DB_VERSION = 1;

function chaveChunk(seed: string, cx: number, cz: number): string {
  return `${seed}:${cx},${cz}`;
}

function abrirBanco(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function salvarEdicoesChunk(
  seed: string,
  cx: number,
  cz: number,
  edicoes: EdicaoTileSalva[],
): Promise<void> {
  if (edicoes.length === 0) return;
  const db = await abrirBanco();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(edicoes, chaveChunk(seed, cx, cz));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function carregarEdicoesChunk(
  seed: string,
  cx: number,
  cz: number,
): Promise<EdicaoTileSalva[]> {
  const db = await abrirBanco();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(chaveChunk(seed, cx, cz));
      req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as EdicaoTileSalva[]) : []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function limparEdicoesSeed(seed: string): Promise<void> {
  const db = await abrirBanco();
  if (!db) return;
  const prefixo = `${seed}:`;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.openKeyCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        if (typeof cursor.key === 'string' && cursor.key.startsWith(prefixo)) {
          store.delete(cursor.key);
        }
        cursor.continue();
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
