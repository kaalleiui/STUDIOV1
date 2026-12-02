import {
  buildCeritaGymEp1Project,
  buildGymPresetProject,
  buildPenicillinBuiltinProject,
  getCharacterPreset,
} from './assetCatalog';
import {
  createEmptyOverrides,
  DEFAULT_APP_PREFERENCES,
  loadAppPreferences,
  loadDirectorOverrides,
  loadSettingsCheckpoint,
} from './directorStore';
import { ShortProject } from './studioTypes';

const DB_NAME = 'shorts_studio_db';
const DB_VERSION = 1;
const STORE_NAME = 'projects';
const LEGACY_MIGRATED_KEY = 'shorts_studio_migrated_v1';
const GYM_PRESET_SEEDED_KEY = 'shorts_studio_gym_preset_v1';
const CERITA_GYM_EP1_SEEDED_KEY = 'shorts_studio_cerita_gym_ep1_v1';
const FAST_CUTS_V2_MIGRATED_KEY = 'shorts_studio_fast_cuts_v2';
const EP1_GYM_REMAKE_V3_KEY = 'shorts_studio_ep1_gym_remake_v5';

function openStudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

function idbGetAll(db: IDBDatabase): Promise<ShortProject[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as ShortProject[]) ?? []);
    req.onerror = () => reject(req.error ?? new Error('Failed to read projects'));
  });
}

function idbGet(db: IDBDatabase, id: string): Promise<ShortProject | undefined> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(id);
    req.onsuccess = () => resolve(req.result as ShortProject | undefined);
    req.onerror = () => reject(req.error ?? new Error('Failed to read project'));
  });
}

function idbPut(db: IDBDatabase, project: ShortProject): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put(project);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to save project'));
  });
}

function idbDelete(db: IDBDatabase, id: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to delete project'));
  });
}

function sortProjects(items: ShortProject[]): ShortProject[] {
  return [...items].sort((a, b) => {
    if (a.id === 'penicillin-1928') return -1;
    if (b.id === 'penicillin-1928') return 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

export async function initAndListProjects(): Promise<ShortProject[]> {
  const db = await openStudioDb();
  try {
    const all = await idbGetAll(db);
    let hasPenicillin = all.some((p) => p.id === 'penicillin-1928');

    if (!hasPenicillin) {
      const seeded = buildPenicillinBuiltinProject();
      // Preserve any existing Director edits & preferences saved in localStorage
      try {
        if (!window.localStorage.getItem(LEGACY_MIGRATED_KEY)) {
          const cp = loadSettingsCheckpoint();
          if (cp) {
            seeded.directorOverrides = cp.overrides;
            seeded.appPreferences = cp.preferences;
            seeded.updatedAt = cp.savedAt;
          } else {
            seeded.directorOverrides = loadDirectorOverrides();
            seeded.appPreferences = loadAppPreferences();
          }
          window.localStorage.setItem(LEGACY_MIGRATED_KEY, '1');
        }
      } catch {
        // Ignore localStorage unavailability
      }
      await idbPut(db, seeded);
      all.push(seeded);
      hasPenicillin = true;
    }

    try {
      if (!window.localStorage.getItem(GYM_PRESET_SEEDED_KEY)) {
        const hasGym = all.some((p) => p.id === 'gym-workout-preset');
        if (!hasGym) {
          const gymPreset = buildGymPresetProject();
          await idbPut(db, gymPreset);
          all.push(gymPreset);
        }
        window.localStorage.setItem(GYM_PRESET_SEEDED_KEY, '1');
      }
    } catch {
      // Ignore localStorage unavailability
    }

    try {
      if (!window.localStorage.getItem(CERITA_GYM_EP1_SEEDED_KEY)) {
        const hasEp1 = all.some((p) => p.id === 'cerita-gym-ep-1');
        if (!hasEp1) {
          const ep1 = buildCeritaGymEp1Project();
          await idbPut(db, ep1);
          all.push(ep1);
        }
        window.localStorage.setItem(CERITA_GYM_EP1_SEEDED_KEY, '1');
      }
    } catch {
      // Ignore localStorage unavailability
    }

    let needFastCutsMigration = true;
    try {
      needFastCutsMigration = !window.localStorage.getItem(FAST_CUTS_V2_MIGRATED_KEY);
    } catch {
      needFastCutsMigration = true;
    }

    let needEp1RemakeMigration = true;
    try {
      needEp1RemakeMigration = !window.localStorage.getItem(EP1_GYM_REMAKE_V3_KEY);
    } catch {
      needEp1RemakeMigration = true;
    }

    // Upgrade legacy gym_coach presets, missing audio presets, v2 fast-cut timelines, and Episode 1 Gym v3 remake
    const coachPreset = getCharacterPreset('gym_coach');
    for (let i = 0; i < all.length; i += 1) {
      let p = all[i];
      let dirty = false;
      if (p.character?.id === 'gym_coach' && p.character.outfitStyle !== 'gym_tank') {
        p = { ...p, character: { ...coachPreset } };
        dirty = true;
      }
      if (needEp1RemakeMigration && p.id === 'cerita-gym-ep-1') {
        const freshEp1 = buildCeritaGymEp1Project();
        p = {
          ...p,
          title: freshEp1.title,
          topic: freshEp1.topic,
          palette: freshEp1.palette,
          signTitle: freshEp1.signTitle,
          signSubtitle: freshEp1.signSubtitle,
          propIds: freshEp1.propIds,
          character: freshEp1.character,
          rigVersion: freshEp1.rigVersion,
          bgmTrackId: freshEp1.bgmTrackId,
          bgmVolume: freshEp1.bgmVolume,
          sfxVolume: freshEp1.sfxVolume,
          scenes: freshEp1.scenes,
          wordTimings: freshEp1.wordTimings,
          directorOverrides: freshEp1.directorOverrides,
          thumbnailDataUrl: undefined,
          updatedAt: freshEp1.updatedAt,
        };
        dirty = true;
      }
      if (needFastCutsMigration) {
        if (p.id === 'penicillin-1928' && p.scenes.length < 20) {
          const freshPen = buildPenicillinBuiltinProject();
          p = {
            ...p,
            scenes: freshPen.scenes,
            wordTimings: freshPen.wordTimings,
            bgmTrackId: p.bgmTrackId ?? freshPen.bgmTrackId,
            bgmVolume: p.bgmVolume ?? freshPen.bgmVolume,
            sfxVolume: p.sfxVolume ?? freshPen.sfxVolume,
          };
          dirty = true;
        } else if (p.id === 'cerita-gym-ep-1' && p.scenes.length < 27) {
          const freshEp1 = buildCeritaGymEp1Project();
          p = {
            ...p,
            scenes: freshEp1.scenes,
            wordTimings: freshEp1.wordTimings,
            bgmTrackId: p.bgmTrackId ?? freshEp1.bgmTrackId,
            bgmVolume: p.bgmVolume ?? freshEp1.bgmVolume,
            sfxVolume: p.sfxVolume ?? freshEp1.sfxVolume,
          };
          dirty = true;
        } else if (p.id === 'gym-workout-preset' && p.scenes.length < 10) {
          const freshGym = buildGymPresetProject();
          p = {
            ...p,
            scenes: freshGym.scenes,
            wordTimings: freshGym.wordTimings,
            bgmTrackId: p.bgmTrackId ?? freshGym.bgmTrackId,
            bgmVolume: p.bgmVolume ?? freshGym.bgmVolume,
            sfxVolume: p.sfxVolume ?? freshGym.sfxVolume,
          };
          dirty = true;
        }
      }
      if (!p.bgmTrackId) {
        if (p.id === 'cerita-gym-ep-1') {
          const freshEp1 = buildCeritaGymEp1Project();
          p = {
            ...p,
            bgmTrackId: freshEp1.bgmTrackId,
            bgmVolume: freshEp1.bgmVolume,
            sfxVolume: freshEp1.sfxVolume,
          };
          dirty = true;
        } else if (p.id === 'gym-workout-preset') {
          p = { ...p, bgmTrackId: 'bgm_gym_hype', bgmVolume: 0.25, sfxVolume: 0.72 };
          dirty = true;
        } else if (p.id === 'penicillin-1928') {
          p = { ...p, bgmTrackId: 'bgm_warm_story', bgmVolume: 0.16, sfxVolume: 0.55 };
          dirty = true;
        }
      }
      if (dirty) {
        all[i] = p;
        await idbPut(db, p);
      }
    }

    if (needFastCutsMigration) {
      try {
        window.localStorage.setItem(FAST_CUTS_V2_MIGRATED_KEY, '1');
      } catch {
        // Ignore localStorage unavailability
      }
    }
    if (needEp1RemakeMigration) {
      try {
        window.localStorage.setItem(EP1_GYM_REMAKE_V3_KEY, '1');
      } catch {
        // Ignore localStorage unavailability
      }
    }

    return sortProjects(all);
  } finally {
    db.close();
  }
}

export async function getProject(id: string): Promise<ShortProject | undefined> {
  const db = await openStudioDb();
  try {
    let found = await idbGet(db, id);
    if (found && found.character?.id === 'gym_coach' && found.character.outfitStyle !== 'gym_tank') {
      found = { ...found, character: { ...getCharacterPreset('gym_coach') } };
    }
    if (found && !found.bgmTrackId && found.id === 'cerita-gym-ep-1') {
      const freshEp1 = buildCeritaGymEp1Project();
      found = {
        ...found,
        bgmTrackId: freshEp1.bgmTrackId,
        bgmVolume: freshEp1.bgmVolume,
        sfxVolume: freshEp1.sfxVolume,
        scenes: found.scenes.map((sc) => {
          const ref = freshEp1.scenes.find((r) => r.id === sc.id);
          return ref
            ? {
                ...sc,
                sfxId: sc.sfxId ?? ref.sfxId,
                impactSfxId: sc.impactSfxId ?? ref.impactSfxId,
                impactAt: sc.impactAt ?? ref.impactAt,
              }
            : sc;
        }),
      };
    }
    return found;
  } finally {
    db.close();
  }
}

export async function saveProject(project: ShortProject): Promise<ShortProject> {
  const updated: ShortProject = {
    ...project,
    updatedAt: new Date().toISOString(),
  };
  const db = await openStudioDb();
  try {
    await idbPut(db, updated);
    return updated;
  } finally {
    db.close();
  }
}

export async function duplicateProject(id: string): Promise<ShortProject | null> {
  const db = await openStudioDb();
  try {
    const orig = await idbGet(db, id);
    if (!orig) return null;
    const now = new Date().toISOString();
    const copy: ShortProject = {
      ...orig,
      id: `short-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: `${orig.title} (Copy)`,
      isBuiltIn: false,
      createdAt: now,
      updatedAt: now,
      directorOverrides: JSON.parse(JSON.stringify(orig.directorOverrides)),
      appPreferences: { ...orig.appPreferences },
      scenes: orig.scenes.map((s) => ({ ...s })),
      wordTimings: orig.wordTimings.map((w) => ({ ...w })),
    };
    await idbPut(db, copy);
    return copy;
  } finally {
    db.close();
  }
}

export async function deleteProject(id: string): Promise<void> {
  const db = await openStudioDb();
  try {
    await idbDelete(db, id);
  } finally {
    db.close();
  }
}

export async function resetPenicillinProject(): Promise<ShortProject> {
  const fresh = buildPenicillinBuiltinProject();
  fresh.directorOverrides = createEmptyOverrides();
  fresh.appPreferences = { ...DEFAULT_APP_PREFERENCES };
  fresh.updatedAt = new Date().toISOString();
  return saveProject(fresh);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result;
      if (typeof result === 'string') {
        const comma = result.indexOf(',');
        resolve(comma >= 0 ? result.slice(comma + 1) : result);
      } else {
        reject(new Error('Failed to encode audio blob'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('FileReader error'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export async function serializeProjectBundle(project: ShortProject): Promise<string> {
  let audioPayload: Record<string, unknown>;
  if (project.audioSource.kind === 'blob') {
    const b64 = await blobToBase64(project.audioSource.blob);
    audioPayload = {
      kind: 'base64',
      mimeType: project.audioSource.blob.type || 'audio/wav',
      data: b64,
    };
  } else {
    audioPayload = project.audioSource;
  }

  return JSON.stringify(
    {
      format: 'shorts-studio-project-v1',
      exportedAt: new Date().toISOString(),
      project: {
        ...project,
        audioSource: audioPayload,
      },
    },
    null,
    2,
  );
}

export function parseImportedProjectBundle(rawJson: string): ShortProject | null {
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;

    const rawProj =
      parsed.format === 'shorts-studio-project-v1' && parsed.project && typeof parsed.project === 'object'
        ? (parsed.project as Record<string, unknown>)
        : 'scenes' in parsed && 'title' in parsed
          ? parsed
          : null;

    if (!rawProj) return null;

    const rawAudio = rawProj.audioSource as Record<string, unknown> | undefined;
    let audioSource: ShortProject['audioSource'] = {
      kind: 'url',
      url: '/assets/aistudio/1201_e831fe21.MP3',
    };
    if (rawAudio && rawAudio.kind === 'base64' && typeof rawAudio.data === 'string') {
      audioSource = {
        kind: 'blob',
        blob: base64ToBlob(
          rawAudio.data,
          typeof rawAudio.mimeType === 'string' ? rawAudio.mimeType : 'audio/wav',
        ),
      };
    } else if (rawAudio && rawAudio.kind === 'url' && typeof rawAudio.url === 'string') {
      audioSource = { kind: 'url', url: rawAudio.url };
    }

    const now = new Date().toISOString();
    const base = buildPenicillinBuiltinProject();
    const incomingId = typeof rawProj.id === 'string' ? rawProj.id : '';
    const newId =
      !incomingId || incomingId === 'penicillin-1928'
        ? `imported-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
        : incomingId;

    return {
      ...base,
      ...(rawProj as Partial<ShortProject>),
      id: newId,
      folder: typeof rawProj.folder === 'string' && rawProj.folder.trim() ? rawProj.folder.trim() : undefined,
      isBuiltIn: false,
      createdAt: typeof rawProj.createdAt === 'string' ? rawProj.createdAt : now,
      updatedAt: now,
      audioSource,
      directorOverrides:
        (rawProj.directorOverrides as ShortProject['directorOverrides']) ?? createEmptyOverrides(),
      appPreferences:
        (rawProj.appPreferences as ShortProject['appPreferences']) ?? { ...DEFAULT_APP_PREFERENCES },
    };
  } catch {
    return null;
  }
}
