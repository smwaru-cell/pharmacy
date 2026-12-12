import { initializeApp, getApps, FirebaseApp } from 'firebase/app';
import {
  doc,
  Firestore,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import {
  ADMIN_PASS_KEY,
  ADMIN_PASS_TS_KEY,
  DEFAULT_FIREBASE_CONFIG,
  FIREBASE_CONFIG_KEY,
  INITIAL_DATA,
  PORTABLE_SAVED_AT_KEY,
  PORTABLE_SOURCE_TS_KEY,
  STORAGE_KEY,
} from '../data/initialData';
import { SystemDatabase } from '../types';
import { normalizeDbData } from './calculations';
import {
  isPortableMode,
  readEmbeddedPortableDb,
  safeStorageGet,
  safeStorageSet,
} from './portableHtml';

export type CloudStatus = 'checking' | 'connected' | 'offline' | 'local';

let cachedApp: FirebaseApp | null = null;
let cachedFirestore: Firestore | null = null;

interface FirebaseClientConfig {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  firestoreDatabaseId?: string;
}

function hydrateFromEmbeddedPortable(embedded: NonNullable<ReturnType<typeof readEmbeddedPortableDb>>): SystemDatabase {
  const rawDb = JSON.parse(JSON.stringify(embedded.db)) as SystemDatabase;
  const pass = rawDb.adminPassword ? String(rawDb.adminPassword) : '123';
  const passTs = Number(rawDb.adminPassUpdatedAt || embedded.exportedAt || Date.now());
  rawDb.adminPassword = pass;
  rawDb.adminPassUpdatedAt = passTs;
  safeStorageSet(ADMIN_PASS_KEY, pass);
  safeStorageSet(ADMIN_PASS_TS_KEY, String(passTs));

  const normalized = normalizeDbData(rawDb);
  safeStorageSet(STORAGE_KEY, JSON.stringify(normalized));
  safeStorageSet(PORTABLE_SOURCE_TS_KEY, String(embedded.exportedAt));
  safeStorageSet(PORTABLE_SAVED_AT_KEY, String(embedded.exportedAt));
  return normalized;
}

export function reloadEmbeddedPortableSnapshot(): SystemDatabase | null {
  const embedded = readEmbeddedPortableDb();
  if (!embedded) return null;
  return hydrateFromEmbeddedPortable(embedded);
}

export function loadInitialLocalDb(): SystemDatabase {
  const embedded = readEmbeddedPortableDb();
  const s = safeStorageGet(STORAGE_KEY);
  const localSavedAt = Number(safeStorageGet(PORTABLE_SAVED_AT_KEY) || 0);

  if (embedded) {
    if (!s || embedded.exportedAt > localSavedAt) {
      return hydrateFromEmbeddedPortable(embedded);
    }
  }

  if (s) {
    try {
      const parsed = JSON.parse(s);
      if (parsed.members && parsed.establishments) {
        return normalizeDbData(parsed);
      }
    } catch {
      // Fallback to embedded or initial data
    }
  }

  if (embedded) {
    return hydrateFromEmbeddedPortable(embedded);
  }

  const initCopy = normalizeDbData(JSON.parse(JSON.stringify(INITIAL_DATA)));
  safeStorageSet(STORAGE_KEY, JSON.stringify(initCopy));
  return initCopy;
}

async function isFirestoreReachable(
  projectId: string,
  apiKey: string,
  databaseId: string,
  externalSignal: AbortSignal
): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }

  const timeoutController = new AbortController();
  const timeoutId = window.setTimeout(() => timeoutController.abort(), 4500);
  const onExternalAbort = () => timeoutController.abort();
  externalSignal.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/pharma_disp_system/main_data`;
    const res = await fetch(url, {
      method: 'GET',
      headers: { 'X-Goog-Api-Key': apiKey },
      signal: timeoutController.signal,
    });
    return res.status >= 200 && res.status < 500;
  } catch {
    return false;
  } finally {
    window.clearTimeout(timeoutId);
    externalSignal.removeEventListener('abort', onExternalAbort);
  }
}

export function subscribeFirebaseSync(
  onData: (db: SystemDatabase) => void,
  onStatus: (status: CloudStatus) => void,
  initialDb: SystemDatabase
): () => void {
  // Self-contained Portable HTML files operate offline-first with their embedded snapshot
  if (isPortableMode()) {
    onStatus('local');
    return () => {};
  }

  const storedConfig = safeStorageGet(FIREBASE_CONFIG_KEY);
  let config: FirebaseClientConfig;
  try {
    config = storedConfig ? JSON.parse(storedConfig) : DEFAULT_FIREBASE_CONFIG;
  } catch {
    onStatus('local');
    return () => {};
  }

  if (!config || !config.apiKey || !config.projectId) {
    onStatus('local');
    return () => {};
  }

  try {
    const apps = getApps();
    cachedApp = apps.length > 0 ? apps[0] : initializeApp(config);
    const databaseId = config.firestoreDatabaseId || '(default)';

    if (!cachedFirestore) {
      try {
        const settings = {
          experimentalForceLongPolling: true,
          experimentalLongPollingOptions: { timeoutSeconds: 10 },
        };
        cachedFirestore =
          databaseId === '(default)'
            ? initializeFirestore(cachedApp, settings)
            : initializeFirestore(cachedApp, settings, databaseId);
      } catch {
        cachedFirestore =
          databaseId === '(default)'
            ? getFirestore(cachedApp)
            : getFirestore(cachedApp, databaseId);
      }
    }

    const firestore = cachedFirestore;
    const docRef = doc(firestore, 'pharma_disp_system', 'main_data');

    let disposed = false;
    let unsubscribeSnapshot: (() => void) | null = null;
    let connectTimer: number | null = null;
    let abortController: AbortController | null = null;

    const cleanupConnection = () => {
      if (connectTimer !== null) {
        window.clearTimeout(connectTimer);
        connectTimer = null;
      }
      if (abortController) {
        abortController.abort();
        abortController = null;
      }
      if (unsubscribeSnapshot) {
        unsubscribeSnapshot();
        unsubscribeSnapshot = null;
      }
    };

    const connect = async () => {
      cleanupConnection();
      if (disposed) return;

      onStatus('checking');
      abortController = new AbortController();

      const reachable = await isFirestoreReachable(
        config.projectId!,
        config.apiKey!,
        databaseId,
        abortController.signal
      );

      if (disposed) return;

      if (!reachable) {
        onStatus('offline');
        return;
      }

      let settled = false;

      // Cancel watch stream before Firestore SDK's 10s OnlineStateTracker error timer fires
      connectTimer = window.setTimeout(async () => {
        if (disposed || settled) return;
        if (unsubscribeSnapshot) {
          unsubscribeSnapshot();
          unsubscribeSnapshot = null;
        }
        try {
          const snap = await getDocFromServer(docRef);
          if (disposed) return;
          settled = true;
          if (snap.exists()) {
            const normalized = normalizeDbData(snap.data() as Partial<SystemDatabase>);
            localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
            onData(normalized);
            onStatus('connected');
          } else {
            await setDoc(docRef, JSON.parse(JSON.stringify(initialDb)));
            if (!disposed) onStatus('connected');
          }
        } catch {
          if (!disposed) onStatus('offline');
        }
      }, 8000);

      unsubscribeSnapshot = onSnapshot(
        docRef,
        (snap) => {
          settled = true;
          if (connectTimer !== null) {
            window.clearTimeout(connectTimer);
            connectTimer = null;
          }
          if (disposed) return;

          if (snap.exists()) {
            const normalized = normalizeDbData(snap.data() as Partial<SystemDatabase>);
            localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
            onData(normalized);
            onStatus('connected');
          } else {
            setDoc(docRef, JSON.parse(JSON.stringify(initialDb)))
              .then(() => {
                if (!disposed) onStatus('connected');
              })
              .catch(() => {
                if (!disposed) onStatus('offline');
              });
          }
        },
        () => {
          settled = true;
          if (connectTimer !== null) {
            window.clearTimeout(connectTimer);
            connectTimer = null;
          }
          if (!disposed) onStatus('offline');
        }
      );
    };

    const handleOnline = () => {
      if (!disposed) void connect();
    };
    const handleOffline = () => {
      if (!disposed) {
        cleanupConnection();
        onStatus('offline');
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    void connect();

    return () => {
      disposed = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      cleanupConnection();
    };
  } catch {
    onStatus('local');
    return () => {};
  }
}

export async function persistDatabase(
  db: SystemDatabase,
  isCloudActive: boolean
): Promise<{ cloudError?: unknown }> {
  const cleanData = JSON.parse(JSON.stringify(db));
  safeStorageSet(STORAGE_KEY, JSON.stringify(cleanData));
  safeStorageSet(PORTABLE_SAVED_AT_KEY, String(Date.now()));
  if (isCloudActive && cachedFirestore) {
    try {
      const docRef = doc(cachedFirestore, 'pharma_disp_system', 'main_data');
      await setDoc(docRef, cleanData);
      return {};
    } catch (err) {
      return { cloudError: err };
    }
  }
  return {};
}
