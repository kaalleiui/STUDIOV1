import React, { useState } from 'react';
import {
  Camera,
  Check,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  History,
  Move,
  Music,
  Orbit,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Save,
  Scaling,
  Sliders,
  Subtitles,
  Sun,
  Trash2,
} from 'lucide-react';
import {
  CameraSceneOverride,
  DEFAULT_CAMERA_OVERRIDE,
  DEFAULT_LIGHTING_OVERRIDE,
  DEFAULT_OBJECT_OVERRIDE,
  DEFAULT_SUBTITLE_PREFERENCES,
  DirectorOverrides,
  EDITABLE_OBJECT_LABELS,
  EditableObjectId,
  getCameraOverride,
  getLightingOverride,
  getObjectOverride,
  LightingSceneOverride,
  ObjectTransformOverride,
  PunchInEaseMode,
  PunchInFocusMode,
  SubtitleCaseMode,
  SubtitleDisplayMode,
  SubtitlePreferences,
} from '../story/directorStore';
import { SCENES } from '../story/penicillinData';
import { BGM_OPTIONS, PROP_ASSETS, SFX_OPTIONS } from '../story/assetCatalog';
import { BgmPresetId, PropAssetId, SfxPresetId } from '../story/studioTypes';

interface DirectorPanelProps {
  sceneId: number;
  sceneTitle: string;
  sceneCount?: number;
  objectEntries?: { id: string; label: string }[];
  overrides: DirectorOverrides;
  selectedObjectId: EditableObjectId | null;
  gizmoMode: 'translate' | 'rotate' | 'scale';
  freeOrbit: boolean;
  showSafeGuides: boolean;
  onSelectObject: (id: EditableObjectId | null) => void;
  onChangeGizmoMode: (mode: 'translate' | 'rotate' | 'scale') => void;
  onToggleFreeOrbit: () => void;
  onToggleSafeGuides: () => void;
  onUpdateObjectOverride: (
    sceneId: number,
    objId: EditableObjectId,
    next: ObjectTransformOverride,
  ) => void;
  onApplyObjectToAllScenes: (
    objId: EditableObjectId,
    next: ObjectTransformOverride,
  ) => void;
  onUpdateCameraOverride: (sceneId: number, next: CameraSceneOverride) => void;
  onUpdateLightingOverride: (sceneId: number, next: LightingSceneOverride) => void;
  onSaveSettings: () => void;
  onRestoreCheckpoint: () => void;
  hasSavedCheckpoint: boolean;
  lastSavedAt: string | null;
  onExportSettingsFile: () => void;
  onImportSettingsFile: (file: File) => void;
  bloomEnabled: boolean;
  bloomStrength: number;
  onToggleBloom: () => void;
  onChangeBloomStrength: (val: number) => void;
  bgmTrackId?: BgmPresetId;
  bgmVolume?: number;
  sfxVolume?: number;
  sceneSfxId?: SfxPresetId;
  sceneImpactSfxId?: SfxPresetId;
  hasSceneImpact?: boolean;
  onChangeBgmTrack?: (bgm: BgmPresetId) => void;
  onChangeBgmVolume?: (vol: number) => void;
  onChangeSfxVolume?: (vol: number) => void;
  onChangeSceneSfx?: (sceneId: number, sfxId: SfxPresetId) => void;
  onChangeSceneImpactSfx?: (sceneId: number, sfxId: SfxPresetId) => void;
  onPreviewSfx?: (sfxId: SfxPresetId) => void;
  showSubtitles?: boolean;
  onToggleSubtitles?: () => void;
  subtitlePrefs?: SubtitlePreferences;
  onUpdateSubtitlePrefs?: (next: SubtitlePreferences) => void;
  rigVersion?: 'v1' | 'v2';
  onChangeRigVersion?: (v: 'v1' | 'v2') => void;
  onAddPropAsset?: (propId: PropAssetId) => void;
  onRemovePropAsset?: (objectId: EditableObjectId) => void;
  onResetScene: (sceneId: number) => void;
  onResetAll: () => void;
}

type TabKey = 'objects' | 'camera' | 'lighting' | 'audio' | 'subtitles';

const OBJECT_IDS: EditableObjectId[] = [
  'scientist',
  'stackGroup',
  'heroDish',
  'penicillinGroup',
  'scopeGroup',
  'signLondon',
  'wallCalendar',
  'benchGroup',
];

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-zinc-300">{label}</span>
        <span className="font-mono-tabular text-zinc-400">
          {value.toFixed(step < 0.1 ? 2 : 1)}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-zinc-800 accent-emerald-400"
      />
    </label>
  );
}

export const DirectorPanel: React.FC<DirectorPanelProps> = ({
  sceneId,
  sceneTitle,
  sceneCount = SCENES.length,
  objectEntries,
  overrides,
  selectedObjectId,
  gizmoMode,
  freeOrbit,
  showSafeGuides,
  onSelectObject,
  onChangeGizmoMode,
  onToggleFreeOrbit,
  onToggleSafeGuides,
  onUpdateObjectOverride,
  onApplyObjectToAllScenes,
  onUpdateCameraOverride,
  onUpdateLightingOverride,
  onSaveSettings,
  onRestoreCheckpoint,
  hasSavedCheckpoint,
  lastSavedAt,
  onExportSettingsFile,
  onImportSettingsFile,
  bloomEnabled,
  bloomStrength,
  onToggleBloom,
  onChangeBloomStrength,
  bgmTrackId = 'none',
  bgmVolume = 0.28,
  sfxVolume = 0.78,
  sceneSfxId = 'none',
  sceneImpactSfxId = 'none',
  hasSceneImpact = false,
  onChangeBgmTrack,
  onChangeBgmVolume,
  onChangeSfxVolume,
  onChangeSceneSfx,
  onChangeSceneImpactSfx,
  onPreviewSfx,
  showSubtitles = true,
  onToggleSubtitles,
  subtitlePrefs = DEFAULT_SUBTITLE_PREFERENCES,
  onUpdateSubtitlePrefs,
  rigVersion = 'v2',
  onChangeRigVersion,
  onAddPropAsset,
  onRemovePropAsset,
  onResetScene,
  onResetAll,
}) => {
  const [tab, setTab] = useState<TabKey>('objects');
  const [justSaved, setJustSaved] = useState(false);
  const [propToAdd, setPropToAdd] = useState<PropAssetId>(
    PROP_ASSETS[0]?.propId ?? 'weight_bench',
  );

  const items =
    objectEntries && objectEntries.length > 0
      ? objectEntries
      : OBJECT_IDS.map((id) => ({ id, label: EDITABLE_OBJECT_LABELS[id] ?? id }));
  const activeObjId =
    selectedObjectId && items.some((it) => it.id === selectedObjectId)
      ? selectedObjectId
      : items[0]?.id ?? 'scientist';
  const activeObjLabel = items.find((it) => it.id === activeObjId)?.label ?? activeObjId;
  const objOv = getObjectOverride(overrides, sceneId, activeObjId);
  const camOv = getCameraOverride(overrides, sceneId);
  const lightOv = getLightingOverride(overrides, sceneId);

  const handleSaveClick = () => {
    onSaveSettings();
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 1800);
  };

  return (
    <aside className="flex h-full max-h-[calc(100vh-148px)] w-full md:w-[380px] flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#12151e] text-zinc-100">
      {/* Header */}
      <div className="border-b border-zinc-800 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold text-white truncate">
              Director Mode
            </h2>
            <p className="text-[11px] text-emerald-400 truncate">{sceneTitle}</p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleSaveClick}
              title={lastSavedAt ? `Last saved ${new Date(lastSavedAt).toLocaleTimeString()}` : 'Save current settings'}
              className="flex items-center gap-1 rounded-lg border border-emerald-500/60 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {justSaved ? <Check className="h-3 w-3 text-emerald-300" /> : <Save className="h-3 w-3" />}
              <span>{justSaved ? 'Saved' : 'Save'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleSafeGuides}
              title="Toggle 9:16 Safe-Frame Guides"
              className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showSafeGuides
                  ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-200'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white'
              }`}
            >
              {showSafeGuides ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              <span>Guides</span>
            </button>
          </div>
        </div>

        {/* Preset Backup / Restore Row */}
        <div className="mt-2 flex items-center justify-between gap-1.5 text-[11px]">
          <div className="flex items-center gap-1.5">
            {hasSavedCheckpoint && (
              <button
                type="button"
                onClick={onRestoreCheckpoint}
                title="Restore your last saved settings checkpoint"
                className="flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-300 hover:text-white whitespace-nowrap cursor-pointer"
              >
                <History className="h-3 w-3" />
                <span>Restore Saved</span>
              </button>
            )}
            <button
              type="button"
              onClick={onExportSettingsFile}
              title="Download settings preset (.json)"
              className="flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-300 hover:text-white whitespace-nowrap cursor-pointer"
            >
              <Download className="h-3 w-3" />
              <span>Preset .json</span>
            </button>
            <label className="flex items-center gap-1 rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1 text-zinc-300 hover:text-white whitespace-nowrap cursor-pointer">
              <FolderOpen className="h-3 w-3" />
              <span>Load</span>
              <input
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onImportSettingsFile(file);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>

        {/* Tab Strip */}
        <div className="mt-2.5 grid grid-cols-5 gap-1 rounded-lg bg-zinc-900/90 p-1">
          <button
            type="button"
            onClick={() => setTab('objects')}
            className={`flex items-center justify-center gap-1 rounded-md py-1.5 text-[10.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'objects' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Sliders className="h-3 w-3 shrink-0" />
            <span>Objects</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('camera')}
            className={`flex items-center justify-center gap-1 rounded-md py-1.5 text-[10.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'camera' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Camera className="h-3 w-3 shrink-0" />
            <span>Camera</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('lighting')}
            className={`flex items-center justify-center gap-1 rounded-md py-1.5 text-[10.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'lighting' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Sun className="h-3 w-3 shrink-0" />
            <span>Light</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('subtitles')}
            className={`flex items-center justify-center gap-1 rounded-md py-1.5 text-[10.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'subtitles' ? 'bg-zinc-800 text-amber-200' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Subtitles className="h-3 w-3 shrink-0" />
            <span>Subs</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('audio')}
            className={`flex items-center justify-center gap-1 rounded-md py-1.5 text-[10.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
              tab === 'audio' ? 'bg-zinc-800 text-rose-200' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Music className="h-3 w-3 shrink-0" />
            <span>Audio</span>
          </button>
        </div>
      </div>

      {/* Scrollable Inspector Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {tab === 'objects' && (
          <>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>Click in 3D view or pick target</span>
                {selectedObjectId && (
                  <button
                    type="button"
                    onClick={() => onSelectObject(null)}
                    className="text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Detach Gizmo
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {items.map((item) => {
                  const selected = selectedObjectId === item.id;
                  const canRemove = Boolean(onRemovePropAsset && item.id.startsWith('prop_'));
                  return (
                    <div
                      key={item.id}
                      className={`flex items-center rounded-lg border transition-colors ${
                        selected
                          ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200'
                          : 'border-zinc-800 bg-zinc-900/70 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectObject(item.id)}
                        className="min-w-0 flex-1 px-2.5 py-1.5 text-left text-[11px] font-medium truncate hover:text-white cursor-pointer"
                      >
                        {item.label}
                      </button>
                      {canRemove && (
                        <button
                          type="button"
                          onClick={() => onRemovePropAsset?.(item.id)}
                          title={`Remove ${item.label} from stage`}
                          className="mr-1 rounded p-1 text-zinc-500 hover:bg-rose-500/20 hover:text-rose-300 cursor-pointer shrink-0"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {onAddPropAsset && (
                <div className="mt-2 flex items-center gap-1.5 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-2">
                  <select
                    value={propToAdd}
                    onChange={(e) => setPropToAdd(e.target.value as PropAssetId)}
                    className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-[11px] text-zinc-200 focus:border-emerald-500/70 focus:outline-none"
                  >
                    {PROP_ASSETS.map((p) =>
                      p.propId ? (
                        <option key={p.id} value={p.propId}>
                          {p.name}
                        </option>
                      ) : null,
                    )}
                  </select>
                  <button
                    type="button"
                    onClick={() => onAddPropAsset(propToAdd)}
                    className="flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-950 hover:bg-emerald-400 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Asset</span>
                  </button>
                </div>
              )}
            </div>

            {onChangeRigVersion && (
              <div className="space-y-1.5 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-zinc-200">Character Rig Engine</span>
                  <span className="font-mono-tabular text-[10px] text-emerald-300">
                    {rigVersion === 'v2' ? '3D Hybrid + Toon' : 'Legacy 2D Card'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChangeRigVersion('v2')}
                    className={`rounded-lg border py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                      rigVersion === 'v2'
                        ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    3D Hybrid (v2)
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeRigVersion('v1')}
                    className={`rounded-lg border py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                      rigVersion === 'v1'
                        ? 'border-amber-400/70 bg-amber-400/15 text-amber-200'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    2D Card (v1)
                  </button>
                </div>
              </div>
            )}

            {/* 3D Gizmo Mode */}
            <div className="space-y-1.5">
              <span className="text-[11px] text-zinc-400">
                3D Gizmo Mode (shortcuts: G / R / S)
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangeGizmoMode('translate')}
                  className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 text-xs font-medium cursor-pointer ${
                    gizmoMode === 'translate'
                      ? 'border-amber-400/60 bg-amber-400/15 text-amber-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                  }`}
                >
                  <Move className="h-3.5 w-3.5" />
                  <span>Move</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeGizmoMode('rotate')}
                  className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 text-xs font-medium cursor-pointer ${
                    gizmoMode === 'rotate'
                      ? 'border-amber-400/60 bg-amber-400/15 text-amber-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                  }`}
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  <span>Rotate</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeGizmoMode('scale')}
                  className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 text-xs font-medium cursor-pointer ${
                    gizmoMode === 'scale'
                      ? 'border-amber-400/60 bg-amber-400/15 text-amber-200'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                  }`}
                >
                  <Scaling className="h-3.5 w-3.5" />
                  <span>Scale</span>
                </button>
              </div>
            </div>

            {/* Fine Numeric Sliders */}
            <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">
                  {activeObjLabel}
                </span>
                <button
                  type="button"
                  onClick={() => onUpdateObjectOverride(sceneId, activeObjId, DEFAULT_OBJECT_OVERRIDE)}
                  className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                >
                  Reset Item
                </button>
              </div>
              <SliderRow
                label="Offset X (Left / Right)"
                value={objOv.posDelta[0]}
                min={-2.5}
                max={2.5}
                step={0.02}
                unit="m"
                onChange={(v) =>
                  onUpdateObjectOverride(sceneId, activeObjId, {
                    ...objOv,
                    posDelta: [v, objOv.posDelta[1], objOv.posDelta[2]],
                  })
                }
              />
              <SliderRow
                label="Offset Y (Down / Up)"
                value={objOv.posDelta[1]}
                min={-1.5}
                max={1.5}
                step={0.02}
                unit="m"
                onChange={(v) =>
                  onUpdateObjectOverride(sceneId, activeObjId, {
                    ...objOv,
                    posDelta: [objOv.posDelta[0], v, objOv.posDelta[2]],
                  })
                }
              />
              <SliderRow
                label="Offset Z (Back / Forward)"
                value={objOv.posDelta[2]}
                min={-2.0}
                max={2.0}
                step={0.02}
                unit="m"
                onChange={(v) =>
                  onUpdateObjectOverride(sceneId, activeObjId, {
                    ...objOv,
                    posDelta: [objOv.posDelta[0], objOv.posDelta[1], v],
                  })
                }
              />
              <SliderRow
                label="Yaw Rotation"
                value={(objOv.rotYDelta * 180) / Math.PI}
                min={-180}
                max={180}
                step={2}
                unit="°"
                onChange={(deg) =>
                  onUpdateObjectOverride(sceneId, activeObjId, {
                    ...objOv,
                    rotYDelta: (deg * Math.PI) / 180,
                  })
                }
              />
              <SliderRow
                label="Asset Size (Scale)"
                value={objOv.scaleMul}
                min={0.25}
                max={3.0}
                step={0.05}
                unit="x"
                onChange={(v) =>
                  onUpdateObjectOverride(sceneId, activeObjId, {
                    ...objOv,
                    scaleMul: v,
                  })
                }
              />
              <div className="grid grid-cols-4 gap-1.5">
                {[0.5, 1.0, 1.5, 2.0].map((presetScale) => (
                  <button
                    key={presetScale}
                    type="button"
                    onClick={() =>
                      onUpdateObjectOverride(sceneId, activeObjId, {
                        ...objOv,
                        scaleMul: presetScale,
                      })
                    }
                    className={`rounded-md border py-1 font-mono-tabular text-[10.5px] font-medium cursor-pointer ${
                      Math.abs(objOv.scaleMul - presetScale) < 0.03
                        ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {presetScale.toFixed(1)}×
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => onApplyObjectToAllScenes(activeObjId, objOv)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-800/80 py-1.5 text-[11px] font-medium text-zinc-200 hover:bg-zinc-700 cursor-pointer"
              >
                Apply Position &amp; Size to All {sceneCount} Scenes
              </button>
            </div>
          </>
        )}

        {tab === 'camera' && (
          <div className="space-y-3">
            <button
              type="button"
              onClick={onToggleFreeOrbit}
              className={`flex w-full items-center justify-center gap-2 rounded-lg border py-2 text-xs font-semibold transition-colors cursor-pointer ${
                freeOrbit
                  ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800'
              }`}
            >
              <Orbit className="h-4 w-4" />
              <span>
                {freeOrbit
                  ? 'Free 360° Orbit Active (Drag Viewport)'
                  : 'Enable Free 360° Orbit Preview'}
              </span>
            </button>

            <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">
                  Scene {sceneId} Camera Framing
                </span>
                <button
                  type="button"
                  onClick={() => onUpdateCameraOverride(sceneId, DEFAULT_CAMERA_OVERRIDE)}
                  className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                >
                  Reset Camera
                </button>
              </div>
              <SliderRow
                label="Camera X Offset"
                value={camOv.posDelta[0]}
                min={-2.2}
                max={2.2}
                step={0.05}
                unit="m"
                onChange={(v) =>
                  onUpdateCameraOverride(sceneId, {
                    ...camOv,
                    posDelta: [v, camOv.posDelta[1], camOv.posDelta[2]],
                  })
                }
              />
              <SliderRow
                label="Camera Y Offset"
                value={camOv.posDelta[1]}
                min={-1.5}
                max={1.8}
                step={0.05}
                unit="m"
                onChange={(v) =>
                  onUpdateCameraOverride(sceneId, {
                    ...camOv,
                    posDelta: [camOv.posDelta[0], v, camOv.posDelta[2]],
                  })
                }
              />
              <SliderRow
                label="Camera Z Pullback"
                value={camOv.posDelta[2]}
                min={-1.5}
                max={2.2}
                step={0.05}
                unit="m"
                onChange={(v) =>
                  onUpdateCameraOverride(sceneId, {
                    ...camOv,
                    posDelta: [camOv.posDelta[0], camOv.posDelta[1], v],
                  })
                }
              />
              <SliderRow
                label="Target Aim X"
                value={camOv.targetDelta[0]}
                min={-1.5}
                max={1.5}
                step={0.05}
                unit="m"
                onChange={(v) =>
                  onUpdateCameraOverride(sceneId, {
                    ...camOv,
                    targetDelta: [v, camOv.targetDelta[1], camOv.targetDelta[2]],
                  })
                }
              />
              <SliderRow
                label="Target Aim Y"
                value={camOv.targetDelta[1]}
                min={-1.2}
                max={1.2}
                step={0.05}
                unit="m"
                onChange={(v) =>
                  onUpdateCameraOverride(sceneId, {
                    ...camOv,
                    targetDelta: [camOv.targetDelta[0], v, camOv.targetDelta[2]],
                  })
                }
              />
              <SliderRow
                label="FOV Adjustment"
                value={camOv.fovDelta}
                min={-14}
                max={18}
                step={0.5}
                unit="°"
                onChange={(v) =>
                  onUpdateCameraOverride(sceneId, {
                    ...camOv,
                    fovDelta: v,
                  })
                }
              />
              <SliderRow
                label="Dutch Roll"
                value={camOv.rollDelta}
                min={-12}
                max={12}
                step={0.5}
                unit="°"
                onChange={(v) =>
                  onUpdateCameraOverride(sceneId, {
                    ...camOv,
                    rollDelta: v,
                  })
                }
              />
            </div>

            {/* Jump-Cut Punch-In Override */}
            <div className="space-y-3 rounded-xl border border-amber-500/35 bg-amber-500/5 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="block text-xs font-semibold text-amber-200">
                    Jump-Cut Punch-In
                  </span>
                  <span className="text-[10px] text-zinc-400">
                    Coordinated FOV + Dolly Magnification
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateCameraOverride(sceneId, {
                      ...camOv,
                      punchInScale: 1,
                      punchInFocus: 'head',
                      punchInEase: 'cut',
                      punchInAtMs: 0,
                    })
                  }
                  className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                >
                  Reset
                </button>
              </div>

              {/* Quick Magnification Chips */}
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { label: 'Off', val: 1 },
                  { label: '1.25×', val: 1.25 },
                  { label: '1.50×', val: 1.5 },
                  { label: '1.75×', val: 1.75 },
                ].map((chip) => {
                  const active = Math.abs((camOv.punchInScale ?? 1) - chip.val) < 0.02;
                  return (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() =>
                        onUpdateCameraOverride(sceneId, {
                          ...camOv,
                          punchInScale: chip.val,
                        })
                      }
                      className={`rounded-lg border py-1 text-[11px] font-semibold cursor-pointer ${
                        active
                          ? 'border-amber-400/70 bg-amber-400/20 text-amber-100'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>

              <SliderRow
                label="Scale / FOV Factor"
                value={camOv.punchInScale ?? 1}
                min={1.0}
                max={2.0}
                step={0.05}
                unit="×"
                onChange={(v) =>
                  onUpdateCameraOverride(sceneId, {
                    ...camOv,
                    punchInScale: v,
                  })
                }
              />

              {/* Instant Snap Toggle + Ease Curve */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-zinc-300">Instant Snap on Timer</span>
                  <button
                    type="button"
                    onClick={() => {
                      const isInstant = (camOv.punchInEase ?? 'cut') !== 'smooth';
                      onUpdateCameraOverride(sceneId, {
                        ...camOv,
                        punchInEase: isInstant ? 'smooth' : 'cut',
                      });
                    }}
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold cursor-pointer ${
                      (camOv.punchInEase ?? 'cut') !== 'smooth'
                        ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {(camOv.punchInEase ?? 'cut') !== 'smooth' ? 'SNAP: ON' : 'SMOOTH'}
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'cut', label: '0-Frame Cut' },
                      { id: 'impact', label: 'Impact Pop' },
                      { id: 'smooth', label: 'Smooth Ease' },
                    ] as { id: PunchInEaseMode; label: string }[]
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() =>
                        onUpdateCameraOverride(sceneId, {
                          ...camOv,
                          punchInEase: mode.id,
                        })
                      }
                      className={`rounded-lg border py-1 text-[10.5px] font-medium cursor-pointer ${
                        (camOv.punchInEase ?? 'cut') === mode.id
                          ? 'border-amber-400/60 bg-amber-400/15 text-amber-200'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Focus Anchor Selector */}
              <div className="space-y-1">
                <span className="text-[11px] text-zinc-300">Punch-In Focus Target</span>
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      { id: 'head', label: 'Head' },
                      { id: 'chest', label: 'Chest' },
                      { id: 'prop', label: 'Prop' },
                      { id: 'target', label: 'Frame' },
                    ] as { id: PunchInFocusMode; label: string }[]
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() =>
                        onUpdateCameraOverride(sceneId, {
                          ...camOv,
                          punchInFocus: f.id,
                        })
                      }
                      className={`rounded-lg border py-1 text-[11px] font-medium cursor-pointer ${
                        (camOv.punchInFocus ?? 'head') === f.id
                          ? 'border-cyan-400/70 bg-cyan-400/15 text-cyan-200'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <SliderRow
                label="Trigger Delay (Scene Timer)"
                value={camOv.punchInAtMs ?? 0}
                min={0}
                max={1500}
                step={50}
                unit="ms"
                onChange={(v) =>
                  onUpdateCameraOverride(sceneId, {
                    ...camOv,
                    punchInAtMs: v,
                  })
                }
              />
            </div>
          </div>
        )}

        {tab === 'lighting' && (
          <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">
                Scene {sceneId} Atmosphere & Shadows
              </span>
              <button
                type="button"
                onClick={() => onUpdateLightingOverride(sceneId, DEFAULT_LIGHTING_OVERRIDE)}
                className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
              >
                Reset Light
              </button>
            </div>
            <SliderRow
              label="Key Light Azimuth"
              value={lightOv.keyAzimuthDeg}
              min={-90}
              max={90}
              step={2}
              unit="°"
              onChange={(v) =>
                onUpdateLightingOverride(sceneId, { ...lightOv, keyAzimuthDeg: v })
              }
            />
            <SliderRow
              label="Key Light Elevation"
              value={lightOv.keyElevationDeg}
              min={15}
              max={85}
              step={2}
              unit="°"
              onChange={(v) =>
                onUpdateLightingOverride(sceneId, { ...lightOv, keyElevationDeg: v })
              }
            />
            <SliderRow
              label="Key Light Power"
              value={lightOv.keyIntensityMul}
              min={0.4}
              max={1.8}
              step={0.05}
              unit="x"
              onChange={(v) =>
                onUpdateLightingOverride(sceneId, { ...lightOv, keyIntensityMul: v })
              }
            />
            <SliderRow
              label="Ambient Fill Level"
              value={lightOv.ambientIntensityMul}
              min={0.2}
              max={1.8}
              step={0.05}
              unit="x"
              onChange={(v) =>
                onUpdateLightingOverride(sceneId, { ...lightOv, ambientIntensityMul: v })
              }
            />
            <SliderRow
              label="Window Sunbeam Shafts"
              value={lightOv.shaftOpacityMul}
              min={0}
              max={2.0}
              step={0.05}
              unit="x"
              onChange={(v) =>
                onUpdateLightingOverride(sceneId, { ...lightOv, shaftOpacityMul: v })
              }
            />
            <div className="mt-2 border-t border-zinc-800 pt-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">Bloom Post-Glow</span>
                <button
                  type="button"
                  onClick={onToggleBloom}
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                    bloomEnabled
                      ? 'border-amber-400/50 bg-amber-400/15 text-amber-200'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white'
                  }`}
                >
                  {bloomEnabled ? 'ON' : 'OFF'}
                </button>
              </div>
              <SliderRow
                label="Bloom Strength"
                value={bloomStrength}
                min={0}
                max={1.5}
                step={0.02}
                onChange={onChangeBloomStrength}
              />
            </div>
          </div>
        )}

        {tab === 'audio' && (
          <div className="space-y-4">
            <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">
                  Project Background Music (BGM)
                </span>
                <span className="font-mono-tabular text-[10px] text-rose-300">
                  Synced Live + MP4
                </span>
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] text-zinc-400">BGM Track Preset</span>
                <select
                  value={bgmTrackId}
                  onChange={(e) => onChangeBgmTrack?.(e.target.value as BgmPresetId)}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                >
                  {BGM_OPTIONS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label} · {b.mood}
                    </option>
                  ))}
                </select>
              </label>

              <SliderRow
                label="BGM Underscore Volume"
                value={bgmVolume}
                min={0}
                max={0.8}
                step={0.02}
                onChange={(v) => onChangeBgmVolume?.(v)}
              />

              <SliderRow
                label="Tension SFX Volume"
                value={sfxVolume}
                min={0}
                max={1.2}
                step={0.02}
                onChange={(v) => onChangeSfxVolume?.(v)}
              />
            </div>

            <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-3">
              <span className="block text-xs font-semibold text-white">
                Scene {sceneId} Dramatic Sound Effects
              </span>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span>Scene Enter SFX</span>
                  {sceneSfxId !== 'none' && onPreviewSfx && (
                    <button
                      type="button"
                      onClick={() => onPreviewSfx(sceneSfxId)}
                      className="flex items-center gap-1 text-emerald-300 hover:text-emerald-200 cursor-pointer"
                    >
                      <Play className="h-2.5 w-2.5 fill-current" />
                      <span>Test</span>
                    </button>
                  )}
                </div>
                <select
                  value={sceneSfxId}
                  onChange={(e) => onChangeSceneSfx?.(sceneId, e.target.value as SfxPresetId)}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                >
                  {SFX_OPTIONS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label} · {s.mood}
                    </option>
                  ))}
                </select>
              </div>

              {hasSceneImpact && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span>Shock / Impact Cue SFX</span>
                    {sceneImpactSfxId !== 'none' && onPreviewSfx && (
                      <button
                        type="button"
                        onClick={() => onPreviewSfx(sceneImpactSfxId)}
                        className="flex items-center gap-1 text-amber-300 hover:text-amber-200 cursor-pointer"
                      >
                        <Play className="h-2.5 w-2.5 fill-current" />
                        <span>Test</span>
                      </button>
                    )}
                  </div>
                  <select
                    value={sceneImpactSfxId}
                    onChange={(e) => onChangeSceneImpactSfx?.(sceneId, e.target.value as SfxPresetId)}
                    className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-white"
                  >
                    {SFX_OPTIONS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} · {s.mood}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'subtitles' && (
          <div className="space-y-4">
            <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">Subtitles Overlay</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onUpdateSubtitlePrefs?.({ ...DEFAULT_SUBTITLE_PREFERENCES })}
                    className="text-[11px] text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleSubtitles?.()}
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                      showSubtitles
                        ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {showSubtitles ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>

              {/* Quick Style Presets */}
              <div className="space-y-1.5">
                <span className="text-[11px] text-zinc-400">Quick Style Presets</span>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSubtitlePrefs?.({
                        ...DEFAULT_SUBTITLE_PREFERENCES,
                      })
                    }
                    className="rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-[11px] font-medium text-zinc-200 hover:border-zinc-600 cursor-pointer"
                  >
                    Classic
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSubtitlePrefs?.({
                        ...subtitlePrefs,
                        displayMode: 'phrase_2',
                        caseMode: 'uppercase',
                        bottomPct: 22,
                        fontScale: 1.05,
                        outlineWidth: 8,
                        textColor: '#ffffff',
                        emphasisColor: '#fb7185',
                        outlineColor: '#09090b',
                        backdropOpacity: 0,
                        popAnimation: true,
                      })
                    }
                    className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2 py-1.5 text-[11px] font-medium text-rose-200 hover:bg-rose-500/20 cursor-pointer"
                  >
                    Thriller Pop
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSubtitlePrefs?.({
                        ...subtitlePrefs,
                        displayMode: 'phrase_4',
                        caseMode: 'original',
                        bottomPct: 16,
                        fontScale: 0.85,
                        outlineWidth: 3,
                        textColor: '#ffffff',
                        emphasisColor: '#facc15',
                        outlineColor: '#09090b',
                        backdropOpacity: 0.62,
                        popAnimation: false,
                      })
                    }
                    className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-[11px] font-medium text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                  >
                    Clean Box
                  </button>
                </div>
              </div>

              {/* Grouping Display Mode */}
              <div className="space-y-1.5">
                <span className="text-[11px] text-zinc-400">Display Grouping</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'word', label: '1 Word (Pop)' },
                      { id: 'phrase_2', label: '2–3 Words' },
                      { id: 'phrase_4', label: 'Short Chunk' },
                      { id: 'sentence', label: 'Full Beat Line' },
                    ] as { id: SubtitleDisplayMode; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        onUpdateSubtitlePrefs?.({ ...subtitlePrefs, displayMode: opt.id })
                      }
                      className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium cursor-pointer ${
                        subtitlePrefs.displayMode === opt.id
                          ? 'border-amber-400/60 bg-amber-400/15 text-amber-200'
                          : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Text Case & Pop Motion */}
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <span className="text-[11px] text-zinc-400">Text Case</span>
                  <div className="grid grid-cols-2 gap-1">
                    {(
                      [
                        { id: 'original', label: 'Aa' },
                        { id: 'uppercase', label: 'AA' },
                      ] as { id: SubtitleCaseMode; label: string }[]
                    ).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() =>
                          onUpdateSubtitlePrefs?.({ ...subtitlePrefs, caseMode: c.id })
                        }
                        className={`rounded-md border py-1 text-[11px] font-semibold cursor-pointer ${
                          subtitlePrefs.caseMode === c.id
                            ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200'
                            : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-[11px] text-zinc-400">Pop Animation</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSubtitlePrefs?.({
                        ...subtitlePrefs,
                        popAnimation: !subtitlePrefs.popAnimation,
                      })
                    }
                    className={`w-full rounded-md border py-1 text-[11px] font-semibold cursor-pointer ${
                      subtitlePrefs.popAnimation
                        ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {subtitlePrefs.popAnimation ? 'Pop Bounce: ON' : 'Static: OFF'}
                  </button>
                </div>
              </div>
            </div>

            {/* Position, Scale, Outline & Backdrop */}
            <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-3">
              <span className="block text-xs font-semibold text-white">
                Position &amp; Typography
              </span>
              <SliderRow
                label="Vertical Position (from Bottom)"
                value={subtitlePrefs.bottomPct}
                min={6}
                max={76}
                step={1}
                unit="%"
                onChange={(v) =>
                  onUpdateSubtitlePrefs?.({ ...subtitlePrefs, bottomPct: v })
                }
              />
              <SliderRow
                label="Font Size Scale"
                value={subtitlePrefs.fontScale}
                min={0.65}
                max={1.55}
                step={0.05}
                unit="x"
                onChange={(v) =>
                  onUpdateSubtitlePrefs?.({ ...subtitlePrefs, fontScale: v })
                }
              />
              <SliderRow
                label="Outline Stroke Width"
                value={subtitlePrefs.outlineWidth}
                min={0}
                max={14}
                step={0.5}
                unit="px"
                onChange={(v) =>
                  onUpdateSubtitlePrefs?.({ ...subtitlePrefs, outlineWidth: v })
                }
              />
              <SliderRow
                label="Background Box Opacity"
                value={subtitlePrefs.backdropOpacity * 100}
                min={0}
                max={85}
                step={5}
                unit="%"
                onChange={(v) =>
                  onUpdateSubtitlePrefs?.({ ...subtitlePrefs, backdropOpacity: v / 100 })
                }
              />
            </div>

            {/* Color Controls */}
            <div className="space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-900/45 p-3">
              <span className="block text-xs font-semibold text-white">
                Caption Colors
              </span>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-300">Main Text</span>
                <div className="flex items-center gap-1.5">
                  {['#ffffff', '#fef08a', '#67e8f9', '#e4e4e7'].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Set subtitle color ${hex}`}
                      onClick={() =>
                        onUpdateSubtitlePrefs?.({ ...subtitlePrefs, textColor: hex })
                      }
                      className={`h-5 w-5 rounded-md border cursor-pointer ${
                        subtitlePrefs.textColor.toLowerCase() === hex
                          ? 'border-emerald-400 ring-1 ring-emerald-400'
                          : 'border-zinc-700'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <input
                    type="color"
                    value={subtitlePrefs.textColor}
                    onChange={(e) =>
                      onUpdateSubtitlePrefs?.({ ...subtitlePrefs, textColor: e.target.value })
                    }
                    className="h-5 w-6 cursor-pointer rounded border border-zinc-700 bg-transparent p-0"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-300">Emphasis Word</span>
                <div className="flex items-center gap-1.5">
                  {['#ffffff', '#facc15', '#fb7185', '#34d399', '#38bdf8'].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Set emphasis color ${hex}`}
                      onClick={() =>
                        onUpdateSubtitlePrefs?.({ ...subtitlePrefs, emphasisColor: hex })
                      }
                      className={`h-5 w-5 rounded-md border cursor-pointer ${
                        subtitlePrefs.emphasisColor.toLowerCase() === hex
                          ? 'border-emerald-400 ring-1 ring-emerald-400'
                          : 'border-zinc-700'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <input
                    type="color"
                    value={subtitlePrefs.emphasisColor}
                    onChange={(e) =>
                      onUpdateSubtitlePrefs?.({
                        ...subtitlePrefs,
                        emphasisColor: e.target.value,
                      })
                    }
                    className="h-5 w-6 cursor-pointer rounded border border-zinc-700 bg-transparent p-0"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-zinc-300">Outline Color</span>
                <div className="flex items-center gap-1.5">
                  {['#09090b', '#0f172a', '#4c0519', '#27272a'].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Set outline color ${hex}`}
                      onClick={() =>
                        onUpdateSubtitlePrefs?.({ ...subtitlePrefs, outlineColor: hex })
                      }
                      className={`h-5 w-5 rounded-md border cursor-pointer ${
                        subtitlePrefs.outlineColor.toLowerCase() === hex
                          ? 'border-emerald-400 ring-1 ring-emerald-400'
                          : 'border-zinc-700'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <input
                    type="color"
                    value={subtitlePrefs.outlineColor}
                    onChange={(e) =>
                      onUpdateSubtitlePrefs?.({ ...subtitlePrefs, outlineColor: e.target.value })
                    }
                    className="h-5 w-6 cursor-pointer rounded border border-zinc-700 bg-transparent p-0"
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Footer Reset Actions */}
      <div className="flex items-center justify-between gap-2 border-t border-zinc-800 px-4 py-2.5">
        <button
          type="button"
          onClick={() => onResetScene(sceneId)}
          className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset Scene {sceneId}</span>
        </button>
        <button
          type="button"
          onClick={onResetAll}
          className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Reset All
        </button>
      </div>
    </aside>
  );
};
