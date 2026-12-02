import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Box,
  Check,
  ChevronDown,
  ChevronUp,
  Film,
  LayoutGrid,
  Layers,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Subtitles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { DirectorPanel } from './components/DirectorPanel';
import { ExportMp4Modal } from './components/ExportMp4Modal';
import { ShortStage, TelemetrySnapshot } from './components/ShortStage';
import { GalleryView } from './components/GalleryView';
import { AssetsLibraryView } from './components/AssetsLibraryView';
import { NewShortModal, NewShortPrefill } from './components/NewShortModal';
import {
  CameraSceneOverride,
  createEmptyOverrides,
  DirectorOverrides,
  EditableObjectId,
  LightingSceneOverride,
  ObjectTransformOverride,
  parseSettingsBundleJson,
  removeAndShiftPropOverrides,
  sanitizeSubtitlePreferences,
  saveAppPreferences,
  saveDirectorOverrides,
  saveSettingsCheckpoint,
  SubtitlePreferences,
} from './story/directorStore';
import {
  deleteProject,
  duplicateProject,
  initAndListProjects,
  parseImportedProjectBundle,
  resetPenicillinProject,
  saveProject,
  serializeProjectBundle,
} from './story/projectStore';
import { buildPenicillinBuiltinProject } from './story/assetCatalog';
import {
  AssetCatalogEntry,
  BgmPresetId,
  PropAssetId,
  SfxPresetId,
  ShortProject,
} from './story/studioTypes';
import { getBeatAtTime } from './three/cameraMath';
import { SfxEngine } from './audio/sfxStingers';

type StudioView = 'gallery' | 'assets' | 'editor';

function formatTime(sec: number, maxSec: number): string {
  const clamped = Math.max(0, Math.min(maxSec, sec));
  return `${clamped.toFixed(1)}s`;
}

export default function App() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const sfxRef = useRef<SfxEngine | null>(null);
  const currentTimeRef = useRef<number>(0);

  const [view, setView] = useState<StudioView>('gallery');
  const [projects, setProjects] = useState<ShortProject[]>(() => [buildPenicillinBuiltinProject()]);
  const [activeProjectId, setActiveProjectId] = useState<string>('penicillin-1928');
  const [newShortOpen, setNewShortOpen] = useState<boolean>(false);
  const [newShortPrefill, setNewShortPrefill] = useState<NewShortPrefill | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0],
    [projects, activeProjectId],
  );

  // Audio Object URL management for Blob voiceovers
  const resolvedAudioUrl = useMemo(() => {
    if (!activeProject) return '';
    if (activeProject.audioSource.kind === 'url') {
      return activeProject.audioSource.url;
    }
    return URL.createObjectURL(activeProject.audioSource.blob);
  }, [activeProject]);

  useEffect(() => {
    return () => {
      if (resolvedAudioUrl.startsWith('blob:')) {
        URL.revokeObjectURL(resolvedAudioUrl);
      }
    };
  }, [resolvedAudioUrl]);

  // Editor Playback & Inspector State
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(true);
  const [showSubtitles, setShowSubtitles] = useState<boolean>(
    activeProject.appPreferences.showSubtitles,
  );
  const [bloomEnabled, setBloomEnabled] = useState<boolean>(
    activeProject.appPreferences.bloomEnabled,
  );
  const [bloomStrength, setBloomStrength] = useState<number>(
    activeProject.appPreferences.bloomStrength,
  );
  const [showSafeGuides, setShowSafeGuides] = useState<boolean>(
    activeProject.appPreferences.showSafeGuides,
  );
  const [subtitlePrefs, setSubtitlePrefs] = useState<SubtitlePreferences>(() =>
    sanitizeSubtitlePreferences(activeProject.appPreferences.subtitleStyle),
  );
  const [directorOverrides, setDirectorOverrides] = useState<DirectorOverrides>(
    activeProject.directorOverrides,
  );
  const [showBreakdown, setShowBreakdown] = useState<boolean>(false);
  const [directorMode, setDirectorMode] = useState<boolean>(false);
  const [selectedObjectId, setSelectedObjectId] = useState<EditableObjectId | null>('scientist');
  const [editableCatalog, setEditableCatalog] = useState<{ id: string; label: string }[]>([]);
  const [gizmoMode, setGizmoMode] = useState<'translate' | 'rotate' | 'scale'>('translate');
  const [freeOrbit, setFreeOrbit] = useState<boolean>(false);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  const [justSavedHeader, setJustSavedHeader] = useState<boolean>(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(activeProject.updatedAt);

  const [currentTimeUi, setCurrentTimeUi] = useState<number>(0);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>({
    sceneId: activeProject.scenes[0]?.id ?? 1,
    sceneTitle: activeProject.scenes[0]?.title ?? '',
    mathFormula: activeProject.scenes[0]?.mathFormula ?? '',
    eqReadout: 'P(0.35, 2.35, 5.40) · FOV 44.0° · Roll +0.0°',
    lightingLabel: activeProject.scenes[0]?.lightingLabel ?? '',
  });

  // Load saved shorts from IndexedDB on startup
  useEffect(() => {
    let mounted = true;
    initAndListProjects()
      .then((list) => {
        if (!mounted || list.length === 0) return;
        setProjects(list);
        const pen = list.find((p) => p.id === 'penicillin-1928') ?? list[0];
        setActiveProjectId(pen.id);
        setDirectorOverrides(pen.directorOverrides);
        setShowSubtitles(pen.appPreferences.showSubtitles);
        setBloomEnabled(pen.appPreferences.bloomEnabled);
        setBloomStrength(pen.appPreferences.bloomStrength);
        setShowSafeGuides(pen.appPreferences.showSafeGuides);
        setSubtitlePrefs(sanitizeSubtitlePreferences(pen.appPreferences.subtitleStyle));
        setLastSavedAt(pen.updatedAt);
      })
      .catch(() => {
        // Fallback already seeded in state
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    sfxRef.current = new SfxEngine();
    return () => {
      sfxRef.current?.dispose();
    };
  }, []);

  // Debounced persist of active editor overrides & preferences to IndexedDB
  useEffect(() => {
    if (view !== 'editor' || !activeProject) return;
    const prefs = {
      showSubtitles,
      bloomEnabled,
      bloomStrength,
      showSafeGuides,
      subtitleStyle: subtitlePrefs,
    };
    if (activeProject.id === 'penicillin-1928') {
      saveDirectorOverrides(directorOverrides);
      saveAppPreferences(prefs);
    }

    const timer = window.setTimeout(() => {
      const updatedProj: ShortProject = {
        ...activeProject,
        directorOverrides,
        appPreferences: prefs,
      };
      void saveProject(updatedProj).then((saved) => {
        setProjects((prev) => prev.map((p) => (p.id === saved.id ? saved : p)));
      });
    }, 350);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    directorOverrides,
    showSubtitles,
    bloomEnabled,
    bloomStrength,
    showSafeGuides,
    subtitlePrefs,
    view,
  ]);

  const lastUiTimeRef = useRef<number>(-1);
  const lastUiSceneIdRef = useRef<number>(-1);
  const lastUiWordStartRef = useRef<number>(-1);

  const findWordAtTime = useCallback(
    (t: number) => {
      for (let i = 0; i < activeProject.wordTimings.length; i++) {
        const w = activeProject.wordTimings[i];
        if (t >= w.start && t < w.end) return w;
      }
      return null;
    },
    [activeProject.wordTimings],
  );

  // Stop BGM immediately if paused, muted, or outside editor
  useEffect(() => {
    if (view !== 'editor' || !isPlaying || isMuted) {
      sfxRef.current?.stopBgm();
    }
  }, [view, isPlaying, isMuted]);

  // Master 60fps clock loop (active while inside Studio Editor)
  useEffect(() => {
    if (view !== 'editor') return;
    let rafId = 0;
    let lastNow = performance.now();

    const tick = () => {
      const now = performance.now();
      const dt = Math.min(0.1, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;

      const audio = audioRef.current;
      const totalDuration = activeProject.durationSec;
      let nextTime = currentTimeRef.current;

      if (isPlaying) {
        if (audio && !isMuted && !audio.paused && !audio.ended) {
          nextTime = audio.currentTime;
        } else {
          nextTime += dt;
          if (nextTime >= totalDuration) {
            nextTime = 0;
            sfxRef.current?.reset();
            if (audio && !isMuted) {
              audio.currentTime = 0;
              void audio.play().catch(() => {});
            }
          }
        }
        currentTimeRef.current = nextTime;
        const activeScene = getBeatAtTime(activeProject.scenes, nextTime);
        const activeWord = findWordAtTime(nextTime);
        const lastSceneId = activeProject.scenes[activeProject.scenes.length - 1]?.id ?? -1;
        sfxRef.current?.syncPlayback({
          isPlaying,
          isMuted,
          currentTime: nextTime,
          scene: activeScene,
          bgmTrackId: activeProject.bgmTrackId ?? 'none',
          bgmVolume: activeProject.bgmVolume ?? 0.28,
          sfxVolume: activeProject.sfxVolume ?? 0.78,
          isPenicillin: activeProject.stageTheme === 'penicillin_lab',
          lastSceneId,
        });

        const wordStart = activeWord ? activeWord.start : -1;
        const sceneChanged = activeScene.id !== lastUiSceneIdRef.current;
        const wordChanged = wordStart !== lastUiWordStartRef.current;
        const coarseDue =
          Math.abs(nextTime - lastUiTimeRef.current) >= 0.1 ||
          nextTime < lastUiTimeRef.current;

        if (sceneChanged || wordChanged || coarseDue) {
          lastUiSceneIdRef.current = activeScene.id;
          lastUiWordStartRef.current = wordStart;
          lastUiTimeRef.current = nextTime;
          setCurrentTimeUi(nextTime);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    view,
    isPlaying,
    isMuted,
    activeProject.durationSec,
    activeProject.scenes,
    activeProject.bgmTrackId,
    activeProject.bgmVolume,
    activeProject.sfxVolume,
    activeProject.stageTheme,
    findWordAtTime,
  ]);

  const syncAudioToTime = useCallback(
    async (timeSec: number, shouldPlay: boolean, muted: boolean) => {
      const audio = audioRef.current;
      if (!audio) return;
      audio.muted = muted;
      if (Math.abs(audio.currentTime - timeSec) > 0.08) {
        audio.currentTime = timeSec;
      }
      if (shouldPlay && !muted) {
        try {
          await audio.play();
        } catch {
          // Browser autoplay policy fallback
        }
      } else {
        audio.pause();
      }
    },
    [],
  );

  const openProjectInEditor = useCallback(
    (proj: ShortProject, autoplay = true) => {
      setActiveProjectId(proj.id);
      setDirectorOverrides(proj.directorOverrides);
      setShowSubtitles(proj.appPreferences.showSubtitles);
      setBloomEnabled(proj.appPreferences.bloomEnabled);
      setBloomStrength(proj.appPreferences.bloomStrength);
      setShowSafeGuides(proj.appPreferences.showSafeGuides);
      setSubtitlePrefs(sanitizeSubtitlePreferences(proj.appPreferences.subtitleStyle));
      setLastSavedAt(proj.updatedAt);
      setDirectorMode(false);
      setShowBreakdown(false);
      setFreeOrbit(false);
      setSelectedObjectId('scientist');
      currentTimeRef.current = 0;
      setCurrentTimeUi(0);
      lastUiSceneIdRef.current = -1;
      lastUiWordStartRef.current = -1;
      sfxRef.current?.reset();
      setIsPlaying(autoplay);
      setView('editor');
      window.setTimeout(() => {
        void syncAudioToTime(0, autoplay, isMuted);
      }, 60);
    },
    [isMuted, syncAudioToTime],
  );

  const handleBackToGallery = useCallback(() => {
    setIsPlaying(false);
    void syncAudioToTime(currentTimeRef.current, false, true);
    setView('gallery');
  }, [syncAudioToTime]);

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      const next = !prev;
      void syncAudioToTime(currentTimeRef.current, next, isMuted);
      return next;
    });
  }, [isMuted, syncAudioToTime]);

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const nextMuted = !prev;
      if (!nextMuted && !isPlaying) {
        setIsPlaying(true);
        void syncAudioToTime(currentTimeRef.current, true, false);
      } else {
        void syncAudioToTime(currentTimeRef.current, isPlaying, nextMuted);
      }
      return nextMuted;
    });
  }, [isPlaying, syncAudioToTime]);

  const handleRestart = useCallback(() => {
    currentTimeRef.current = 0;
    setCurrentTimeUi(0);
    sfxRef.current?.reset();
    setIsPlaying(true);
    void syncAudioToTime(0, true, isMuted);
  }, [isMuted, syncAudioToTime]);

  const handleSeek = useCallback(
    (timeSec: number) => {
      const clamped = Math.max(0, Math.min(activeProject.durationSec - 0.05, timeSec));
      currentTimeRef.current = clamped;
      setCurrentTimeUi(clamped);
      sfxRef.current?.reset();
      void syncAudioToTime(clamped, isPlaying, isMuted);
    },
    [activeProject.durationSec, isPlaying, isMuted, syncAudioToTime],
  );

  const handleStageTap = useCallback(() => {
    if (directorMode) return;
    if (isMuted) {
      setIsMuted(false);
      setIsPlaying(true);
      void syncAudioToTime(currentTimeRef.current, true, false);
    } else {
      handleTogglePlay();
    }
  }, [directorMode, handleTogglePlay, isMuted, syncAudioToTime]);

  const handleToggleDirectorMode = useCallback(() => {
    setDirectorMode((prev) => {
      const next = !prev;
      if (next) {
        setShowBreakdown(false);
        setIsPlaying(false);
        void syncAudioToTime(currentTimeRef.current, false, isMuted);
      } else {
        setFreeOrbit(false);
      }
      return next;
    });
  }, [isMuted, syncAudioToTime]);

  const handleToggleBreakdown = useCallback(() => {
    setShowBreakdown((prev) => {
      const next = !prev;
      if (next) {
        setDirectorMode(false);
        setFreeOrbit(false);
      }
      return next;
    });
  }, []);

  const handleUpdateObjectOverride = useCallback(
    (sceneId: number, objId: EditableObjectId, next: ObjectTransformOverride) => {
      setDirectorOverrides((prev) => ({
        ...prev,
        objects: {
          ...prev.objects,
          [sceneId]: {
            ...(prev.objects[sceneId] ?? {}),
            [objId]: next,
          },
        },
      }));
    },
    [],
  );

  const handleApplyObjectToAllScenes = useCallback(
    (objId: EditableObjectId, next: ObjectTransformOverride) => {
      setDirectorOverrides((prev) => {
        const nextObjects = { ...prev.objects };
        for (const sc of activeProject.scenes) {
          nextObjects[sc.id] = {
            ...(nextObjects[sc.id] ?? {}),
            [objId]: next,
          };
        }
        return {
          ...prev,
          objects: nextObjects,
        };
      });
    },
    [activeProject.scenes],
  );

  const handleUpdateCameraOverride = useCallback(
    (sceneId: number, next: CameraSceneOverride) => {
      setDirectorOverrides((prev) => ({
        ...prev,
        cameras: {
          ...prev.cameras,
          [sceneId]: next,
        },
      }));
    },
    [],
  );

  const handleUpdateLightingOverride = useCallback(
    (sceneId: number, next: LightingSceneOverride) => {
      setDirectorOverrides((prev) => ({
        ...prev,
        lights: {
          ...prev.lights,
          [sceneId]: next,
        },
      }));
    },
    [],
  );

  const handleResetScene = useCallback((sceneId: number) => {
    setDirectorOverrides((prev) => {
      const nextObjects = { ...prev.objects };
      const nextCameras = { ...prev.cameras };
      const nextLights = { ...prev.lights };
      delete nextObjects[sceneId];
      delete nextCameras[sceneId];
      delete nextLights[sceneId];
      return {
        objects: nextObjects,
        cameras: nextCameras,
        lights: nextLights,
      };
    });
  }, []);

  const handleResetAll = useCallback(() => {
    setDirectorOverrides(createEmptyOverrides());
  }, []);

  const updateActiveProjectAudio = useCallback(
    (updater: (prev: ShortProject) => ShortProject) => {
      setProjects((prevList) =>
        prevList.map((p) => {
          if (p.id !== activeProject.id) return p;
          const next = updater(p);
          void saveProject(next);
          return next;
        }),
      );
    },
    [activeProject.id],
  );

  const handleChangeBgmTrack = useCallback(
    (bgmTrackId: BgmPresetId) => {
      updateActiveProjectAudio((p) => ({ ...p, bgmTrackId }));
    },
    [updateActiveProjectAudio],
  );

  const handleChangeBgmVolume = useCallback(
    (bgmVolume: number) => {
      updateActiveProjectAudio((p) => ({ ...p, bgmVolume }));
    },
    [updateActiveProjectAudio],
  );

  const handleChangeSfxVolume = useCallback(
    (sfxVolume: number) => {
      updateActiveProjectAudio((p) => ({ ...p, sfxVolume }));
    },
    [updateActiveProjectAudio],
  );

  const handleChangeSceneSfx = useCallback(
    (sceneId: number, sfxId: SfxPresetId) => {
      updateActiveProjectAudio((p) => ({
        ...p,
        scenes: p.scenes.map((sc) => (sc.id === sceneId ? { ...sc, sfxId } : sc)),
      }));
    },
    [updateActiveProjectAudio],
  );

  const handleChangeSceneImpactSfx = useCallback(
    (sceneId: number, impactSfxId: SfxPresetId) => {
      updateActiveProjectAudio((p) => ({
        ...p,
        scenes: p.scenes.map((sc) => (sc.id === sceneId ? { ...sc, impactSfxId } : sc)),
      }));
    },
    [updateActiveProjectAudio],
  );

  const handlePreviewSfx = useCallback(
    (sfxId: SfxPresetId) => {
      sfxRef.current?.triggerSfx(sfxId, activeProject.sfxVolume ?? 0.78);
    },
    [activeProject.sfxVolume],
  );

  const handleChangeRigVersion = useCallback(
    (rigVersion: 'v1' | 'v2') => {
      updateActiveProjectAudio((p) => ({ ...p, rigVersion }));
    },
    [updateActiveProjectAudio],
  );

  const handleAddPropAsset = useCallback(
    (propId: PropAssetId) => {
      const nextIdx = activeProject.propIds.length + 1;
      setProjects((prevList) =>
        prevList.map((p) => {
          if (p.id !== activeProject.id) return p;
          const nextProps = [...p.propIds, propId];
          const next = { ...p, propIds: nextProps };
          void saveProject(next);
          return next;
        }),
      );
      setSelectedObjectId(`prop_${nextIdx}`);
    },
    [activeProject.id, activeProject.propIds.length],
  );

  const handleRemovePropAsset = useCallback(
    (objectId: EditableObjectId) => {
      if (!objectId.startsWith('prop_')) return;
      const idx = Number(objectId.slice(5));
      if (!Number.isInteger(idx) || idx < 1) return;

      const shiftedOverrides = removeAndShiftPropOverrides(directorOverrides, idx);
      setDirectorOverrides(shiftedOverrides);

      setProjects((prevList) =>
        prevList.map((p) => {
          if (p.id !== activeProject.id) return p;
          const nextProps = p.propIds.filter((_, i) => i !== idx - 1);
          const next = { ...p, propIds: nextProps, directorOverrides: shiftedOverrides };
          void saveProject(next);
          return next;
        }),
      );
      setSelectedObjectId((prevSel) => {
        if (!prevSel) return null;
        if (prevSel === objectId) return null;
        if (prevSel.startsWith('prop_')) {
          const selIdx = Number(prevSel.slice(5));
          if (Number.isInteger(selIdx) && selIdx > idx) {
            return `prop_${selIdx - 1}`;
          }
        }
        return prevSel;
      });
    },
    [activeProject.id, directorOverrides],
  );

  const handleSaveSettings = useCallback(async () => {
    const prefs = {
      showSubtitles,
      bloomEnabled,
      bloomStrength,
      showSafeGuides,
      subtitleStyle: subtitlePrefs,
    };
    if (activeProject.id === 'penicillin-1928') {
      saveSettingsCheckpoint(directorOverrides, prefs);
    }
    const saved = await saveProject({
      ...activeProject,
      directorOverrides,
      appPreferences: prefs,
    });
    setProjects((prev) => prev.map((p) => (p.id === saved.id ? saved : p)));
    setLastSavedAt(saved.updatedAt);
    setJustSavedHeader(true);
    window.setTimeout(() => setJustSavedHeader(false), 1800);
  }, [
    activeProject,
    bloomEnabled,
    bloomStrength,
    directorOverrides,
    showSafeGuides,
    showSubtitles,
    subtitlePrefs,
  ]);

  const handleRestoreCheckpoint = useCallback(async () => {
    const savedProj = projects.find((p) => p.id === activeProject.id);
    if (!savedProj) return;
    setDirectorOverrides(savedProj.directorOverrides);
    setShowSubtitles(savedProj.appPreferences.showSubtitles);
    setBloomEnabled(savedProj.appPreferences.bloomEnabled);
    setBloomStrength(savedProj.appPreferences.bloomStrength);
    setShowSafeGuides(savedProj.appPreferences.showSafeGuides);
    setSubtitlePrefs(sanitizeSubtitlePreferences(savedProj.appPreferences.subtitleStyle));
  }, [activeProject.id, projects]);

  const handleExportSettingsFile = useCallback(() => {
    const bundle = {
      version: 1,
      savedAt: new Date().toISOString(),
      overrides: directorOverrides,
      preferences: {
        showSubtitles,
        bloomEnabled,
        bloomStrength,
        showSafeGuides,
        subtitleStyle: subtitlePrefs,
      },
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeProject.id}-settings.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [
    activeProject.id,
    bloomEnabled,
    bloomStrength,
    directorOverrides,
    showSafeGuides,
    showSubtitles,
    subtitlePrefs,
  ]);

  const handleImportSettingsFile = useCallback(async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseSettingsBundleJson(text);
      if (!parsed) return;
      setDirectorOverrides(parsed.overrides);
      setShowSubtitles(parsed.preferences.showSubtitles);
      setBloomEnabled(parsed.preferences.bloomEnabled);
      setBloomStrength(parsed.preferences.bloomStrength);
      setShowSafeGuides(parsed.preferences.showSafeGuides);
      setSubtitlePrefs(sanitizeSubtitlePreferences(parsed.preferences.subtitleStyle));
    } catch {
      // Ignore malformed preset file
    }
  }, []);

  const handleOpenExportMp4 = useCallback(() => {
    setIsPlaying(false);
    void syncAudioToTime(currentTimeRef.current, false, isMuted);
    setExportModalOpen(true);
  }, [isMuted, syncAudioToTime]);

  const handleCaptureThumbnail = useCallback(async (projectId: string, dataUrl: string) => {
    setProjects((prev) => {
      const target = prev.find((p) => p.id === projectId);
      if (!target || target.thumbnailDataUrl) return prev;
      const updated = { ...target, thumbnailDataUrl: dataUrl };
      void saveProject(updated);
      return prev.map((p) => (p.id === projectId ? updated : p));
    });
  }, []);

  // Gallery & Library Handlers
  const handleDuplicateProject = useCallback(async (id: string) => {
    const copy = await duplicateProject(id);
    if (copy) {
      setProjects((prev) => [prev[0], copy, ...prev.slice(1)]);
    }
  }, []);

  const handleDeleteProject = useCallback(
    async (id: string) => {
      await deleteProject(id);
      setProjects((prev) => prev.filter((p) => p.id !== id));
      if (activeProjectId === id) {
        setActiveProjectId('penicillin-1928');
      }
    },
    [activeProjectId],
  );

  const handleResetBuiltinProject = useCallback(async () => {
    const fresh = await resetPenicillinProject();
    setProjects((prev) => prev.map((p) => (p.id === fresh.id ? fresh : p)));
    if (activeProjectId === fresh.id) {
      setDirectorOverrides(fresh.directorOverrides);
      setShowSubtitles(fresh.appPreferences.showSubtitles);
      setBloomEnabled(fresh.appPreferences.bloomEnabled);
      setBloomStrength(fresh.appPreferences.bloomStrength);
      setShowSafeGuides(fresh.appPreferences.showSafeGuides);
      setSubtitlePrefs(sanitizeSubtitlePreferences(fresh.appPreferences.subtitleStyle));
    }
  }, [activeProjectId]);

  const handleExportProjectJson = useCallback(async (proj: ShortProject) => {
    const json = await serializeProjectBundle(proj);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${proj.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'short'}.shorts.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, []);

  const handleImportProjectFile = useCallback(
    async (file: File) => {
      setImportError(null);
      try {
        const text = await file.text();
        const imported = parseImportedProjectBundle(text);
        if (!imported) {
          setImportError('Unrecognized project JSON format.');
          return;
        }
        const saved = await saveProject(imported);
        setProjects((prev) => [prev[0], saved, ...prev.slice(1)]);
        openProjectInEditor(saved, false);
      } catch {
        setImportError('Failed to import project file.');
      }
    },
    [openProjectInEditor],
  );

  const handleProjectCreated = useCallback(
    async (newProj: ShortProject) => {
      const saved = await saveProject(newProj);
      setProjects((prev) => [prev[0], saved, ...prev.slice(1)]);
      setNewShortOpen(false);
      setNewShortPrefill(null);
      setIsMuted(false);
      openProjectInEditor(saved, true);
    },
    [openProjectInEditor],
  );

  const handleUseAsset = useCallback((asset: AssetCatalogEntry) => {
    const prefill: NewShortPrefill = {};
    if (asset.stageThemeId) prefill.stageTheme = asset.stageThemeId;
    if (asset.propId) prefill.propIds = [asset.propId];
    if (asset.characterPreset) prefill.characterPresetId = asset.characterPreset.id;
    if (asset.cameraPresetId) prefill.cameraPreset = asset.cameraPresetId;
    if (asset.animationSet) {
      prefill.stageTheme = 'gym';
      prefill.characterPresetId = asset.animationSet.characterPresetId;
      prefill.propIds = ['treadmill', 'weight_bench', 'dumbbell_rack'];
    }
    if (asset.audioAsset) {
      if (asset.audioAsset.bgmId) prefill.bgmTrackId = asset.audioAsset.bgmId;
      if (asset.audioAsset.sfxId) {
        prefill.sfxId = asset.audioAsset.sfxId;
        prefill.bgmTrackId = 'bgm_dark_tension';
      }
    }
    setNewShortPrefill(prefill);
    setNewShortOpen(true);
  }, []);

  const currentScene = getBeatAtTime(activeProject.scenes, currentTimeUi);
  const progressPct = Math.min(100, (currentTimeUi / Math.max(0.1, activeProject.durationSec)) * 100);

  // Merge runtime overrides into project snapshot passed to ShortStage & ExportMp4Modal
  const liveEditorProject = useMemo<ShortProject>(
    () => ({
      ...activeProject,
      directorOverrides,
      appPreferences: {
        showSubtitles,
        bloomEnabled,
        bloomStrength,
        showSafeGuides,
        subtitleStyle: subtitlePrefs,
      },
    }),
    [
      activeProject,
      directorOverrides,
      showSubtitles,
      bloomEnabled,
      bloomStrength,
      showSafeGuides,
      subtitlePrefs,
    ],
  );

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#0b0d12] text-zinc-100">
      <audio
        ref={audioRef}
        src={resolvedAudioUrl}
        preload="auto"
        onEnded={() => {
          currentTimeRef.current = 0;
          setCurrentTimeUi(0);
          sfxRef.current?.reset();
          if (audioRef.current && !isMuted && isPlaying && view === 'editor') {
            audioRef.current.currentTime = 0;
            void audioRef.current.play().catch(() => {});
          }
        }}
      />

      {/* Clean 3-Zone Top Header */}
      <header className="z-20 flex w-full shrink-0 items-center justify-between gap-6 border-b border-zinc-800/90 bg-[#0d1018] px-5 py-3">
        {/* Zone 1: Brand / Editor Breadcrumb */}
        <div className="flex items-center gap-3 min-w-0">
          {view === 'editor' ? (
            <>
              <button
                type="button"
                onClick={handleBackToGallery}
                className="flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:border-zinc-600 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Gallery</span>
              </button>
              <div className="min-w-0">
                <h1 className="font-display text-sm font-bold tracking-tight text-white truncate">
                  {activeProject.title}
                </h1>
                <p className="hidden sm:block font-mono-tabular text-[11px] text-zinc-400 truncate">
                  {activeProject.scenes.length} Scenes · {activeProject.durationSec.toFixed(1)}s · {activeProject.language}
                </p>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-3">
              <h1 className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0">
                Shorts Studio
              </h1>
              <span className="hidden sm:inline text-xs text-zinc-400 whitespace-nowrap">
                9:16 2.5D Cartoon Creator
              </span>
            </div>
          )}
        </div>

        {/* Zone 2: Primary Navigation or Editor Tools */}
        {view !== 'editor' ? (
          <nav className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setView('gallery')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'gallery'
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Gallery</span>
            </button>
            <button
              type="button"
              onClick={() => setView('assets')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'assets'
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
              }`}
            >
              <Box className="h-3.5 w-3.5" />
              <span>Assets Library</span>
            </button>
          </nav>
        ) : (
          <div className="flex items-center gap-2 overflow-x-auto">
            <button
              type="button"
              onClick={handleSaveSettings}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-500 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              {justSavedHeader ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              <span>{justSavedHeader ? 'Saved' : 'Save Settings'}</span>
            </button>
            <button
              type="button"
              onClick={handleToggleDirectorMode}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                directorMode
                  ? 'border-emerald-500/70 bg-emerald-500/15 text-emerald-200'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:text-white'
              }`}
            >
              <Sliders className="h-3.5 w-3.5" />
              <span>Director Mode</span>
            </button>
            <button
              type="button"
              onClick={handleToggleBreakdown}
              className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showBreakdown
                  ? 'border-zinc-500 bg-zinc-800 text-white'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:text-white'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Breakdown</span>
            </button>
          </div>
        )}

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center gap-2 shrink-0">
          {view === 'editor' ? (
            <>
              {isMuted && (
                <button
                  type="button"
                  onClick={handleToggleMute}
                  className="hidden sm:flex items-center gap-1.5 rounded-lg border border-emerald-500/50 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>Unmute</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleOpenExportMp4}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Film className="h-3.5 w-3.5" />
                <span>Export MP4</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setNewShortPrefill(null);
                setNewShortOpen(true);
              }}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-emerald-400 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Short</span>
            </button>
          )}
        </div>
      </header>

      {importError && view === 'gallery' && (
        <div className="mx-auto mt-3 w-full max-w-6xl px-5">
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
            {importError}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      {view === 'gallery' && (
        <main className="min-h-0 flex-1 overflow-hidden">
          <GalleryView
            projects={projects}
            onOpenProject={(p) => openProjectInEditor(p, true)}
            onNewShort={() => {
              setNewShortPrefill(null);
              setNewShortOpen(true);
            }}
            onDuplicateProject={handleDuplicateProject}
            onDeleteProject={handleDeleteProject}
            onResetBuiltinProject={handleResetBuiltinProject}
            onExportProjectJson={handleExportProjectJson}
            onImportProjectFile={handleImportProjectFile}
          />
        </main>
      )}

      {view === 'assets' && (
        <main className="min-h-0 flex-1 overflow-hidden">
          <AssetsLibraryView onUseAsset={handleUseAsset} />
        </main>
      )}

      {view === 'editor' && (
        <>
          <main className="relative flex min-h-0 w-full flex-1 items-center justify-center gap-6 px-4 pt-3 pb-20">
            <div
              onClick={handleStageTap}
              title={
                directorMode
                  ? 'Click objects to select & drag gizmo, or toggle Free 360° Orbit'
                  : isMuted
                    ? 'Tap to play with voiceover'
                    : 'Tap to play / pause'
              }
              className={`relative h-full max-h-[calc(100vh-154px)] aspect-[9/16] select-none ${
                directorMode ? 'cursor-crosshair' : 'cursor-pointer'
              }`}
            >
              <ShortStage
                project={liveEditorProject}
                currentTimeRef={currentTimeRef}
                isPlaying={isPlaying}
                showSubtitles={showSubtitles}
                subtitlePrefs={subtitlePrefs}
                bloomEnabled={bloomEnabled}
                bloomStrength={bloomStrength}
                currentTimeUi={currentTimeUi}
                directorMode={directorMode}
                directorOverrides={directorOverrides}
                selectedObjectId={selectedObjectId}
                gizmoMode={gizmoMode}
                freeOrbit={freeOrbit}
                showSafeGuides={showSafeGuides}
                onSelectObject={setSelectedObjectId}
                onUpdateObjectOverride={handleUpdateObjectOverride}
                onChangeGizmoMode={setGizmoMode}
                onTelemetry={setTelemetry}
                onEditableCatalog={setEditableCatalog}
                onCaptureThumbnail={handleCaptureThumbnail}
              />

              <div className="pointer-events-none absolute top-3 left-3 right-3 flex items-center justify-between text-[11px] font-medium text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                <span className="truncate">{currentScene.title}</span>
                <span className="font-mono-tabular shrink-0">
                  {formatTime(currentTimeUi, activeProject.durationSec)}
                </span>
              </div>
            </div>

            {/* Scene Breakdown Side Drawer */}
            {showBreakdown && (
              <aside className="hidden md:flex h-full max-h-[calc(100vh-154px)] w-[380px] flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#12151e]">
                <div className="border-b border-zinc-800 px-4 py-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-sm font-bold text-white">
                      Scene Breakdown &amp; Camera Math
                    </h2>
                    <span className="font-mono-tabular text-xs text-zinc-400">
                      {activeProject.scenes.length} Beats · {activeProject.durationSec.toFixed(1)}s
                    </span>
                  </div>
                  <p className="mt-1 font-mono-tabular text-[11px] text-emerald-400 truncate">
                    {telemetry.eqReadout}
                  </p>
                  <p className="mt-0.5 text-[11px] text-zinc-400 truncate">
                    {telemetry.lightingLabel}
                  </p>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-zinc-800/80">
                  {activeProject.scenes.map((sc) => {
                    const active = sc.id === currentScene.id;
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        onClick={() => handleSeek(sc.start + 0.02)}
                        className={`w-full px-4 py-3 text-left transition-colors cursor-pointer ${
                          active ? 'bg-zinc-800/85' : 'hover:bg-zinc-900/70'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-xs font-semibold ${
                              active ? 'text-emerald-400' : 'text-zinc-200'
                            }`}
                          >
                            {sc.title}
                          </span>
                          <span className="font-mono-tabular text-[11px] text-zinc-500 shrink-0">
                            {sc.start.toFixed(1)}s – {sc.end.toFixed(1)}s
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-zinc-300">
                          {sc.phrase}
                        </p>
                        <div className="mt-1.5 font-mono-tabular text-[10px] text-zinc-400">
                          {sc.cameraMove}
                        </div>
                        <div className="mt-0.5 font-mono-tabular text-[10px] text-cyan-400/90 truncate">
                          {sc.mathFormula}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </aside>
            )}

            {/* Director Mode Side Drawer (Desktop) */}
            {directorMode && (
              <div className="hidden md:flex h-full max-h-[calc(100vh-154px)]">
                <DirectorPanel
                  sceneId={currentScene.id}
                  sceneTitle={currentScene.title}
                  sceneCount={activeProject.scenes.length}
                  objectEntries={editableCatalog}
                  overrides={directorOverrides}
                  selectedObjectId={selectedObjectId}
                  gizmoMode={gizmoMode}
                  freeOrbit={freeOrbit}
                  showSafeGuides={showSafeGuides}
                  onSelectObject={setSelectedObjectId}
                  onChangeGizmoMode={setGizmoMode}
                  onToggleFreeOrbit={() => setFreeOrbit((v) => !v)}
                  onToggleSafeGuides={() => setShowSafeGuides((v) => !v)}
                  onUpdateObjectOverride={handleUpdateObjectOverride}
                  onApplyObjectToAllScenes={handleApplyObjectToAllScenes}
                  onUpdateCameraOverride={handleUpdateCameraOverride}
                  onUpdateLightingOverride={handleUpdateLightingOverride}
                  onSaveSettings={handleSaveSettings}
                  onRestoreCheckpoint={handleRestoreCheckpoint}
                  hasSavedCheckpoint={Boolean(lastSavedAt)}
                  lastSavedAt={lastSavedAt}
                  onExportSettingsFile={handleExportSettingsFile}
                  onImportSettingsFile={handleImportSettingsFile}
                  bloomEnabled={bloomEnabled}
                  bloomStrength={bloomStrength}
                  onToggleBloom={() => setBloomEnabled((v) => !v)}
                  onChangeBloomStrength={setBloomStrength}
                  bgmTrackId={activeProject.bgmTrackId ?? 'none'}
                  bgmVolume={activeProject.bgmVolume ?? 0.28}
                  sfxVolume={activeProject.sfxVolume ?? 0.78}
                  sceneSfxId={currentScene.sfxId ?? 'none'}
                  sceneImpactSfxId={currentScene.impactSfxId ?? 'none'}
                  hasSceneImpact={currentScene.impactAt !== undefined}
                  onChangeBgmTrack={handleChangeBgmTrack}
                  onChangeBgmVolume={handleChangeBgmVolume}
                  onChangeSfxVolume={handleChangeSfxVolume}
                  onChangeSceneSfx={handleChangeSceneSfx}
                  onChangeSceneImpactSfx={handleChangeSceneImpactSfx}
                  onPreviewSfx={handlePreviewSfx}
                  showSubtitles={showSubtitles}
                  onToggleSubtitles={() => setShowSubtitles((v) => !v)}
                  subtitlePrefs={subtitlePrefs}
                  onUpdateSubtitlePrefs={setSubtitlePrefs}
                  rigVersion={activeProject.rigVersion ?? 'v2'}
                  onChangeRigVersion={handleChangeRigVersion}
                  onAddPropAsset={handleAddPropAsset}
                  onRemovePropAsset={handleRemovePropAsset}
                  onResetScene={handleResetScene}
                  onResetAll={handleResetAll}
                />
              </div>
            )}
          </main>

          {/* Mobile Drawer Overlay for Director Mode */}
          {directorMode && (
            <div className="md:hidden fixed inset-x-3 bottom-24 z-30 h-[52vh] shadow-2xl">
              <DirectorPanel
                sceneId={currentScene.id}
                sceneTitle={currentScene.title}
                sceneCount={activeProject.scenes.length}
                objectEntries={editableCatalog}
                overrides={directorOverrides}
                selectedObjectId={selectedObjectId}
                gizmoMode={gizmoMode}
                freeOrbit={freeOrbit}
                showSafeGuides={showSafeGuides}
                onSelectObject={setSelectedObjectId}
                onChangeGizmoMode={setGizmoMode}
                onToggleFreeOrbit={() => setFreeOrbit((v) => !v)}
                onToggleSafeGuides={() => setShowSafeGuides((v) => !v)}
                onUpdateObjectOverride={handleUpdateObjectOverride}
                onApplyObjectToAllScenes={handleApplyObjectToAllScenes}
                onUpdateCameraOverride={handleUpdateCameraOverride}
                onUpdateLightingOverride={handleUpdateLightingOverride}
                onSaveSettings={handleSaveSettings}
                onRestoreCheckpoint={handleRestoreCheckpoint}
                hasSavedCheckpoint={Boolean(lastSavedAt)}
                lastSavedAt={lastSavedAt}
                onExportSettingsFile={handleExportSettingsFile}
                onImportSettingsFile={handleImportSettingsFile}
                bloomEnabled={bloomEnabled}
                bloomStrength={bloomStrength}
                onToggleBloom={() => setBloomEnabled((v) => !v)}
                onChangeBloomStrength={setBloomStrength}
                bgmTrackId={activeProject.bgmTrackId ?? 'none'}
                bgmVolume={activeProject.bgmVolume ?? 0.28}
                sfxVolume={activeProject.sfxVolume ?? 0.78}
                sceneSfxId={currentScene.sfxId ?? 'none'}
                sceneImpactSfxId={currentScene.impactSfxId ?? 'none'}
                hasSceneImpact={currentScene.impactAt !== undefined}
                onChangeBgmTrack={handleChangeBgmTrack}
                onChangeBgmVolume={handleChangeBgmVolume}
                onChangeSfxVolume={handleChangeSfxVolume}
                onChangeSceneSfx={handleChangeSceneSfx}
                onChangeSceneImpactSfx={handleChangeSceneImpactSfx}
                onPreviewSfx={handlePreviewSfx}
                showSubtitles={showSubtitles}
                onToggleSubtitles={() => setShowSubtitles((v) => !v)}
                subtitlePrefs={subtitlePrefs}
                onUpdateSubtitlePrefs={setSubtitlePrefs}
                rigVersion={activeProject.rigVersion ?? 'v2'}
                onChangeRigVersion={handleChangeRigVersion}
                onAddPropAsset={handleAddPropAsset}
                onRemovePropAsset={handleRemovePropAsset}
                onResetScene={handleResetScene}
                onResetAll={handleResetAll}
              />
            </div>
          )}

          {/* Mobile Drawer Overlay for Scene Breakdown */}
          {showBreakdown && (
            <div className="md:hidden fixed inset-x-3 bottom-24 z-30 max-h-[55vh] overflow-y-auto rounded-2xl border border-zinc-800 bg-[#12151e] p-3 shadow-2xl">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-display text-xs font-bold text-white">
                  Scene Breakdown
                </span>
                <button
                  type="button"
                  onClick={() => setShowBreakdown(false)}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  Close
                </button>
              </div>
              <div className="space-y-2">
                {activeProject.scenes.map((sc) => {
                  const active = sc.id === currentScene.id;
                  return (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => {
                        handleSeek(sc.start + 0.02);
                        setShowBreakdown(false);
                      }}
                      className={`w-full rounded-lg p-2.5 text-left ${
                        active ? 'bg-zinc-800' : 'bg-zinc-900/60'
                      }`}
                    >
                      <div className="flex justify-between text-xs font-semibold text-white">
                        <span>{sc.title}</span>
                        <span className="font-mono-tabular text-zinc-400">
                          {sc.start.toFixed(1)}s
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-zinc-300">{sc.phrase}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Bottom Control Dock */}
          <div className="fixed bottom-3 left-1/2 z-30 w-[min(760px,95vw)] -translate-x-1/2">
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setDockCollapsed((v) => !v)}
                className="flex items-center gap-1 rounded-t-lg border border-b-0 border-zinc-800 bg-[#141822] px-3 py-1 text-[11px] font-medium text-zinc-400 hover:text-white cursor-pointer"
              >
                {dockCollapsed ? (
                  <>
                    <ChevronUp className="h-3 w-3" />
                    <span>Show Controls</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-3 w-3" />
                    <span>Hide Controls</span>
                  </>
                )}
              </button>
            </div>

            {!dockCollapsed && (
              <div className="rounded-xl border border-zinc-800 bg-[#141822]/95 px-3.5 py-2.5 shadow-2xl">
                <div className="mb-2 flex items-center gap-3">
                  <span className="font-mono-tabular w-11 text-[11px] text-zinc-400 shrink-0">
                    {formatTime(currentTimeUi, activeProject.durationSec)}
                  </span>
                  <div className="relative flex-1 flex items-center">
                    <input
                      type="range"
                      min={0}
                      max={activeProject.durationSec}
                      step={0.05}
                      value={currentTimeUi}
                      onChange={(e) => handleSeek(parseFloat(e.target.value))}
                      aria-label="Timeline scrubber"
                      className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-zinc-800 accent-emerald-400"
                      style={{
                        background: `linear-gradient(to right, #10b981 ${progressPct}%, #27272a ${progressPct}%)`,
                      }}
                    />
                  </div>
                  <span className="font-mono-tabular w-11 text-right text-[11px] text-zinc-400 shrink-0">
                    {formatTime(activeProject.durationSec, activeProject.durationSec)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleTogglePlay}
                      className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isPlaying ? (
                        <>
                          <Pause className="h-3.5 w-3.5" />
                          <span>Pause</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5" />
                          <span>Play</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleRestart}
                      title="Restart from beginning"
                      className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Restart</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleToggleMute}
                      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        !isMuted
                          ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                          : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:text-white'
                      }`}
                    >
                      {isMuted ? (
                        <>
                          <VolumeX className="h-3.5 w-3.5" />
                          <span>Muted</span>
                        </>
                      ) : (
                        <>
                          <Volume2 className="h-3.5 w-3.5" />
                          <span>Voice On</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowSubtitles((v) => !v)}
                      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        showSubtitles
                          ? 'border-white/50 bg-white/15 text-white'
                          : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Subtitles className="h-3.5 w-3.5" />
                      <span>Subtitles: {showSubtitles ? 'ON' : 'OFF'}</span>
                    </button>

                    <div className="flex items-center gap-1.5 rounded-lg border border-zinc-700/80 bg-zinc-900/90 px-2 py-1">
                      <button
                        type="button"
                        onClick={() => setBloomEnabled((v) => !v)}
                        className={`flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          bloomEnabled
                            ? 'bg-amber-400/15 text-amber-200'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>Bloom: {bloomEnabled ? 'ON' : 'OFF'}</span>
                      </button>
                      {bloomEnabled && (
                        <div className="flex items-center gap-1.5 pl-1 border-l border-zinc-700">
                          <input
                            type="range"
                            min={0}
                            max={1.5}
                            step={0.02}
                            value={bloomStrength}
                            onChange={(e) => setBloomStrength(parseFloat(e.target.value))}
                            aria-label="Bloom strength"
                            title={`Bloom strength: ${bloomStrength.toFixed(2)}`}
                            className="h-1.5 w-16 sm:w-20 cursor-pointer appearance-none rounded-full bg-zinc-800 accent-amber-400"
                          />
                          <span className="font-mono-tabular text-[11px] text-amber-200/90 w-8 text-right">
                            {bloomStrength.toFixed(2)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Export MP4 Modal */}
          <ExportMp4Modal
            open={exportModalOpen}
            onClose={() => setExportModalOpen(false)}
            project={liveEditorProject}
            showSubtitles={showSubtitles}
            bloomEnabled={bloomEnabled}
            bloomStrength={bloomStrength}
            directorOverrides={directorOverrides}
          />
        </>
      )}

      {/* AI New Short Generator Modal */}
      <NewShortModal
        open={newShortOpen}
        prefill={newShortPrefill}
        onClose={() => setNewShortOpen(false)}
        onProjectCreated={handleProjectCreated}
      />
    </div>
  );
}
