export type EditableObjectId = string;

export type PenicillinEditableObjectId =
  | 'scientist'
  | 'heroDish'
  | 'stackGroup'
  | 'scopeGroup'
  | 'penicillinGroup'
  | 'signLondon'
  | 'wallCalendar'
  | 'benchGroup';

export interface ObjectTransformOverride {
  posDelta: [number, number, number];
  rotYDelta: number;
  scaleMul: number;
}

export type PunchInFocusMode = 'head' | 'chest' | 'prop' | 'target';
export type PunchInEaseMode = 'cut' | 'impact' | 'smooth';

export interface CameraSceneOverride {
  posDelta: [number, number, number];
  targetDelta: [number, number, number];
  fovDelta: number;
  rollDelta: number;
  punchInScale: number;
  punchInFocus: PunchInFocusMode;
  punchInEase: PunchInEaseMode;
  punchInAtMs: number;
}

export interface LightingSceneOverride {
  keyAzimuthDeg: number;
  keyElevationDeg: number;
  keyIntensityMul: number;
  ambientIntensityMul: number;
  shaftOpacityMul: number;
}

export interface DirectorOverrides {
  objects: Record<number, Partial<Record<EditableObjectId, ObjectTransformOverride>>>;
  cameras: Record<number, CameraSceneOverride>;
  lights: Record<number, LightingSceneOverride>;
}

export type SubtitleDisplayMode = 'word' | 'phrase_2' | 'phrase_4' | 'sentence';
export type SubtitleCaseMode = 'original' | 'uppercase';

export interface SubtitlePreferences {
  bottomPct: number;
  fontScale: number;
  outlineWidth: number;
  textColor: string;
  emphasisColor: string;
  outlineColor: string;
  backdropOpacity: number;
  displayMode: SubtitleDisplayMode;
  caseMode: SubtitleCaseMode;
  popAnimation: boolean;
}

export const DEFAULT_SUBTITLE_PREFERENCES: SubtitlePreferences = {
  bottomPct: 18,
  fontScale: 1,
  outlineWidth: 7,
  textColor: '#ffffff',
  emphasisColor: '#ffffff',
  outlineColor: '#09090b',
  backdropOpacity: 0,
  displayMode: 'word',
  caseMode: 'original',
  popAnimation: true,
};

export interface AppPreferences {
  showSubtitles: boolean;
  bloomEnabled: boolean;
  bloomStrength: number;
  showSafeGuides: boolean;
  subtitleStyle?: SubtitlePreferences;
}

export interface SavedSettingsBundle {
  version: 1;
  savedAt: string;
  overrides: DirectorOverrides;
  preferences: AppPreferences;
}

export const EDITABLE_OBJECT_LABELS: Record<EditableObjectId, string> = {
  scientist: 'Scientist (2.5D Rig)',
  heroDish: 'Hero Petri Dish',
  stackGroup: 'Dish Stack (7x)',
  scopeGroup: 'Brass Microscope',
  penicillinGroup: 'Penicillin Bottle',
  signLondon: 'London 1928 Sign',
  wallCalendar: 'Wall Calendar',
  benchGroup: 'Lab Workbench',
};

export const DEFAULT_OBJECT_OVERRIDE: ObjectTransformOverride = {
  posDelta: [0, 0, 0],
  rotYDelta: 0,
  scaleMul: 1,
};

export const DEFAULT_CAMERA_OVERRIDE: CameraSceneOverride = {
  posDelta: [0, 0, 0],
  targetDelta: [0, 0, 0],
  fovDelta: 0,
  rollDelta: 0,
  punchInScale: 1,
  punchInFocus: 'head',
  punchInEase: 'cut',
  punchInAtMs: 0,
};

export const DEFAULT_LIGHTING_OVERRIDE: LightingSceneOverride = {
  keyAzimuthDeg: 35,
  keyElevationDeg: 52,
  keyIntensityMul: 1,
  ambientIntensityMul: 1,
  shaftOpacityMul: 1,
};

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  showSubtitles: true,
  bloomEnabled: true,
  bloomStrength: 0.44,
  showSafeGuides: true,
  subtitleStyle: { ...DEFAULT_SUBTITLE_PREFERENCES },
};

const STORAGE_KEY = 'penicillin_director_overrides_v1';
const PREFS_STORAGE_KEY = 'penicillin_app_prefs_v1';
const CHECKPOINT_STORAGE_KEY = 'penicillin_saved_checkpoint_v1';

export function createEmptyOverrides(): DirectorOverrides {
  return {
    objects: {},
    cameras: {},
    lights: {},
  };
}

const VALID_PUNCH_FOCUS = new Set<PunchInFocusMode>(['head', 'chest', 'prop', 'target']);
const VALID_PUNCH_EASE = new Set<PunchInEaseMode>(['cut', 'impact', 'smooth']);

export function sanitizeCameraOverride(
  raw: Partial<CameraSceneOverride> | null | undefined,
): CameraSceneOverride {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_CAMERA_OVERRIDE };
  const clamp = (v: unknown, min: number, max: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fb;
  const vec3 = (arr: unknown, fb: [number, number, number]): [number, number, number] =>
    Array.isArray(arr) && arr.length === 3
      ? [
          clamp(arr[0], -10, 10, fb[0]),
          clamp(arr[1], -10, 10, fb[1]),
          clamp(arr[2], -10, 10, fb[2]),
        ]
      : [...fb];
  return {
    posDelta: vec3(raw.posDelta, DEFAULT_CAMERA_OVERRIDE.posDelta),
    targetDelta: vec3(raw.targetDelta, DEFAULT_CAMERA_OVERRIDE.targetDelta),
    fovDelta: clamp(raw.fovDelta, -30, 30, DEFAULT_CAMERA_OVERRIDE.fovDelta),
    rollDelta: clamp(raw.rollDelta, -35, 35, DEFAULT_CAMERA_OVERRIDE.rollDelta),
    punchInScale: clamp(raw.punchInScale, 1, 2.25, DEFAULT_CAMERA_OVERRIDE.punchInScale),
    punchInFocus: VALID_PUNCH_FOCUS.has(raw.punchInFocus as PunchInFocusMode)
      ? (raw.punchInFocus as PunchInFocusMode)
      : DEFAULT_CAMERA_OVERRIDE.punchInFocus,
    punchInEase: VALID_PUNCH_EASE.has(raw.punchInEase as PunchInEaseMode)
      ? (raw.punchInEase as PunchInEaseMode)
      : DEFAULT_CAMERA_OVERRIDE.punchInEase,
    punchInAtMs: clamp(raw.punchInAtMs, 0, 3000, DEFAULT_CAMERA_OVERRIDE.punchInAtMs),
  };
}

export function sanitizeObjectOverride(
  raw: Partial<ObjectTransformOverride> | null | undefined,
): ObjectTransformOverride {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_OBJECT_OVERRIDE, posDelta: [0, 0, 0] };
  const clamp = (v: unknown, min: number, max: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fb;
  const posDelta: [number, number, number] =
    Array.isArray(raw.posDelta) && raw.posDelta.length === 3
      ? [
          clamp(raw.posDelta[0], -12, 12, 0),
          clamp(raw.posDelta[1], -12, 12, 0),
          clamp(raw.posDelta[2], -12, 12, 0),
        ]
      : [0, 0, 0];
  return {
    posDelta,
    rotYDelta: clamp(raw.rotYDelta, -360, 360, DEFAULT_OBJECT_OVERRIDE.rotYDelta),
    scaleMul: clamp(raw.scaleMul, 0.25, 3.0, DEFAULT_OBJECT_OVERRIDE.scaleMul),
  };
}

export function removeAndShiftPropOverrides(
  overrides: DirectorOverrides,
  removedOneBasedIndex: number,
): DirectorOverrides {
  const nextObjects: DirectorOverrides['objects'] = {};
  for (const [sceneKey, sceneMap] of Object.entries(overrides.objects)) {
    if (!sceneMap) continue;
    const nextSceneMap: Partial<Record<EditableObjectId, ObjectTransformOverride>> = {};
    for (const [objId, ov] of Object.entries(sceneMap)) {
      if (!ov) continue;
      if (objId.startsWith('prop_')) {
        const idx = Number(objId.slice(5));
        if (Number.isInteger(idx) && idx >= 1) {
          if (idx === removedOneBasedIndex) continue;
          const targetId = idx > removedOneBasedIndex ? `prop_${idx - 1}` : objId;
          nextSceneMap[targetId] = ov;
          continue;
        }
      }
      nextSceneMap[objId] = ov;
    }
    if (Object.keys(nextSceneMap).length > 0) {
      nextObjects[Number(sceneKey)] = nextSceneMap;
    }
  }
  return {
    ...overrides,
    objects: nextObjects,
  };
}

function sanitizeOverrides(parsed: Partial<DirectorOverrides> | null | undefined): DirectorOverrides {
  if (!parsed || typeof parsed !== 'object') return createEmptyOverrides();
  const rawCameras =
    parsed.cameras && typeof parsed.cameras === 'object' ? parsed.cameras : {};
  const cameras: Record<number, CameraSceneOverride> = {};
  for (const [k, v] of Object.entries(rawCameras)) {
    const id = Number(k);
    if (Number.isFinite(id)) {
      cameras[id] = sanitizeCameraOverride(v as Partial<CameraSceneOverride>);
    }
  }
  const objects: DirectorOverrides['objects'] = {};
  if (parsed.objects && typeof parsed.objects === 'object') {
    for (const [sceneKey, sceneMap] of Object.entries(parsed.objects)) {
      const sId = Number(sceneKey);
      if (!Number.isFinite(sId) || !sceneMap || typeof sceneMap !== 'object') continue;
      const sanitizedScene: Partial<Record<EditableObjectId, ObjectTransformOverride>> = {};
      for (const [objId, ov] of Object.entries(sceneMap)) {
        if (ov) sanitizedScene[objId] = sanitizeObjectOverride(ov);
      }
      objects[sId] = sanitizedScene;
    }
  }
  return {
    objects,
    cameras,
    lights: parsed.lights && typeof parsed.lights === 'object' ? parsed.lights : {},
  };
}

export function sanitizeSubtitlePreferences(
  parsed: Partial<SubtitlePreferences> | null | undefined,
): SubtitlePreferences {
  if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_SUBTITLE_PREFERENCES };
  const clampNum = (v: unknown, min: number, max: number, fb: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : fb;
  const validDisplay: Set<SubtitleDisplayMode> = new Set(['word', 'phrase_2', 'phrase_4', 'sentence']);
  const validCase: Set<SubtitleCaseMode> = new Set(['original', 'uppercase']);
  const isHex = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);

  return {
    bottomPct: clampNum(parsed.bottomPct, 6, 78, DEFAULT_SUBTITLE_PREFERENCES.bottomPct),
    fontScale: clampNum(parsed.fontScale, 0.65, 1.55, DEFAULT_SUBTITLE_PREFERENCES.fontScale),
    outlineWidth: clampNum(parsed.outlineWidth, 0, 14, DEFAULT_SUBTITLE_PREFERENCES.outlineWidth),
    textColor: isHex(parsed.textColor) ? parsed.textColor : DEFAULT_SUBTITLE_PREFERENCES.textColor,
    emphasisColor: isHex(parsed.emphasisColor)
      ? parsed.emphasisColor
      : DEFAULT_SUBTITLE_PREFERENCES.emphasisColor,
    outlineColor: isHex(parsed.outlineColor)
      ? parsed.outlineColor
      : DEFAULT_SUBTITLE_PREFERENCES.outlineColor,
    backdropOpacity: clampNum(
      parsed.backdropOpacity,
      0,
      0.85,
      DEFAULT_SUBTITLE_PREFERENCES.backdropOpacity,
    ),
    displayMode: validDisplay.has(parsed.displayMode as SubtitleDisplayMode)
      ? (parsed.displayMode as SubtitleDisplayMode)
      : DEFAULT_SUBTITLE_PREFERENCES.displayMode,
    caseMode: validCase.has(parsed.caseMode as SubtitleCaseMode)
      ? (parsed.caseMode as SubtitleCaseMode)
      : DEFAULT_SUBTITLE_PREFERENCES.caseMode,
    popAnimation:
      typeof parsed.popAnimation === 'boolean'
        ? parsed.popAnimation
        : DEFAULT_SUBTITLE_PREFERENCES.popAnimation,
  };
}

function sanitizePreferences(parsed: Partial<AppPreferences> | null | undefined): AppPreferences {
  if (!parsed || typeof parsed !== 'object') {
    return {
      ...DEFAULT_APP_PREFERENCES,
      subtitleStyle: { ...DEFAULT_SUBTITLE_PREFERENCES },
    };
  }
  const rawStrength =
    typeof parsed.bloomStrength === 'number' && Number.isFinite(parsed.bloomStrength)
      ? Math.max(0, Math.min(2, parsed.bloomStrength))
      : DEFAULT_APP_PREFERENCES.bloomStrength;
  return {
    showSubtitles:
      typeof parsed.showSubtitles === 'boolean'
        ? parsed.showSubtitles
        : DEFAULT_APP_PREFERENCES.showSubtitles,
    bloomEnabled:
      typeof parsed.bloomEnabled === 'boolean'
        ? parsed.bloomEnabled
        : DEFAULT_APP_PREFERENCES.bloomEnabled,
    bloomStrength: rawStrength,
    showSafeGuides:
      typeof parsed.showSafeGuides === 'boolean'
        ? parsed.showSafeGuides
        : DEFAULT_APP_PREFERENCES.showSafeGuides,
    subtitleStyle: sanitizeSubtitlePreferences(parsed.subtitleStyle),
  };
}

export function loadDirectorOverrides(): DirectorOverrides {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyOverrides();
    return sanitizeOverrides(JSON.parse(raw) as Partial<DirectorOverrides>);
  } catch {
    return createEmptyOverrides();
  }
}

export function saveDirectorOverrides(overrides: DirectorOverrides): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadAppPreferences(): AppPreferences {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_APP_PREFERENCES };
    return sanitizePreferences(JSON.parse(raw) as Partial<AppPreferences>);
  } catch {
    return { ...DEFAULT_APP_PREFERENCES };
  }
}

export function saveAppPreferences(prefs: AppPreferences): void {
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function saveSettingsCheckpoint(
  overrides: DirectorOverrides,
  preferences: AppPreferences,
): SavedSettingsBundle {
  const bundle: SavedSettingsBundle = {
    version: 1,
    savedAt: new Date().toISOString(),
    overrides,
    preferences,
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(overrides));
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(preferences));
    window.localStorage.setItem(CHECKPOINT_STORAGE_KEY, JSON.stringify(bundle));
  } catch {
    // Ignore storage quota errors cleanly
  }
  return bundle;
}

export function loadSettingsCheckpoint(): SavedSettingsBundle | null {
  try {
    const raw = window.localStorage.getItem(CHECKPOINT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedSettingsBundle>;
    return {
      version: 1,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
      overrides: sanitizeOverrides(parsed.overrides),
      preferences: sanitizePreferences(parsed.preferences),
    };
  } catch {
    return null;
  }
}

export function parseSettingsBundleJson(rawJson: string): SavedSettingsBundle | null {
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;

    // Accept either full SavedSettingsBundle or legacy raw DirectorOverrides JSON
    if ('overrides' in parsed) {
      return {
        version: 1,
        savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
        overrides: sanitizeOverrides(parsed.overrides as Partial<DirectorOverrides>),
        preferences: sanitizePreferences(parsed.preferences as Partial<AppPreferences>),
      };
    }

    if ('objects' in parsed || 'cameras' in parsed || 'lights' in parsed) {
      return {
        version: 1,
        savedAt: new Date().toISOString(),
        overrides: sanitizeOverrides(parsed as Partial<DirectorOverrides>),
        preferences: { ...DEFAULT_APP_PREFERENCES },
      };
    }

    return null;
  } catch {
    return null;
  }
}

export function countOverrideChanges(overrides: DirectorOverrides): number {
  let count = 0;
  for (const sceneMap of Object.values(overrides.objects)) {
    if (sceneMap) count += Object.keys(sceneMap).length;
  }
  count += Object.keys(overrides.cameras).length;
  count += Object.keys(overrides.lights).length;
  return count;
}

export function getObjectOverride(
  overrides: DirectorOverrides,
  sceneId: number,
  objId: EditableObjectId,
): ObjectTransformOverride {
  return overrides.objects[sceneId]?.[objId] ?? DEFAULT_OBJECT_OVERRIDE;
}

export function getCameraOverride(
  overrides: DirectorOverrides,
  sceneId: number,
): CameraSceneOverride {
  const ov = overrides.cameras[sceneId];
  return ov ? sanitizeCameraOverride(ov) : DEFAULT_CAMERA_OVERRIDE;
}

export function getLightingOverride(
  overrides: DirectorOverrides,
  sceneId: number,
): LightingSceneOverride {
  return overrides.lights[sceneId] ?? DEFAULT_LIGHTING_OVERRIDE;
}
