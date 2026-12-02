import * as THREE from 'three';
import { getSceneAtTime, SceneBeat } from '../story/penicillinData';
import {
  CameraSceneOverride,
  DirectorOverrides,
  getCameraOverride,
  PunchInEaseMode,
  PunchInFocusMode,
} from '../story/directorStore';

export interface CameraFocusContext {
  headPos?: THREE.Vector3;
  chestPos?: THREE.Vector3;
  propPos?: THREE.Vector3;
}

export interface CameraEval {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  rollRad: number;
  scene: SceneBeat;
  u: number;
  eqReadout: string;
  hardSnap?: boolean;
  punchSnapKey?: string;
  punchInActiveScale?: number;
}

function smootherstep(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return c * c * c * (c * (c * 6 - 15) + 10);
}

function easeOutCubic(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return 1 - Math.pow(1 - c, 3);
}

function whipCurve(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return 1 - Math.pow(1 - c, 4);
}

// Reusable scratch objects (zero GC in 60fps loop)
const _pos = new THREE.Vector3();
const _target = new THREE.Vector3();
const _viewDir = new THREE.Vector3();
const _corner = new THREE.Vector3();
const _secCenter = new THREE.Vector3();
const _punchDir = new THREE.Vector3();
const _punchFocus = new THREE.Vector3();
const _punchShift = new THREE.Vector3();
const _testCam = new THREE.PerspectiveCamera(44, 9 / 16, 0.1, 60);

export interface PunchInResult {
  fov: number;
  hardSnap: boolean;
  activeScale: number;
  triggered: boolean;
}

/**
 * Exact Coordinated FOV + Dolly Jump-Cut Punch-In solver (α = 0.40 FOV / 0.60 Dolly).
 * Ensures slider scale s produces s× screen magnification (±0.02×) while clamping FOV
 * inside [20°, 65°] and camera distance >= 0.75m.
 */
export function calculatePunchInTransform(
  pos: THREE.Vector3,
  target: THREE.Vector3,
  baseFov: number,
  scale: number,
  easeMode: PunchInEaseMode,
  sceneElapsedSec: number,
  punchAtSec: number,
  focusMode: PunchInFocusMode,
  focusCtx?: CameraFocusContext,
): PunchInResult {
  if (scale <= 1.001 || sceneElapsedSec < punchAtSec) {
    return { fov: baseFov, hardSnap: false, activeScale: 1, triggered: false };
  }

  const sinceTrigger = sceneElapsedSec - punchAtSec;
  let effectiveScale = scale;
  let hardSnap = false;

  if (easeMode === 'cut') {
    effectiveScale = scale;
    hardSnap = true;
  } else if (easeMode === 'impact') {
    if (sinceTrigger < 0.035) {
      effectiveScale = 1 + (scale - 1) * 1.05;
    } else if (sinceTrigger < 0.075) {
      effectiveScale = 1 + (scale - 1) * 0.98;
    } else {
      effectiveScale = scale;
    }
    hardSnap = true;
  } else {
    const p = easeOutCubic(Math.min(1, sinceTrigger / 0.35));
    effectiveScale = THREE.MathUtils.lerp(1, scale, p);
    hardSnap = false;
  }

  if (effectiveScale <= 1.001) {
    return { fov: baseFov, hardSnap, activeScale: 1, triggered: true };
  }

  if (focusMode !== 'target') {
    if (focusMode === 'head') {
      if (focusCtx?.headPos) {
        _punchFocus.copy(focusCtx.headPos);
      } else {
        _punchFocus.set(target.x, Math.max(target.y, 1.44), target.z);
      }
    } else if (focusMode === 'chest') {
      if (focusCtx?.chestPos) {
        _punchFocus.copy(focusCtx.chestPos);
      } else {
        _punchFocus.set(target.x, Math.max(target.y, 1.08), target.z);
      }
    } else if (focusMode === 'prop') {
      if (focusCtx?.propPos) {
        _punchFocus.copy(focusCtx.propPos);
      } else {
        _punchFocus.copy(target);
      }
    }
    const focusWeight = Math.min(1, (effectiveScale - 1) / 0.14);
    _punchShift.subVectors(_punchFocus, target);
    target.addScaledVector(_punchShift, focusWeight);
    pos.addScaledVector(_punchShift, focusWeight * 0.55);
  }

  _punchDir.subVectors(pos, target);
  const d0 = Math.max(0.75, _punchDir.length());
  _punchDir.normalize();

  const alpha = 0.40;
  const sFov = Math.pow(effectiveScale, alpha);
  const halfTan0 = Math.tan(THREE.MathUtils.degToRad(baseFov * 0.5));
  const thetaRawDeg = THREE.MathUtils.radToDeg(2 * Math.atan(halfTan0 / sFov));
  const thetaClamped = THREE.MathUtils.clamp(thetaRawDeg, 20, 65);
  const sFovActual = halfTan0 / Math.tan(THREE.MathUtils.degToRad(thetaClamped * 0.5));
  const sDollyNeeded = effectiveScale / Math.max(0.001, sFovActual);
  const dNext = Math.max(0.75, d0 / sDollyNeeded);

  pos.copy(target).addScaledVector(_punchDir, dNext);

  return {
    fov: thetaClamped,
    hardSnap,
    activeScale: effectiveScale,
    triggered: true,
  };
}

// Multi-floor spore crane Catmull-Rom curve (VisualStage 7: Basement y=-2.85 -> Upstairs Lab y=1.55)
const _craneCurve = new THREE.CatmullRomCurve3([
  new THREE.Vector3(1.1, -2.85, 3.25),
  new THREE.Vector3(1.9, -1.65, 3.05),
  new THREE.Vector3(1.6, -0.1, 2.9),
  new THREE.Vector3(0.85, 1.55, 2.6),
]);

const _craneTargetCurve = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0.15, -3.15, 0.1),
  new THREE.Vector3(0.45, -1.65, 0.1),
  new THREE.Vector3(0.35, 0.1, 0.05),
  new THREE.Vector3(0.0, 1.05, 0.08),
]);

/**
 * Ensures active 3D bounding boxes project cleanly inside the 9:16 safe area
 * (dodging left/right edge clipping and bottom subtitle band) by subtly pulling back
 * along the camera ray or widening FOV within room limits.
 */
export function clampCameraToSafeBoxes(
  pos: THREE.Vector3,
  target: THREE.Vector3,
  fov: number,
  aspect: number,
  boxes: THREE.Box3[],
): { fov: number } {
  if (boxes.length === 0) return { fov };

  let currentFov = fov;
  for (let pass = 0; pass < 3; pass++) {
    _testCam.fov = currentFov;
    _testCam.aspect = aspect;
    _testCam.position.copy(pos);
    _testCam.lookAt(target);
    _testCam.updateMatrixWorld();
    _testCam.updateProjectionMatrix();

    let maxAbsX = 0;
    let maxY = -1;
    let minY = 1;

    for (let b = 0; b < boxes.length; b++) {
      const box = boxes[b];
      for (let ix = 0; ix < 2; ix++) {
        for (let iy = 0; iy < 2; iy++) {
          for (let iz = 0; iz < 2; iz++) {
            _corner.set(
              ix === 0 ? box.min.x : box.max.x,
              iy === 0 ? box.min.y : box.max.y,
              iz === 0 ? box.min.z : box.max.z,
            );
            _corner.project(_testCam);
            if (_corner.z < 1) {
              maxAbsX = Math.max(maxAbsX, Math.abs(_corner.x));
              maxY = Math.max(maxY, _corner.y);
              minY = Math.min(minY, _corner.y);
            }
          }
        }
      }
    }

    const overX = Math.max(0, maxAbsX - 0.86);
    const overTop = Math.max(0, maxY - 0.88);
    const overBot = Math.max(0, -0.78 - minY);
    const overflow = Math.max(overX, overTop, overBot);

    if (overflow <= 0.005) break;

    // Pull camera back gently along view ray (clamped inside enclosed room bounds)
    _viewDir.subVectors(pos, target);
    const dist = _viewDir.length();
    if (dist > 0.1) {
      _viewDir.normalize();
      const pullback = Math.min(0.65, overflow * 0.9);
      pos.addScaledVector(_viewDir, pullback);
      pos.x = THREE.MathUtils.clamp(pos.x, -3.75, 3.75);
      pos.y = THREE.MathUtils.clamp(pos.y, -3.8, 4.65);
      pos.z = THREE.MathUtils.clamp(pos.z, -2.0, 3.85);
    }
    currentFov = Math.min(54, currentFov + overflow * 6.0);
  }

  return { fov: currentFov };
}

export function evaluateCamera(
  t: number,
  overrides?: DirectorOverrides,
  activeBoxes?: THREE.Box3[],
  focusCtx?: CameraFocusContext,
): CameraEval {
  const scene = getSceneAtTime(t);
  const span = Math.max(0.01, scene.end - scene.start);
  const u = Math.max(0, Math.min(1, (t - scene.start) / span));
  const s = smootherstep(u);
  const eo = easeOutCubic(u);
  const wh = whipCurve(u);

  let fov = 44;
  let rollDeg = 0;
  let hardSnap = false;

  let shakeX = 0;
  let shakeY = 0;
  if (scene.impactAt !== undefined && t >= scene.impactAt) {
    const dt = t - scene.impactAt;
    if (dt < 0.55) {
      const env = Math.exp(-7.5 * dt);
      shakeX = env * Math.cos(52 * dt) * 0.05;
      shakeY = env * Math.sin(44 * dt) * 0.04;
    }
  }

  switch (scene.id) {
    case 1: {
      // 01. Hook: Dutch Wide Lab Establish
      const theta = 0.28 - 0.32 * s;
      const r = 3.72 - 0.55 * eo;
      _pos.set(Math.sin(theta) * r - 0.14, 1.94 - 0.24 * s, Math.cos(theta) * r);
      _target.set(-0.46, 1.46 - 0.08 * s, -0.5);
      fov = 47 - 3 * eo;
      rollDeg = 1.6 * Math.sin(u * Math.PI);
      break;
    }
    case 2: {
      // 02. Jump-Cut Punch-In on Scientist & Brass Microscope
      if (u < 0.45) {
        const lu = smootherstep(u / 0.45);
        _pos.set(-0.34 + 0.08 * lu, 1.56, 2.78 - 0.16 * lu);
        _target.set(-0.56, 1.38, -0.45);
        fov = 44;
        rollDeg = -0.8 * lu;
      } else {
        const lu = (u - 0.45) / 0.55;
        hardSnap = true;
        _pos.set(-0.56 + 0.06 * lu, 1.46, 2.02 - 0.14 * lu);
        _target.set(-0.62, 1.34, -0.35);
        fov = 36.5;
        rollDeg = 2.1;
      }
      break;
    }
    case 3: {
      // 03. Low Window & London Big Ben Silhouette Pull-Up
      _pos.set(-0.18 + 0.1 * eo, 1.28 + 0.22 * eo, 2.86 - 0.2 * eo);
      _target.set(-0.24, 1.72, -1.85);
      fov = 42 - 3 * eo;
      rollDeg = -1.4 * eo;
      break;
    }
    case 4: {
      // 04. Packing Haste Fast Whip-Pan Across Workbench
      hardSnap = u < 0.24;
      _pos.set(-0.85 + 1.85 * wh, 1.66 + 0.06 * Math.sin(u * Math.PI), 2.95 - 0.25 * wh);
      _target.set(-0.1 + 0.72 * wh, 1.32, -0.45);
      fov = 46 + 4.2 * Math.sin(Math.min(1, u * 3.2) * Math.PI);
      rollDeg = 2.8 * (1 - wh) - 1.5 * wh;
      break;
    }
    case 5: {
      // 05. Dish Tower Spiral Climb
      const angle = 1.22 - 0.56 * s;
      const radius = 2.85 - 0.42 * s;
      _pos.set(
        0.72 + Math.cos(angle) * radius * 0.65,
        1.38 + 0.52 * s,
        0.72 + Math.sin(angle) * radius * 0.85,
      );
      _target.set(0.66, 1.24 + 0.08 * s, -0.35);
      fov = 44 - 2.5 * s;
      rollDeg = -1.9 * s;
      break;
    }
    case 6: {
      // 06. Comedic Fast Whip-Pan to Lab Door
      hardSnap = u < 0.25;
      _pos.set(-0.18 - 1.28 * wh, 1.64 + 0.06 * u, 3.22 - 0.34 * wh);
      _target.set(-0.88 - 1.68 * wh, 1.35, -1.15);
      fov = 45 + 4.8 * Math.sin(Math.min(1, u * 3.0) * Math.PI);
      rollDeg = 2.8 * Math.sin(u * Math.PI);
      break;
    }
    case 7: {
      // 07. Flash Cut -> Sep 3 Calendar + Returning Scientist
      _pos.set(0.18 + 0.24 * eo, 1.72 - 0.08 * eo, 3.45 - 0.58 * eo);
      _target.set(0.12 + 0.22 * eo, 1.56 - 0.1 * eo, -0.95);
      fov = 47 - 4.2 * eo;
      rollDeg = -1.8 * Math.sin(eo * Math.PI * 0.75);
      break;
    }
    case 8: {
      // 08. Shocked Scientist + Blue-Green Mold Stack Dolly-Zoom
      _pos.set(0.28 + 0.28 * eo, 1.62 - 0.08 * s, 2.95 - 0.78 * eo);
      _target.set(0.08 + 0.22 * eo, 1.32 - 0.08 * s, -0.42);
      fov = 46 - 6.5 * eo;
      rollDeg = 2.4 * eo;
      break;
    }
    case 9: {
      // 09. Top-Down Overhead Macro Insert on Petri Halo
      _pos.set(0.18 - 0.24 * eo, 2.55 - 0.32 * eo, 1.15 - 0.18 * eo);
      _target.set(0.0, 1.04, 0.08);
      fov = 40 - 2 * eo;
      rollDeg = -1.6 * eo;
      break;
    }
    case 10: {
      // 10. Polar Orbital Macro Glide Over Clear Inhibition Ring
      const theta = -0.5 + u * 1.35;
      const rad = 1.92 - 0.22 * Math.sin(u * Math.PI);
      _pos.set(Math.sin(theta) * rad * 0.72, 2.26 - 0.28 * s, 0.2 + Math.cos(theta) * rad);
      _target.set(0.0, 1.04, 0.08);
      fov = 42 - 2.5 * s;
      rollDeg = 2.1 * Math.cos(u * Math.PI);
      break;
    }
    case 11: {
      // 11. Thinking Scratch Close-Up
      _pos.set(-0.58 + 0.16 * s, 1.62, 2.28 - 0.18 * s);
      _target.set(-0.46, 1.54, -0.98);
      fov = 40;
      rollDeg = -2.1 * s;
      break;
    }
    case 12: {
      // 12. Snap Eureka Jump-Cut Close-Up
      hardSnap = true;
      _pos.set(-0.32 + 0.08 * eo, 1.68, 1.98 - 0.16 * eo);
      _target.set(-0.44, 1.56, -0.98);
      fov = 35.5;
      rollDeg = 3.2;
      break;
    }
    case 13: {
      // 13. Radial Dish Shockwave Push
      _pos.set(0.16 * eo, 2.1 - 0.18 * eo, 2.38 - 0.48 * eo);
      _target.set(0.0, 1.08, 0.02);
      fov = 44 - 4 * eo;
      rollDeg = 2.4 * Math.sin(eo * Math.PI * 0.7);
      break;
    }
    case 14: {
      // 14. 2-Floor Vertical Crane Following Spore Helix
      _craneCurve.getPoint(s, _pos);
      _craneTargetCurve.getPoint(s, _target);
      fov = 46 - 4 * Math.sin(s * Math.PI);
      rollDeg = 2.6 * Math.sin(s * Math.PI * 2);
      break;
    }
    case 15: {
      // 15. 18°C Ice-Blue Cool Zone Left Cut
      _pos.set(-1.32 + 0.24 * s, 1.76, 2.48 - 0.18 * s);
      _target.set(-0.18, 1.15, -0.15);
      fov = 42 - 1.5 * s;
      rollDeg = 2.1;
      break;
    }
    case 16: {
      // 16. Fast Whip-Pan to 37°C Amber Warm Zone
      hardSnap = u < 0.25;
      _pos.set(-1.08 + 2.46 * wh, 1.78 + 0.08 * Math.sin(u * Math.PI), 2.52 - 0.18 * wh);
      _target.set(-0.18 + 0.36 * wh, 1.18, -0.15);
      fov = 43 + 4.8 * Math.sin(Math.min(1, u * 3.0) * Math.PI);
      rollDeg = -2.4 * wh;
      break;
    }
    case 17: {
      // 17. 68° Overhead Battle Setup
      _pos.set(0.08 - 0.22 * eo, 2.58 - 0.24 * eo, 1.24 - 0.18 * eo);
      _target.set(0.0, 1.04, 0.08);
      fov = 43 - 2 * eo;
      rollDeg = 1.6 * eo;
      break;
    }
    case 18: {
      // 18. Mold Shield Jump-Cut Punch-In
      if (u < 0.45) {
        const lu = smootherstep(u / 0.45);
        _pos.set(-0.42 + 0.22 * lu, 2.18, 2.15 - 0.15 * lu);
        _target.set(0.0, 1.04, 0.08);
        fov = 42;
        rollDeg = -1.2 * lu;
      } else {
        const lu = (u - 0.45) / 0.55;
        hardSnap = true;
        _pos.set(0.18 * lu, 1.88, 1.62 - 0.16 * lu);
        _target.set(0.0, 1.04, 0.08);
        fov = 36;
        rollDeg = 2.4;
      }
      break;
    }
    case 19: {
      // 19. Low-Rim Perimeter Orbit Around Dish
      const theta = -0.35 + 0.85 * s;
      const r = 2.12 - 0.22 * s;
      _pos.set(Math.sin(theta) * r * 0.7, 1.94 - 0.18 * s, 0.15 + Math.cos(theta) * r);
      _target.set(0.0, 1.04, 0.08);
      fov = 42;
      rollDeg = -2.0 * Math.sin(u * Math.PI);
      break;
    }
    case 20:
    default: {
      // 20. Heroic Low-Angle + Golden Rx Reveal
      _pos.set(-0.16 + 0.26 * eo, 1.38 + 0.24 * eo, 3.18 - 0.34 * eo);
      _target.set(0.02, 1.38 + 0.04 * s, -0.25);
      fov = 45 - 4 * eo;
      rollDeg = 2.2 * eo;
      break;
    }
  }

  // Apply automated 9:16 bounding-box frustum check when no manual camera override is active
  const camOv: CameraSceneOverride | undefined = overrides
    ? getCameraOverride(overrides, scene.id)
    : undefined;

  const hasManualCam =
    camOv &&
    (camOv.posDelta[0] !== 0 ||
      camOv.posDelta[1] !== 0 ||
      camOv.posDelta[2] !== 0 ||
      camOv.targetDelta[0] !== 0 ||
      camOv.targetDelta[1] !== 0 ||
      camOv.targetDelta[2] !== 0 ||
      camOv.fovDelta !== 0);

  const hasPunchIn = Boolean(camOv && camOv.punchInScale > 1.001);

  if (
    activeBoxes &&
    activeBoxes.length > 0 &&
    !hasManualCam &&
    !hasPunchIn &&
    (scene.visualStage ?? scene.id) !== 7 &&
    scene.id !== 14
  ) {
    const clamped = clampCameraToSafeBoxes(_pos, _target, fov, 9 / 16, activeBoxes);
    fov = clamped.fov;
  }

  let punchSnapKey: string | undefined;
  let punchInActiveScale = 1;
  if (camOv && hasPunchIn) {
    const punchRes = calculatePunchInTransform(
      _pos,
      _target,
      fov,
      camOv.punchInScale,
      camOv.punchInEase,
      t - scene.start,
      camOv.punchInAtMs / 1000,
      camOv.punchInFocus,
      focusCtx,
    );
    fov = punchRes.fov;
    punchInActiveScale = punchRes.activeScale;
    if (punchRes.hardSnap) {
      hardSnap = true;
    }
    if (punchRes.triggered) {
      punchSnapKey = `${scene.id}:${camOv.punchInEase}:${camOv.punchInScale.toFixed(2)}:${camOv.punchInAtMs}`;
    }
  }

  if (camOv) {
    _pos.x += camOv.posDelta[0];
    _pos.y += camOv.posDelta[1];
    _pos.z += camOv.posDelta[2];
    _target.x += camOv.targetDelta[0];
    _target.y += camOv.targetDelta[1];
    _target.z += camOv.targetDelta[2];
    fov = THREE.MathUtils.clamp(fov + camOv.fovDelta, 20, 65);
    rollDeg = THREE.MathUtils.clamp(rollDeg + camOv.rollDelta, -20, 20);
  }

  _pos.x += shakeX;
  _pos.y += shakeY;

  const punchTag = punchInActiveScale > 1.001 ? ` · Punch ${punchInActiveScale.toFixed(2)}x` : '';
  const eqReadout = `P(${_pos.x.toFixed(2)}, ${_pos.y.toFixed(2)}, ${_pos.z.toFixed(2)}) · FOV ${fov.toFixed(1)}° · Roll ${rollDeg >= 0 ? '+' : ''}${rollDeg.toFixed(1)}°${punchTag}`;

  return {
    pos: _pos,
    target: _target,
    fov,
    rollRad: THREE.MathUtils.degToRad(rollDeg),
    scene,
    u,
    eqReadout,
    hardSnap,
    punchSnapKey,
    punchInActiveScale,
  };
}

export function getBeatAtTime<T extends { start: number }>(beats: T[], t: number): T {
  for (let i = beats.length - 1; i >= 0; i--) {
    if (t >= beats[i].start) return beats[i];
  }
  return beats[0];
}

export function evaluateCameraForProject(
  project: {
    stageTheme: string;
    scenes: (SceneBeat & { cameraPreset?: string })[];
  },
  t: number,
  overrides?: DirectorOverrides,
  activeBoxes?: THREE.Box3[],
  focusCtx?: CameraFocusContext,
): CameraEval {
  if (project.stageTheme === 'penicillin_lab') {
    return evaluateCamera(t, overrides, activeBoxes, focusCtx);
  }

  const scene = getBeatAtTime(project.scenes, t);
  const span = Math.max(0.01, scene.end - scene.start);
  const u = Math.max(0, Math.min(1, (t - scene.start) / span));
  const s = smootherstep(u);
  const eo = easeOutCubic(u);
  const wh = whipCurve(u);

  let fov = 45;
  let rollDeg = 0;
  let hardSnap = false;

  let shakeX = 0;
  let shakeY = 0;
  if (scene.impactAt !== undefined && t >= scene.impactAt) {
    const dt = t - scene.impactAt;
    if (dt < 0.55) {
      const env = Math.exp(-7.5 * dt);
      shakeX = env * Math.cos(52 * dt) * 0.045;
      shakeY = env * Math.sin(44 * dt) * 0.035;
    }
  }

  const preset = scene.cameraPreset ?? 'dutch_sweep';
  switch (preset) {
    case 'jump_punch_in': {
      if (u < 0.45) {
        const lu = smootherstep(u / 0.45);
        _pos.set(-0.34 + 0.14 * lu, 1.62, 3.12 - 0.14 * lu);
        _target.set(-0.1, 1.24, -0.25);
        fov = 46;
        rollDeg = -0.8 * lu;
      } else {
        const lu = (u - 0.45) / 0.55;
        hardSnap = true;
        _pos.set(-0.46 + 0.08 * lu, 1.52, 2.16 - 0.16 * lu);
        _target.set(-0.22, 1.38, -0.35);
        fov = 36;
        rollDeg = 2.4;
      }
      break;
    }
    case 'whip_pan_fast': {
      hardSnap = u < 0.25;
      _pos.set(-1.32 + 2.28 * wh, 1.66 + 0.08 * Math.sin(u * Math.PI), 2.86 - 0.24 * wh);
      _target.set(-0.45 + 0.65 * wh, 1.26, -0.25);
      fov = 45 + 5.5 * Math.sin(Math.min(1, u * 3.4) * Math.PI);
      rollDeg = 3.2 * (1 - wh) - 1.2 * wh;
      break;
    }
    case 'tight_over_shoulder': {
      _pos.set(-0.92 + 0.22 * s, 1.62 - 0.06 * s, 2.15 - 0.35 * s);
      _target.set(0.16, 1.28, -1.65);
      fov = 40 - 2 * s;
      rollDeg = -1.6 * s;
      break;
    }
    case 'top_down_insert': {
      _pos.set(0.28 - 0.42 * s, 2.75 - 0.35 * s, 1.35 - 0.22 * s);
      _target.set(0.0, 0.45, -0.15);
      fov = 42 - 3 * s;
      rollDeg = 2.2 * Math.sin(u * Math.PI);
      break;
    }
    case 'orbital_glide': {
      const theta = -0.55 + u * 1.15;
      const rad = 3.25 - 0.3 * Math.sin(u * Math.PI);
      _pos.set(Math.sin(theta) * rad * 0.72, 1.88 - 0.22 * s, 0.15 + Math.cos(theta) * rad);
      _target.set(-0.08, 1.16, -0.25);
      fov = 45 - 2 * s;
      rollDeg = 1.8 * Math.cos(u * Math.PI);
      break;
    }
    case 'dolly_zoom': {
      _pos.set(0.12 + 0.36 * s, 1.62 - 0.08 * s, 3.65 - 0.95 * eo);
      _target.set(-0.05 + 0.2 * s, 1.28 - 0.08 * s, -0.25);
      fov = 48 - 6 * eo;
      rollDeg = -2.0 * Math.sin(eo * Math.PI * 0.75);
      break;
    }
    case 'crane_rise': {
      _pos.set(0.35 - 0.45 * s, 1.02 + 1.25 * s, 3.35 - 0.35 * s);
      _target.set(0.0, 1.12 + 0.12 * s, -0.2);
      fov = 46 - 2 * Math.sin(s * Math.PI);
      rollDeg = 1.6 * Math.sin(s * Math.PI);
      break;
    }
    case 'pendulum_arc': {
      const swing = Math.sin((u - 0.5) * Math.PI);
      _pos.set(swing * 1.35, 1.72 + 0.12 * Math.cos(u * Math.PI), 2.95 - 0.18 * Math.abs(swing));
      _target.set(swing * 0.16, 1.18, -0.2);
      fov = 45;
      rollDeg = -2.2 * swing;
      break;
    }
    case 'reaction_closeup': {
      _pos.set(-0.46 + 0.24 * s, 1.56, 2.45 - 0.25 * s);
      _target.set(-0.36, 1.48, -0.68);
      fov = 41 - 1.5 * s;
      rollDeg = -1.6 * s;
      break;
    }
    case 'hero_low_angle': {
      _pos.set(-0.18 + 0.28 * s, 1.28 + 0.28 * s, 3.25 - 0.28 * s);
      _target.set(0.0, 1.35 + 0.05 * s, -0.22);
      fov = 46 - 3 * s;
      rollDeg = 2.0 * s;
      break;
    }
    case 'dutch_sweep':
    default: {
      const theta = 0.26 - 0.36 * s;
      const r = 3.55 - 0.72 * s;
      _pos.set(Math.sin(theta) * r - 0.12, 1.85 - 0.28 * s, Math.cos(theta) * r);
      _target.set(-0.22, 1.28 - 0.08 * s, -0.35);
      fov = 46 - 4 * s;
      rollDeg = 1.8 * Math.sin(u * Math.PI);
      break;
    }
  }

  if ((scene as { cameraTarget?: string }).cameraTarget === 'secondary' && activeBoxes && activeBoxes.length > 0) {
    activeBoxes[0].getCenter(_secCenter);
    _target.set(_secCenter.x * 0.85, Math.max(1.08, _secCenter.y + 0.14), _secCenter.z);
    if (preset === 'jump_punch_in') {
      if (u < 0.45) {
        const lu = smootherstep(u / 0.45);
        _pos.set(-0.32 + 0.22 * lu, 1.58, 0.28 - 0.2 * lu);
        fov = 44;
        rollDeg = -1.0 * lu;
      } else {
        const lu = (u - 0.45) / 0.55;
        hardSnap = true;
        _pos.set(-0.18 + 0.18 * lu, 1.54, -0.68 - 0.28 * lu);
        fov = 35;
        rollDeg = 2.2;
      }
    } else if (preset === 'whip_pan_fast') {
      hardSnap = u < 0.25;
      _pos.set(-0.85 + 1.65 * wh, 1.56, -0.35 - 0.25 * wh);
      fov = 43 + 4 * Math.sin(Math.min(1, u * 3.4) * Math.PI);
      rollDeg = -2.4 * wh;
    } else if (preset === 'tight_over_shoulder') {
      _pos.set(-0.52 + 0.24 * s, 1.56, 0.48 - 0.28 * s);
      _target.set(_secCenter.x * 0.85, Math.max(1.1, _secCenter.y + 0.14), _secCenter.z);
      fov = 39 - 2 * s;
      rollDeg = -1.4 * s;
    } else if (preset === 'top_down_insert') {
      _pos.set(0.18 - 0.28 * s, 2.24 - 0.24 * s, -0.82 - 0.25 * s);
      fov = 41 - 2.5 * s;
      rollDeg = 1.6 * Math.sin(u * Math.PI);
    } else if (preset === 'reaction_closeup') {
      _pos.set(-0.2 + 0.34 * s, 1.52, -0.45 - 0.45 * s);
      fov = 37 - 2.5 * s;
      rollDeg = -1.4 * s;
    } else if (preset === 'dolly_zoom') {
      _pos.set(0.12 - 0.18 * s, 1.56 - 0.06 * s, 0.25 - 0.85 * eo);
      fov = 44 - 5 * eo;
      rollDeg = 1.6 * Math.sin(eo * Math.PI * 0.75);
    } else {
      _pos.set(-0.38 + 0.58 * s, 1.52, 0.1 - 0.35 * s);
      fov = 42 - 2 * s;
      rollDeg = 1.2 * Math.sin(u * Math.PI);
    }
  }

  const camOv: CameraSceneOverride | undefined = overrides
    ? getCameraOverride(overrides, scene.id)
    : undefined;

  const hasManualCam =
    camOv &&
    (camOv.posDelta[0] !== 0 ||
      camOv.posDelta[1] !== 0 ||
      camOv.posDelta[2] !== 0 ||
      camOv.targetDelta[0] !== 0 ||
      camOv.targetDelta[1] !== 0 ||
      camOv.targetDelta[2] !== 0 ||
      camOv.fovDelta !== 0);

  const hasPunchIn = Boolean(camOv && camOv.punchInScale > 1.001);

  if (activeBoxes && activeBoxes.length > 0 && !hasManualCam && !hasPunchIn) {
    const clamped = clampCameraToSafeBoxes(_pos, _target, fov, 9 / 16, activeBoxes);
    fov = clamped.fov;
  }

  let punchSnapKey: string | undefined;
  let punchInActiveScale = 1;
  if (camOv && hasPunchIn) {
    const punchRes = calculatePunchInTransform(
      _pos,
      _target,
      fov,
      camOv.punchInScale,
      camOv.punchInEase,
      t - scene.start,
      camOv.punchInAtMs / 1000,
      camOv.punchInFocus,
      focusCtx,
    );
    fov = punchRes.fov;
    punchInActiveScale = punchRes.activeScale;
    if (punchRes.hardSnap) {
      hardSnap = true;
    }
    if (punchRes.triggered) {
      punchSnapKey = `${scene.id}:${camOv.punchInEase}:${camOv.punchInScale.toFixed(2)}:${camOv.punchInAtMs}`;
    }
  }

  if (camOv) {
    _pos.x += camOv.posDelta[0];
    _pos.y += camOv.posDelta[1];
    _pos.z += camOv.posDelta[2];
    _target.x += camOv.targetDelta[0];
    _target.y += camOv.targetDelta[1];
    _target.z += camOv.targetDelta[2];
    fov = THREE.MathUtils.clamp(fov + camOv.fovDelta, 20, 65);
    rollDeg = THREE.MathUtils.clamp(rollDeg + camOv.rollDelta, -20, 20);
  }

  _pos.x += shakeX;
  _pos.y += shakeY;

  const punchTag = punchInActiveScale > 1.001 ? ` · Punch ${punchInActiveScale.toFixed(2)}x` : '';
  const eqReadout = `P(${_pos.x.toFixed(2)}, ${_pos.y.toFixed(2)}, ${_pos.z.toFixed(2)}) · FOV ${fov.toFixed(1)}° · Roll ${rollDeg >= 0 ? '+' : ''}${rollDeg.toFixed(1)}°${punchTag}`;

  return {
    pos: _pos,
    target: _target,
    fov,
    rollRad: THREE.MathUtils.degToRad(rollDeg),
    scene,
    u,
    eqReadout,
    hardSnap,
    punchSnapKey,
    punchInActiveScale,
  };
}
