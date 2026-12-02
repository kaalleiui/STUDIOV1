import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { evaluateCameraForProject, getBeatAtTime } from '../three/cameraMath';
import { buildPenicillinWorld, WorldHandles } from '../three/worldBuilder';
import { buildModularWorld } from '../three/modularWorldBuilder';
import { ReflectiveMirrorUniforms, updateOutlineViewportResolution } from '../three/shaders';
import { WordTiming } from '../story/penicillinData';
import {
  DEFAULT_SUBTITLE_PREFERENCES,
  DirectorOverrides,
  EDITABLE_OBJECT_LABELS,
  EditableObjectId,
  ObjectTransformOverride,
  SubtitlePreferences,
} from '../story/directorStore';
import { getActiveSubtitleCue } from '../story/subtitleUtils';
import { ShortProject } from '../story/studioTypes';

export interface TelemetrySnapshot {
  sceneId: number;
  sceneTitle: string;
  mathFormula: string;
  eqReadout: string;
  lightingLabel: string;
}

interface ShortStageProps {
  project: ShortProject;
  currentTimeRef: React.MutableRefObject<number>;
  isPlaying: boolean;
  showSubtitles: boolean;
  subtitlePrefs?: SubtitlePreferences;
  bloomEnabled: boolean;
  bloomStrength: number;
  currentTimeUi: number;
  directorMode: boolean;
  directorOverrides: DirectorOverrides;
  selectedObjectId: EditableObjectId | null;
  gizmoMode: 'translate' | 'rotate' | 'scale';
  freeOrbit: boolean;
  showSafeGuides: boolean;
  onSelectObject?: (id: EditableObjectId | null) => void;
  onUpdateObjectOverride?: (
    sceneId: number,
    objId: EditableObjectId,
    next: ObjectTransformOverride,
  ) => void;
  onChangeGizmoMode?: (mode: 'translate' | 'rotate' | 'scale') => void;
  onTelemetry?: (snap: TelemetrySnapshot) => void;
  onEditableCatalog?: (entries: { id: string; label: string }[]) => void;
  onCaptureThumbnail?: (projectId: string, dataUrl: string) => void;
}

const _lookMat = new THREE.Matrix4();
const _targetQuat = new THREE.Quaternion();
const _rollQuat = new THREE.Quaternion();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _upVec = new THREE.Vector3(0, 1, 0);

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function findWordAtTime(timings: WordTiming[], t: number): WordTiming | null {
  for (let i = 0; i < timings.length; i++) {
    const w = timings[i];
    if (t >= w.start && t < w.end) return w;
  }
  return null;
}

export const ShortStage: React.FC<ShortStageProps> = ({
  project,
  currentTimeRef,
  isPlaying,
  showSubtitles,
  subtitlePrefs,
  bloomEnabled,
  bloomStrength,
  currentTimeUi,
  directorMode,
  directorOverrides,
  selectedObjectId,
  gizmoMode,
  freeOrbit,
  showSafeGuides,
  onSelectObject,
  onUpdateObjectOverride,
  onChangeGizmoMode,
  onTelemetry,
  onEditableCatalog,
  onCaptureThumbnail,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const projectRef = useRef(project);
  const bloomEnabledRef = useRef(bloomEnabled);
  const bloomStrengthRef = useRef(bloomStrength);
  const isPlayingRef = useRef(isPlaying);
  const directorModeRef = useRef(directorMode);
  const overridesRef = useRef(directorOverrides);
  const selectedObjRef = useRef(selectedObjectId);
  const gizmoModeRef = useRef(gizmoMode);
  const freeOrbitRef = useRef(freeOrbit);

  const onTelemetryRef = useRef(onTelemetry);
  const onSelectObjectRef = useRef(onSelectObject);
  const onUpdateObjectOverrideRef = useRef(onUpdateObjectOverride);
  const onChangeGizmoModeRef = useRef(onChangeGizmoMode);
  const onEditableCatalogRef = useRef(onEditableCatalog);
  const onCaptureThumbnailRef = useRef(onCaptureThumbnail);
  const markDirtyRef = useRef<((frames?: number) => void) | null>(null);

  useEffect(() => {
    projectRef.current = project;
    markDirtyRef.current?.(2);
  }, [project]);
  useEffect(() => {
    bloomEnabledRef.current = bloomEnabled;
    markDirtyRef.current?.(2);
  }, [bloomEnabled]);
  useEffect(() => {
    bloomStrengthRef.current = bloomStrength;
    markDirtyRef.current?.(2);
  }, [bloomStrength]);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
    markDirtyRef.current?.(2);
  }, [isPlaying]);
  useEffect(() => {
    directorModeRef.current = directorMode;
    markDirtyRef.current?.(2);
  }, [directorMode]);
  useEffect(() => {
    overridesRef.current = directorOverrides;
    markDirtyRef.current?.(2);
  }, [directorOverrides]);
  useEffect(() => {
    selectedObjRef.current = selectedObjectId;
    markDirtyRef.current?.(2);
  }, [selectedObjectId]);
  useEffect(() => {
    gizmoModeRef.current = gizmoMode;
    markDirtyRef.current?.(2);
  }, [gizmoMode]);
  useEffect(() => {
    freeOrbitRef.current = freeOrbit;
    markDirtyRef.current?.(2);
  }, [freeOrbit]);
  useEffect(() => {
    markDirtyRef.current?.(2);
  }, [currentTimeUi]);
  useEffect(() => {
    onTelemetryRef.current = onTelemetry;
  }, [onTelemetry]);
  useEffect(() => {
    onSelectObjectRef.current = onSelectObject;
  }, [onSelectObject]);
  useEffect(() => {
    onUpdateObjectOverrideRef.current = onUpdateObjectOverride;
  }, [onUpdateObjectOverride]);
  useEffect(() => {
    onChangeGizmoModeRef.current = onChangeGizmoMode;
  }, [onChangeGizmoMode]);
  useEffect(() => {
    onEditableCatalogRef.current = onEditableCatalog;
  }, [onEditableCatalog]);
  useEffect(() => {
    onCaptureThumbnailRef.current = onCaptureThumbnail;
  }, [onCaptureThumbnail]);

  const worldRebuildKey = `${project.id}|${project.stageTheme}|${project.rigVersion ?? 'v2'}|${project.character.id}|${project.propIds.join(',')}|${project.signTitle}|${project.signSubtitle}`;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const activeProject = projectRef.current;
    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(270, container.clientWidth);
    const height = Math.max(480, container.clientHeight);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog('#adc9e3', 7.5, 25);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    scene.environmentIntensity = 0.24;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 60);
    updateOutlineViewportResolution(width, height);
    const world: WorldHandles =
      activeProject.stageTheme === 'penicillin_lab'
        ? buildPenicillinWorld(scene, isSoftwareGl, activeProject.rigVersion ?? 'v2', activeProject.propIds)
        : buildModularWorld(scene, isSoftwareGl, activeProject);

    const catalogEntries = Object.keys(world.editableObjects).map((id) => ({
      id,
      label: world.editableLabels?.[id] ?? EDITABLE_OBJECT_LABELS[id] ?? id,
    }));
    onEditableCatalogRef.current?.(catalogEntries);

    const reflectiveMirrors: ReflectiveMirrorUniforms[] = [];
    world.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial) {
        if (obj.material.userData?.isReflectiveMirror && obj.material.userData?.mirrorUniforms) {
          reflectiveMirrors.push(obj.material.userData.mirrorUniforms as ReflectiveMirrorUniforms);
        }
      }
    });

    const orbitControls = new OrbitControls(camera, renderer.domElement);
    orbitControls.enableDamping = !isSoftwareGl;
    orbitControls.dampingFactor = 0.08;
    orbitControls.enabled = false;
    orbitControls.target.set(0, 1.25, -0.2);

    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setSize(0.85);
    const gizmoHelper = transformControls.getHelper();
    gizmoHelper.visible = false;
    scene.add(gizmoHelper);

    const selectionBoxHelper = new THREE.BoxHelper(world.scientist.group, 0x34d399);
    selectionBoxHelper.visible = false;
    scene.add(selectionBoxHelper);

    let isDraggingGizmo = false;
    let activeSceneIdForDrag = 1;
    let dirtyFramesLeft = 4;
    let boxHelperDirty = true;

    const markDirty = (frames = 2) => {
      dirtyFramesLeft = Math.max(dirtyFramesLeft, frames);
      boxHelperDirty = true;
    };
    markDirtyRef.current = markDirty;

    orbitControls.addEventListener('change', () => {
      markDirty(2);
    });

    transformControls.addEventListener('dragging-changed', (ev) => {
      isDraggingGizmo = Boolean(ev.value);
      orbitControls.enabled = !isDraggingGizmo && directorModeRef.current && freeOrbitRef.current;
      markDirty(2);
    });

    transformControls.addEventListener('objectChange', () => {
      markDirty(2);
      const selId = selectedObjRef.current;
      if (!selId) return;
      const obj = world.editableObjects[selId];
      const base = world.baseTransforms[selId];
      if (!obj || !base) return;

      const nextOv: ObjectTransformOverride = {
        posDelta: [
          Number((obj.position.x - base.pos.x).toFixed(3)),
          Number((obj.position.y - base.pos.y).toFixed(3)),
          Number((obj.position.z - base.pos.z).toFixed(3)),
        ],
        rotYDelta: Number((obj.rotation.y - base.rotY).toFixed(3)),
        scaleMul: Number(
          THREE.MathUtils.clamp(obj.scale.x / Math.max(0.01, base.scale), 0.25, 3.0).toFixed(3),
        ),
      };

      const prevSceneMap = overridesRef.current.objects[activeSceneIdForDrag] ?? {};
      overridesRef.current = {
        ...overridesRef.current,
        objects: {
          ...overridesRef.current.objects,
          [activeSceneIdForDrag]: {
            ...prevSceneMap,
            [selId]: nextOv,
          },
        },
      };
      onUpdateObjectOverrideRef.current?.(activeSceneIdForDrag, selId, nextOv);
    });

    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const findEditableRoot = (obj: THREE.Object3D | null): EditableObjectId | null => {
      const entries = Object.entries(world.editableObjects);
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        for (const [id, rootObj] of entries) {
          if (cur === rootObj) return id;
        }
        cur = cur.parent;
      }
      return null;
    };

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!directorModeRef.current || isDraggingGizmo) return;
      const distMoved = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (distMoved > 6) return;

      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointerNdc, camera);
      const targets = Object.values(world.editableObjects).filter((o) => o.visible);
      const hits = raycaster.intersectObjects(targets, true);
      if (hits.length > 0) {
        const picked = findEditableRoot(hits[0].object);
        onSelectObjectRef.current?.(picked);
      } else {
        onSelectObjectRef.current?.(null);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (!directorModeRef.current) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'g' || e.key === 'G') {
        onChangeGizmoModeRef.current?.('translate');
      } else if (e.key === 'r' || e.key === 'R') {
        onChangeGizmoModeRef.current?.('rotate');
      } else if (e.key === 's' || e.key === 'S') {
        onChangeGizmoModeRef.current?.('scale');
      } else if (e.key === 'Escape') {
        onSelectObjectRef.current?.(null);
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    window.addEventListener('keydown', onKeyDown);

    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (!isSoftwareGl) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(128, Math.floor(width / 2)), Math.max(128, Math.floor(height / 2))),
        0.46,
        0.52,
        0.92,
      );
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    }

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const dampedPos = new THREE.Vector3();
    const dampedTarget = new THREE.Vector3();
    let dampedFov = 44;
    let dampedRoll = 0;
    let initializedCam = false;
    let lastSceneId = -1;
    let lastPunchSnapKey = '';
    let lastTelemetryTime = -1;
    let prevFreeOrbit = false;
    let lastAttachedId: EditableObjectId | null = null;
    let frameCounter = 0;
    let capturedThumb = Boolean(activeProject.thumbnailDataUrl);

    let lastW = width;
    let lastH = height;
    let resizeRafId = 0;

    const applyResize = () => {
      resizeRafId = 0;
      if (disposed || !container) return;
      const w = Math.max(270, container.clientWidth);
      const h = Math.max(480, container.clientHeight);
      if (w === lastW && h === lastH) return;
      lastW = w;
      lastH = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      updateOutlineViewportResolution(w, h);
      if (composer) composer.setSize(w, h);
      if (bloomPass) {
        bloomPass.resolution.set(Math.max(128, Math.floor(w / 2)), Math.max(128, Math.floor(h / 2)));
      }
      markDirty(2);
    };

    const handleResize = () => {
      if (resizeRafId) return;
      resizeRafId = requestAnimationFrame(applyResize);
    };

    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    let frameId = 0;
    let prevNow = performance.now();
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const renderTick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - prevNow) / 1000));
      prevNow = now;

      const playing = isPlayingRef.current;
      const needsRender = playing || isDraggingGizmo || dirtyFramesLeft > 0 || !capturedThumb;

      if (!needsRender) {
        if (isSoftwareGl) {
          frameId = window.setTimeout(renderTick, 90);
        } else {
          frameId = requestAnimationFrame(renderTick);
        }
        return;
      }

      if (dirtyFramesLeft > 0) {
        dirtyFramesLeft -= 1;
      }
      frameCounter += 1;

      const proj = projectRef.current;
      const t = Math.max(0, Math.min(proj.durationSec, currentTimeRef.current));
      const baseScene = getBeatAtTime(proj.scenes, t);
      activeSceneIdForDrag = baseScene.id;

      const activeWord = findWordAtTime(proj.wordTimings, t);
      const uBeat = Math.max(
        0,
        Math.min(1, (t - baseScene.start) / Math.max(0.01, baseScene.end - baseScene.start)),
      );
      if (!isDraggingGizmo) {
        world.updateAtTime(
          t,
          baseScene.id,
          uBeat,
          baseScene.lightPreset,
          camera.position,
          Boolean(activeWord),
          overridesRef.current,
          baseScene.visualStage,
        );
      }

      const activeBoxes = world.getActiveBoxesForScene(baseScene.id, baseScene.visualStage);
      const focusCtx = world.getFocusContext?.(baseScene.id, baseScene.visualStage);
      const camEval = evaluateCameraForProject(
        proj,
        t,
        overridesRef.current,
        activeBoxes,
        focusCtx,
      );

      const isCut = camEval.scene.id !== lastSceneId;
      const punchSnapped = Boolean(
        camEval.punchSnapKey && camEval.punchSnapKey !== lastPunchSnapKey,
      );

      const usingOrbit = directorModeRef.current && freeOrbitRef.current;
      orbitControls.enabled = usingOrbit && !isDraggingGizmo;

      if (usingOrbit) {
        if (!prevFreeOrbit) {
          orbitControls.target.copy(camEval.target);
          orbitControls.update();
        }
        if (orbitControls.update()) {
          dirtyFramesLeft = Math.max(dirtyFramesLeft, 1);
        }
        lastSceneId = camEval.scene.id;
        lastPunchSnapKey = camEval.punchSnapKey ?? '';
      } else {
        if (!initializedCam || isCut || camEval.hardSnap || punchSnapped || directorModeRef.current) {
          dampedPos.copy(camEval.pos);
          dampedTarget.copy(camEval.target);
          dampedFov = camEval.fov;
          dampedRoll = camEval.rollRad;
          initializedCam = true;
          lastSceneId = camEval.scene.id;
          lastPunchSnapKey = camEval.punchSnapKey ?? '';
        } else {
          const k = 1 - Math.exp(-14 * dt);
          dampedPos.lerp(camEval.pos, k);
          dampedTarget.lerp(camEval.target, k);
          dampedFov = THREE.MathUtils.lerp(dampedFov, camEval.fov, k);
          dampedRoll = THREE.MathUtils.lerp(dampedRoll, camEval.rollRad, k);
          if (
            dampedPos.distanceToSquared(camEval.pos) > 1e-6 ||
            dampedTarget.distanceToSquared(camEval.target) > 1e-6 ||
            Math.abs(dampedFov - camEval.fov) > 0.02
          ) {
            dirtyFramesLeft = Math.max(dirtyFramesLeft, 1);
          }
        }

        camera.position.copy(dampedPos);
        if (Math.abs(camera.fov - dampedFov) > 0.01) {
          camera.fov = dampedFov;
          camera.updateProjectionMatrix();
        }

        _lookMat.lookAt(dampedPos, dampedTarget, _upVec);
        _targetQuat.setFromRotationMatrix(_lookMat);
        _rollQuat.setFromAxisAngle(_zAxis, dampedRoll);
        _targetQuat.multiply(_rollQuat);
        camera.quaternion.copy(_targetQuat);
      }
      prevFreeOrbit = usingOrbit;

      // Sync v1 billboard yaw & floating cards to final camera position without re-running full updateAtTime
      world.syncBillboardsToCamera?.(camera.position);

      if (reflectiveMirrors.length > 0) {
        for (let i = 0; i < reflectiveMirrors.length; i++) {
          const mu = reflectiveMirrors[i];
          mu.uTime.value = t;
          mu.uSkyTop.value.copy(world.backdropUniforms.uTopColor.value);
          mu.uSkyHorizon.value.copy(world.backdropUniforms.uHorizonColor.value);
          mu.uFloorColor.value.set(proj.palette.floor || '#5c6472');
          mu.uAccentColor.value.copy(world.rimLight.color);
          mu.uKeyLightDir.value.copy(world.keyLight.position).normalize();
          mu.uKeyLightColor.value.copy(world.keyLight.color);
        }
      }

      const wantSel = directorModeRef.current ? selectedObjRef.current : null;
      const targetMesh = wantSel ? world.editableObjects[wantSel] : null;
      if (wantSel && targetMesh && targetMesh.visible) {
        if (lastAttachedId !== wantSel) {
          transformControls.attach(targetMesh);
          lastAttachedId = wantSel;
          boxHelperDirty = true;
        }
        transformControls.setMode(gizmoModeRef.current);
        gizmoHelper.visible = true;
        if (playing || isDraggingGizmo || boxHelperDirty) {
          selectionBoxHelper.setFromObject(targetMesh);
          boxHelperDirty = false;
        }
        selectionBoxHelper.visible = true;
      } else {
        if (lastAttachedId !== null) {
          transformControls.detach();
          lastAttachedId = null;
        }
        gizmoHelper.visible = false;
        selectionBoxHelper.visible = false;
      }

      if (composer && bloomEnabledRef.current) {
        if (bloomPass) {
          const baseStrength = bloomStrengthRef.current;
          const isFinale = camEval.scene.id === proj.scenes[proj.scenes.length - 1]?.id;
          bloomPass.strength = isFinale ? Math.min(2.0, baseStrength * 1.3) : baseStrength;
        }
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      // Capture poster thumbnail on frame 4 if missing (immediately after draw while backbuffer is valid)
      if (!capturedThumb && frameCounter >= 4 && onCaptureThumbnailRef.current) {
        capturedThumb = true;
        try {
          const dataUrl = renderer.domElement.toDataURL('image/jpeg', 0.72);
          if (dataUrl.startsWith('data:image')) {
            onCaptureThumbnailRef.current(proj.id, dataUrl);
          }
        } catch {
          // Ignore canvas readback restrictions
        }
      }

      const isCutTelemetry = isCut || punchSnapped;
      if (onTelemetryRef.current && (isCutTelemetry || Math.abs(now - lastTelemetryTime) > 250)) {
        lastTelemetryTime = now;
        onTelemetryRef.current({
          sceneId: camEval.scene.id,
          sceneTitle: camEval.scene.title,
          mathFormula: camEval.scene.mathFormula,
          eqReadout: camEval.eqReadout,
          lightingLabel: camEval.scene.lightingLabel,
        });
      }

      if (isSoftwareGl) {
        afterDraw(renderTick);
      } else {
        frameId = requestAnimationFrame(renderTick);
      }
    };

    renderTick();

    return () => {
      disposed = true;
      markDirtyRef.current = null;
      cancelAnimationFrame(frameId);
      cancelAnimationFrame(resizeRafId);
      clearTimeout(frameId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      transformControls.dispose();
      orbitControls.dispose();
      selectionBoxHelper.dispose();
      world.dispose();
      envTexture.dispose();
      composer?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [currentTimeRef, worldRebuildKey]);

  const subStyle: SubtitlePreferences =
    subtitlePrefs ?? project.appPreferences.subtitleStyle ?? DEFAULT_SUBTITLE_PREFERENCES;
  const activeCue = showSubtitles
    ? getActiveSubtitleCue(
        project.scenes,
        project.wordTimings,
        currentTimeUi,
        subStyle.displayMode,
        subStyle.caseMode,
        directorMode,
      )
    : null;
  const activeScene = getBeatAtTime(project.scenes, currentTimeUi);
  const sinceSceneStart = currentTimeUi - activeScene.start;
  const flashOpacity =
    activeScene.flashOnEnter && sinceSceneStart >= 0 && sinceSceneStart < 0.2
      ? Math.max(0, 1 - sinceSceneStart / 0.2) * 0.85
      : 0;

  const basePx =
    subStyle.displayMode === 'sentence'
      ? 23
      : subStyle.displayMode === 'phrase_4'
        ? 26
        : subStyle.displayMode === 'phrase_2'
          ? 29
          : 32;
  const emphMul = activeCue?.hasEmphasis && subStyle.displayMode === 'word' ? 1.12 : 1;
  const computedFontPx = Math.round(basePx * subStyle.fontScale * emphMul);
  const computedStrokePx = Number((subStyle.outlineWidth * subStyle.fontScale).toFixed(1));

  return (
    <div className="relative h-full w-full overflow-hidden rounded-2xl bg-slate-950 shadow-2xl ring-1 ring-white/15">
      <div ref={mountRef} className="h-full w-full" />

      {directorMode && showSafeGuides && (
        <div className="pointer-events-none absolute inset-0">
          {/* Top 8% Status / Search Margin */}
          <div className="absolute inset-x-0 top-0 h-[8%] bg-rose-500/12 border-b border-dashed border-rose-400/50 flex items-center justify-center">
            <span className="text-[9px] font-semibold tracking-wide text-rose-200/80 uppercase">
              Top Status Margin (8%)
            </span>
          </div>
          {/* Bottom 22% Shorts Caption & Title UI Rail */}
          <div className="absolute inset-x-0 bottom-0 h-[22%] bg-rose-500/12 border-t border-dashed border-rose-400/50 flex items-end justify-center pb-1.5">
            <span className="text-[9px] font-semibold tracking-wide text-rose-200/80 uppercase">
              Shorts UI / Caption Zone (22%)
            </span>
          </div>
          {/* Right 14% Like / Comment / Share Rail */}
          <div className="absolute top-[8%] bottom-[22%] right-0 w-[14%] bg-rose-500/12 border-l border-dashed border-rose-400/50 flex items-center justify-center">
            <span className="text-[8px] font-semibold text-rose-200/80 -rotate-90 whitespace-nowrap uppercase">
              Action Rail (14%)
            </span>
          </div>
          {/* Inner Green Safe-Action Frame */}
          <div className="absolute top-[8%] bottom-[22%] left-[4%] right-[14%] border border-dashed border-emerald-400/75 rounded-lg" />
          {/* Rule of Thirds Grid */}
          <div className="absolute inset-y-0 left-1/3 w-px bg-white/15" />
          <div className="absolute inset-y-0 left-2/3 w-px bg-white/15" />
          <div className="absolute inset-x-0 top-1/3 h-px bg-white/15" />
          <div className="absolute inset-x-0 top-2/3 h-px bg-white/15" />
          {/* Dynamic Subtitle Position Band */}
          <div
            className="absolute left-[6%] right-[14%] h-[11%] border border-dashed border-amber-400/60 bg-amber-400/5 flex items-center justify-center"
            style={{ bottom: `${Math.max(3, subStyle.bottomPct - 4)}%` }}
          >
            <span className="text-[10px] font-medium text-amber-200/80">
              Subtitle Safe Band
            </span>
          </div>
        </div>
      )}

      {flashOpacity > 0.01 && (
        <div
          className="pointer-events-none absolute inset-0 bg-white"
          style={{ opacity: flashOpacity }}
        />
      )}

      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/45 to-transparent" />

      {showSubtitles && activeCue && (
        <div
          className="pointer-events-none absolute inset-x-4 flex justify-center text-center"
          style={{ bottom: `${subStyle.bottomPct}%` }}
        >
          <span
            key={activeCue.key}
            className={`inline-flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 rounded-xl px-2.5 py-1 select-none ${
              subStyle.popAnimation ? 'animate-subtitle-pop' : ''
            }`}
            style={{
              backgroundColor:
                subStyle.backdropOpacity > 0.01
                  ? `rgba(9, 9, 11, ${subStyle.backdropOpacity})`
                  : 'transparent',
            }}
          >
            {activeCue.tokens.map((tk, idx) => (
              <span
                key={`${idx}-${tk.text}`}
                className="short-subtitle-word"
                style={{
                  fontSize: `${computedFontPx}px`,
                  color: tk.emphasis ? subStyle.emphasisColor : subStyle.textColor,
                  WebkitTextStrokeWidth: `${computedStrokePx}px`,
                  WebkitTextStrokeColor: subStyle.outlineColor,
                  textShadow:
                    computedStrokePx > 0
                      ? `0 3px 0 ${subStyle.outlineColor}, 0 6px 14px rgba(0,0,0,0.72)`
                      : '0 4px 12px rgba(0,0,0,0.75)',
                }}
              >
                {tk.text}
              </span>
            ))}
          </span>
        </div>
      )}
    </div>
  );
};
