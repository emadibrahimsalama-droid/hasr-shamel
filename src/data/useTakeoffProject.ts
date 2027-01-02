// The bridge between the screen and the database.
//
// The app keeps its own document shape. This hook loads that document from
// Supabase on sign-in, keeps a copy on the device for an instant start and for
// offline use, and writes changes back on a short debounce. It never reports
// "saved" unless the database accepted the write.
//
// It also owns which project is open: a user can keep several takeoffs side by
// side, and every switch flushes what is pending before it moves.
//
// One rule holds the whole file together: the screen never claims a copy is on
// the account unless the account actually has it. A device copy that the server
// does not have is uploaded when the server has nothing at all; when the server
// has its own, different copy, nothing is written and the user is told.

import { useCallback, useEffect, useRef, useState } from 'react';
import { isConfigured } from './supabase';
import {
  createProject,
  deleteProject,
  loadProjectDoc,
  listProjects,
  renameProject,
  saveProjectDoc,
  type ProjectSummary,
} from './projects';
import { fromWire, toWire, type AppDoc } from './doc';
import { countLines, decideOpen, docBody, docFingerprint, hasDoc } from './saveDecision';
import { useAuth } from '../auth/AuthProvider';

export type SyncStatus =
  | 'local' // no account at all: nothing is kept anywhere but this device
  | 'loading'
  | 'ready'
  | 'unsaved' // the account does not have this copy yet
  | 'saving'
  | 'saved' // the account accepted this exact copy
  | 'conflict' // the device and the account both have a copy, and they differ
  | 'error';

export interface ConflictSide {
  lines: number;
  total: number;
  at: string | null;
}

/** the two copies that disagree, side by side, so the choice can be made */
export interface ConflictInfo {
  device: ConflictSide;
  account: ConflictSide;
  /** is the device copy set aside in the browser, so nothing is lost by choosing the account? */
  backup: boolean;
}

export interface ProjectState {
  data: AppDoc;
  setData: (next: AppDoc | ((prev: AppDoc) => AppDoc)) => void;
  status: SyncStatus;
  error: string | null;
  project: ProjectSummary | null;
  projects: ProjectSummary[];
  savedAt: string | null;
  // when the device's own copy was set aside because the account had a
  // different one
  backupAt: string | null;
  // what the two copies hold, while they disagree
  conflictInfo: ConflictInfo | null;
  // settle it: write the device's copy to the account, or open the account's
  resolveConflict: (choice: 'device' | 'account') => Promise<void>;
  reload: () => Promise<void>;
  saveNow: () => Promise<void>;
  switchProject: (id: string) => Promise<void>;
  createNewProject: (name: string) => Promise<void>;
  renameCurrent: (name: string) => Promise<void>;
  deleteCurrent: () => Promise<void>;
}

const PROJECT_KEY = 'hasr-shamel.project';
const LOCAL_KEY = 'unified-takeoff.v1';
const SYNC_KEY = 'hasr-shamel.synced';
const NEW_PROJECT_NAME = 'مشروع جديد';

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export function useTakeoffProject(initial: AppDoc, totalOf?: (doc: AppDoc) => number): ProjectState {
  const { user } = useAuth();
  const [data, setDataState] = useState<AppDoc>(() => readLocal('scratch', initial));
  const [status, setStatus] = useState<SyncStatus>(isConfigured ? 'loading' : 'local');
  const [error, setError] = useState<string | null>(null);
  const [project, setProject] = useState<ProjectSummary | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [backup, setBackup] = useState<string | null>(null);
  const [conflictInfo, setConflictInfo] = useState<ConflictInfo | null>(null);

  const hydrated = useRef(false);
  const lastSent = useRef<string>('');
  const timer = useRef<number | null>(null);
  const pending = useRef<(() => Promise<void>) | null>(null);
  const projectRef = useRef<ProjectSummary | null>(null);
  const dataRef = useRef<AppDoc>(data);
  const conflictRef = useRef(false);
  // the two documents as they were when the conflict was found; the choice is
  // made against these, not against whatever the screen has shown since
  const deviceRef = useRef<AppDoc | null>(null);
  const remoteRef = useRef<AppDoc | null>(null);
  const total = useCallback((doc: AppDoc) => (totalOf ? totalOf(doc) : 0), [totalOf]);

  const setData = useCallback((next: AppDoc | ((prev: AppDoc) => AppDoc)) => {
    setDataState((prev) => {
      const value = typeof next === 'function' ? (next as (p: AppDoc) => AppDoc)(prev) : next;
      dataRef.current = value;
      writeLocal(value, projectRef.current?.id);
      return value;
    });
  }, []);

  /**
   * Write one document to the account. Two short retries, then the error is
   * kept and the screen says the changes are not saved.
   */
  const pushDoc = useCallback(
    async (doc: AppDoc, target: ProjectSummary): Promise<boolean> => {
      const wire = toWire(doc, target as any);
      const serialised = docBody(doc, target);
      const amount = Math.round(total(doc) * 100) / 100;
      setStatus('saving');
      for (let attempt = 1; attempt <= 3; attempt += 1) {
        try {
          await saveProjectDoc(target.id, wire, amount);
          lastSent.current = serialised;
          writeSynced(target.id, serialised);
          setSavedAt(new Date().toISOString());
          setError(null);
          setStatus('saved');
          return true;
        } catch (problem: any) {
          if (attempt === 3) {
            setError(String(problem?.message || problem));
            setStatus('error');
            return false;
          }
          await delay(attempt === 1 ? 1200 : 3500);
        }
      }
      return false;
    },
    [total],
  );

  /** write whatever is pending right now, so a switch cannot lose it */
  const flush = useCallback(async () => {
    if (timer.current) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    const run = pending.current;
    pending.current = null;
    if (run) await run();
  }, []);

  const openProject = useCallback(
    async (summary: ProjectSummary, local: AppDoc) => {
      window.localStorage.setItem(PROJECT_KEY, summary.id);
      projectRef.current = summary;
      setProject(summary);
      setStatus('loading');
      setError(null);
      const wire = await loadProjectDoc(summary.id);
      const remote = fromWire(wire);
      const stored = readLocalRaw(summary.id);
      const device = stored ?? local;

      hydrated.current = false;
      conflictRef.current = false;

      // the account still holds what this device last wrote, and the device copy
      // has not been touched since: that is a settled state, not a conflict
      const lastWritten = syncedFingerprint(summary.id);
      const settled = Boolean(
        lastWritten && remote && docFingerprint(remote, summary) === lastWritten && device &&
          docFingerprint(device, summary) === lastWritten,
      );
      const decision = settled
        ? { next: remote!, status: 'saved' as const, upload: false, conflict: false }
        : decideOpen(remote, device, summary);
      const next = decision.next;
      const after: SyncStatus = decision.status;
      if (decision.conflict) {
        const keptAt = keepDeviceCopy(summary.id, device);
        conflictRef.current = true;
        deviceRef.current = device;
        remoteRef.current = remote;
        setConflictInfo({
          device: { lines: countLines(device), total: Math.round(total(device) * 100) / 100, at: keptAt },
          account: {
            lines: countLines(remote),
            total: Math.round(total(remote!) * 100) / 100,
            at: summary.updated_at ?? null,
          },
          backup: deviceBackup(summary.id) !== null,
        });
      } else {
        deviceRef.current = null;
        remoteRef.current = null;
        setConflictInfo(null);
      }

      setDataState(next);
      dataRef.current = next;
      // in a conflict the device keeps its own copy untouched until the user
      // decides; everywhere else the copy on the device follows the screen
      if (!conflictRef.current) writeLocal(next, summary.id);
      setBackup(conflictRef.current ? backupAt(summary.id) : null);
      lastSent.current = hasDoc(remote) && !decision.upload ? docBody(remote!, summary) : '';
      setSavedAt(summary.updated_at ?? null);
      hydrated.current = true;
      setStatus(after);

      // the account has no document and the device does: put it on the account
      // now, and only say "saved" if that write succeeded. The copy is marked as
      // sent first so the write-behind effect does not race a second write.
      if (decision.upload) {
        lastSent.current = docBody(next, summary);
        await pushDoc(next, summary);
      }
    },
    [pushDoc, total],
  );

  /**
   * Settle a conflict the way the person asked, and only then leave the
   * conflict state. The device's copy goes onto the account; the account's copy
   * replaces the device's. The copy set aside in the browser is kept either
   * way, and removed only when the account's copy is chosen on purpose.
   */
  const resolveConflict = useCallback(
    async (choice: 'device' | 'account') => {
      const current = projectRef.current;
      if (!current || !conflictRef.current) return;
      const deviceDoc = deviceRef.current;
      const remoteDoc = remoteRef.current;
      setError(null);

      if (choice === 'device') {
        if (!deviceDoc) return;
        conflictRef.current = false;
        hydrated.current = false;
        setDataState(deviceDoc);
        dataRef.current = deviceDoc;
        writeLocal(deviceDoc, current.id);
        lastSent.current = '';
        hydrated.current = true;
        setStatus('saving');
        const written = await pushDoc(deviceDoc, current);
        if (written) {
          // the database may hand the same work back in another shape; keep the
          // device on exactly what the account holds so this cannot come back
          try {
            const stored = fromWire(await loadProjectDoc(current.id));
            if (stored) {
              writeLocal(stored, current.id);
              setDataState(stored);
              dataRef.current = stored;
              lastSent.current = docBody(stored, current);
              writeSynced(current.id, docFingerprint(stored, current));
            }
          } catch {
            /* the save already landed; the copy on the device stays as it was */
          }
          setConflictInfo(null);
          setBackup(backupAt(current.id));
          deviceRef.current = null;
          remoteRef.current = null;
        } else {
          // the write failed: stay in the conflict rather than claim it is settled
          conflictRef.current = true;
          setStatus('conflict');
        }
        return;
      }

      if (!remoteDoc) return;
      conflictRef.current = false;
      hydrated.current = false;
      setDataState(remoteDoc);
      dataRef.current = remoteDoc;
      writeLocal(remoteDoc, current.id);
      lastSent.current = docBody(remoteDoc, current);
      writeSynced(current.id, docFingerprint(remoteDoc, current));
      clearDeviceBackup(current.id);
      setBackup(null);
      setConflictInfo(null);
      deviceRef.current = null;
      remoteRef.current = null;
      hydrated.current = true;
      setSavedAt(current.updated_at ?? new Date().toISOString());
      setStatus('saved');
    },
    [pushDoc],
  );

  const refreshProjects = useCallback(async () => {
    const list = await listProjects();
    setProjects(list);
    return list;
  }, []);

  const hydrate = useCallback(
    async (_userId: string) => {
      if (!isConfigured) {
        setStatus('local');
        return;
      }
      setStatus('loading');
      setError(null);
      try {
        let list = await refreshProjects();
        const stored = window.localStorage.getItem(PROJECT_KEY);
        let chosen = list.find((item) => item.id === stored) || list[0];
        if (!chosen) {
          const id = await createProject('مشروعي');
          list = await refreshProjects();
          chosen = list.find((item) => item.id === id)!;
        }
        await openProject(chosen, readLocal(chosen.id, initial));
      } catch (err: any) {
        setError(String(err?.message || err));
        setStatus('error');
        hydrated.current = true;
      }
    },
    [initial, openProject, refreshProjects],
  );

  useEffect(() => {
    if (!user) {
      hydrated.current = false;
      setStatus('local');
      setProjects([]);
      setProject(null);
      projectRef.current = null;
      return;
    }
    void hydrate(user.id);
  }, [user, hydrate]);

  // write-behind, pinned to the project that was open when the change happened
  useEffect(() => {
    if (!user || !hydrated.current || !projectRef.current || conflictRef.current) return;
    const target = projectRef.current;
    const serialised = docBody(data, target);
    if (serialised === lastSent.current) return;

    if (timer.current) window.clearTimeout(timer.current);
    setStatus('saving');

    const run = async () => {
      await pushDoc(dataRef.current, target);
    };

    pending.current = run;
    timer.current = window.setTimeout(() => {
      timer.current = null;
      pending.current = null;
      void run();
    }, 700);

    return () => {
      if (timer.current) {
        window.clearTimeout(timer.current);
        timer.current = null;
      }
    };
  }, [data, user, pushDoc]);

  // a page can close at any moment: do not wait out the debounce
  useEffect(() => {
    const onHide = () => {
      if (pending.current) void flush();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') onHide();
    };
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [flush]);

  const reload = useCallback(async () => {
    if (user) await hydrate(user.id);
  }, [user, hydrate]);

  /** the manual save: write now, whether or not something looks changed */
  const saveNow = useCallback(async () => {
    if (!user || !projectRef.current || conflictRef.current) return;
    await flush();
    await pushDoc(dataRef.current, projectRef.current);
  }, [flush, pushDoc, user]);

  const switchProject = useCallback(
    async (id: string) => {
      if (projectRef.current?.id === id) return;
      setError(null);
      try {
        await flush();
        const list = projects.length ? projects : await refreshProjects();
        const chosen = list.find((item) => item.id === id);
        if (!chosen) throw new Error('project not found');
        await openProject(chosen, readLocal(chosen.id, initial));
      } catch (err: any) {
        setError(String(err?.message || err));
        setStatus('error');
      }
    },
    [flush, initial, openProject, projects, refreshProjects],
  );

  const createNewProject = useCallback(
    async (name: string) => {
      setError(null);
      try {
        await flush();
        const id = await createProject(name.trim() || NEW_PROJECT_NAME);
        const list = await refreshProjects();
        const chosen = list.find((item) => item.id === id);
        if (chosen) await openProject(chosen, {});
      } catch (err: any) {
        setError(String(err?.message || err));
        setStatus('error');
      }
    },
    [flush, openProject, refreshProjects],
  );

  const renameCurrent = useCallback(
    async (name: string) => {
      const current = projectRef.current;
      const clean = name.trim();
      if (!current || !clean || clean === current.name) return;
      setError(null);
      try {
        await renameProject(current.id, clean);
        const renamed = { ...current, name: clean };
        projectRef.current = renamed;
        setProject(renamed);
        await refreshProjects();
      } catch (err: any) {
        setError(String(err?.message || err));
      }
    },
    [refreshProjects],
  );

  const deleteCurrent = useCallback(async () => {
    const current = projectRef.current;
    if (!current) return;
    setError(null);
    try {
      await flush();
      await deleteProject(current.id);
      hydrated.current = false;
      projectRef.current = null;
      setProject(null);
      const list = await refreshProjects();
      const next = list[0];
      if (next) {
        await openProject(next, {});
      } else {
        const id = await createProject('مشروعي');
        const fresh = await refreshProjects();
        const chosen = fresh.find((item) => item.id === id);
        if (chosen) await openProject(chosen, {});
      }
    } catch (err: any) {
      setError(String(err?.message || err));
      setStatus('error');
    }
  }, [flush, openProject, refreshProjects]);

  return {
    data,
    setData,
    status,
    error,
    project,
    projects,
    savedAt,
    backupAt: backup,
    conflictInfo,
    resolveConflict,
    reload,
    saveNow,
    switchProject,
    createNewProject,
    renameCurrent,
    deleteCurrent,
  };
}

/** keep the device's copy, with the moment it was kept, before anything replaces it */
function keepDeviceCopy(projectId: string, doc: AppDoc): string {
  const at = new Date().toISOString();
  try {
    window.localStorage.setItem(LOCAL_KEY + '.' + projectId + '.device', JSON.stringify({ at, doc }));
  } catch {
    /* private mode: nothing to keep it in */
  }
  return at;
}

export function deviceBackup(projectId: string): { at: string; doc: AppDoc } | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY + '.' + projectId + '.device');
    if (!raw) return null;
    const value = JSON.parse(raw);
    if (value && value.doc) return { at: String(value.at || ''), doc: value.doc as AppDoc };
    return { at: '', doc: value as AppDoc };
  } catch {
    return null;
  }
}

/** what the account was holding the last time this device wrote it */
function writeSynced(projectId: string, fingerprint: string) {
  try {
    window.localStorage.setItem(SYNC_KEY + '.' + projectId, fingerprint);
  } catch {
    /* private mode: nothing to remember */
  }
}

function syncedFingerprint(projectId: string): string | null {
  try {
    return window.localStorage.getItem(SYNC_KEY + '.' + projectId);
  } catch {
    return null;
  }
}

/** drop the copy set aside in the browser; only a deliberate choice does this */
function clearDeviceBackup(projectId: string) {
  try {
    window.localStorage.removeItem(LOCAL_KEY + '.' + projectId + '.device');
  } catch {
    /* private mode: nothing to remove */
  }
}

function backupAt(projectId: string): string | null {
  const backup = deviceBackup(projectId);
  return backup ? backup.at || '' : null;
}

function readLocalRaw(projectId: string): AppDoc | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY + '.' + projectId);
    if (!raw) return null;
    const value = JSON.parse(raw);
    return value && typeof value === 'object' ? (value as AppDoc) : null;
  } catch {
    return null;
  }
}

function readLocal(projectId: string, fallback: AppDoc): AppDoc {
  return readLocalRaw(projectId) ?? fallback;
}

function writeLocal(value: AppDoc, projectId?: string) {
  try {
    window.localStorage.setItem(LOCAL_KEY + '.' + (projectId || 'scratch'), JSON.stringify(value));
  } catch {
    /* private mode, nothing to do */
  }
}
