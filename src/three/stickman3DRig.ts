import * as THREE from 'three';
import type { CharacterAppearance, HeadgearStyle, HeldPropId } from '../story/studioTypes';
import type { ScientistDrawState, ScientistExpression } from './toonCast';
import { addScreenSpaceOutline, createToonGradient } from './shaders';

const INK_COLOR = 0x16121e;
const INK_CSS = '#16121e';
const HEAD_RX = 0.26;
const HEAD_RY = 0.245;
const HEAD_RZ = 0.23;

const DEFAULT_APPEARANCE: CharacterAppearance = {
  id: 'scientist_classic',
  name: 'Dr. Fleming (Lab Coat)',
  skinColor: '#fbf9f5',
  hairColor: '#6b4c3b',
  coatColor: '#f3f5f8',
  coatShadeColor: '#d4dde8',
  vestColor: '#1e7874',
  tieColor: '#d9483b',
  headgear: 'boater',
  hatColor: '#f0c669',
  hatBandColor: '#c93b3b',
  glasses: false,
  mustache: true,
};

let cachedToonGrad: THREE.DataTexture | null = null;
function getV2ToonGrad(): THREE.DataTexture {
  if (!cachedToonGrad) {
    cachedToonGrad = createToonGradient([115, 190, 255]);
  }
  return cachedToonGrad;
}

let cachedFaceAtlasTex: THREE.CanvasTexture | null = null;

/**
 * Generates a single 1024x1024 procedural Face Texture Atlas once at startup.
 * Upper 4x4 grid (rows 0..3): 16 Eye/Brow sets.
 * Lower 4x4 grid (rows 4..7): 16 Mouth/Viseme sets.
 * Swapping expressions updates UV coordinates only — zero GPU texture re-uploads.
 */
function getFaceAtlasTexture(): THREE.CanvasTexture {
  if (cachedFaceAtlasTex) return cachedFaceAtlasTex;

  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1152;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 1024, 1152);

  const cellW = 256;
  const cellH = 128;

  const strokeInk = (w = 8) => {
    ctx.strokeStyle = INK_CSS;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  };

  const drawEyeCell = (col: number, row: number, variant: string) => {
    const cx = col * cellW + cellW * 0.5;
    const cy = row * cellH + cellH * 0.56;
    const spread = 48;
    ctx.save();
    ctx.translate(cx, cy);

    // Brows
    strokeInk(9);
    if (variant === 'focused' || variant === 'thinking' || variant === 'shifty_left' || variant === 'shifty_right') {
      const browTilt = variant === 'shifty_left' ? -6 : variant === 'shifty_right' ? 6 : 0;
      ctx.beginPath();
      ctx.moveTo(-spread - 24, -34 + browTilt);
      ctx.lineTo(-spread + 18, variant === 'thinking' ? -38 : -24);
      ctx.moveTo(spread - 18, -24);
      ctx.lineTo(spread + 24, -36 - browTilt);
      ctx.stroke();
    } else if (variant === 'hyped' || variant === 'strained' || variant === 'angry' || variant === 'bloodshot') {
      ctx.beginPath();
      ctx.moveTo(-spread - 24, -40);
      ctx.lineTo(-spread + 18, -20);
      ctx.moveTo(spread - 18, -20);
      ctx.lineTo(spread + 24, -40);
      ctx.stroke();
    } else if (variant === 'exhausted') {
      ctx.beginPath();
      ctx.moveTo(-spread - 22, -24);
      ctx.lineTo(-spread + 18, -36);
      ctx.moveTo(spread - 18, -36);
      ctx.lineTo(spread + 22, -24);
      ctx.stroke();
    } else if (variant === 'shocked' || variant === 'eureka') {
      ctx.beginPath();
      ctx.moveTo(-spread - 22, -42);
      ctx.quadraticCurveTo(-spread, -56, -spread + 20, -40);
      ctx.moveTo(spread - 20, -40);
      ctx.quadraticCurveTo(spread, -56, spread + 22, -42);
      ctx.stroke();
    } else if (variant !== 'dizzy' && variant !== 'blink') {
      ctx.beginPath();
      ctx.moveTo(-spread - 20, -34);
      ctx.quadraticCurveTo(-spread, -42, -spread + 18, -34);
      ctx.moveTo(spread - 18, -34);
      ctx.quadraticCurveTo(spread, -42, spread + 20, -34);
      ctx.stroke();
    }

    // Eyes
    if (variant === 'blink') {
      strokeInk(10);
      ctx.beginPath();
      ctx.moveTo(-spread - 20, 4);
      ctx.lineTo(-spread + 20, 4);
      ctx.moveTo(spread - 20, 4);
      ctx.lineTo(spread + 20, 4);
      ctx.stroke();
    } else if (variant === 'strained') {
      strokeInk(10);
      ctx.beginPath();
      ctx.moveTo(-spread - 18, -12);
      ctx.lineTo(-spread + 14, 4);
      ctx.lineTo(-spread - 18, 18);
      ctx.moveTo(spread + 18, -12);
      ctx.lineTo(spread - 14, 4);
      ctx.lineTo(spread + 18, 18);
      ctx.stroke();
    } else if (variant === 'dizzy') {
      strokeInk(9);
      for (const sx of [-spread, spread]) {
        ctx.beginPath();
        ctx.moveTo(sx - 18, -16);
        ctx.lineTo(sx + 18, 16);
        ctx.moveTo(sx + 18, -16);
        ctx.lineTo(sx - 18, 16);
        ctx.stroke();
      }
    } else if (variant === 'happy' || variant === 'proud') {
      strokeInk(10);
      for (const sx of [-spread, spread]) {
        ctx.beginPath();
        ctx.ellipse(sx, 10, 19, 18, 0, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
      }
    } else if (variant === 'wink') {
      ctx.fillStyle = INK_CSS;
      ctx.beginPath();
      ctx.ellipse(-spread, 4, 15, 21, 0, 0, Math.PI * 2);
      ctx.fill();
      strokeInk(10);
      ctx.beginPath();
      ctx.ellipse(spread, 10, 19, 18, 0, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    } else if (variant === 'exhausted') {
      strokeInk(8);
      for (const sx of [-spread, spread]) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(sx, 2, 22, 18, 0, 0, Math.PI);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = INK_CSS;
        ctx.beginPath();
        ctx.arc(sx, 8, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (variant === 'smug') {
      strokeInk(8);
      for (const sx of [-spread, spread]) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(sx, 4, 20, 15, 0, 0, Math.PI);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = INK_CSS;
        ctx.beginPath();
        ctx.arc(sx + 4, 8, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (variant === 'shocked' || variant === 'eureka' || variant === 'hyped' || variant === 'bloodshot') {
      strokeInk(8);
      for (const sx of [-spread, spread]) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(sx, 4, 26, 30, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        if (variant === 'bloodshot') {
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.moveTo(sx - 20, -6);
          ctx.lineTo(sx - 10, -2);
          ctx.lineTo(sx - 15, 7);
          ctx.moveTo(sx + 20, 5);
          ctx.lineTo(sx + 10, 2);
          ctx.stroke();
        }

        ctx.fillStyle = INK_CSS;
        ctx.beginPath();
        ctx.arc(sx, 5, variant === 'hyped' ? 10 : 8, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (variant === 'shifty_left' || variant === 'shifty_right') {
      const pupilShift = variant === 'shifty_left' ? -11 : 11;
      strokeInk(8);
      for (const sx of [-spread, spread]) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(sx, 4, 22, 19, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = INK_CSS;
        ctx.beginPath();
        ctx.arc(sx + pupilShift, 4, 9.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // normal, focused, thinking, angry
      ctx.fillStyle = INK_CSS;
      const rx = variant === 'angry' ? 16 : 15;
      const ry = variant === 'angry' ? 17 : 21;
      for (const sx of [-spread, spread]) {
        ctx.beginPath();
        ctx.ellipse(sx, 4, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  };

  const drawMouthCell = (col: number, row: number, variant: string) => {
    const cx = col * cellW + cellW * 0.5;
    const cy = row * cellH + cellH * 0.52;
    ctx.save();
    ctx.translate(cx, cy);
    strokeInk(8);

    if (variant === 'neutral') {
      ctx.beginPath();
      ctx.moveTo(-22, 0);
      ctx.quadraticCurveTo(0, 8, 22, 0);
      ctx.stroke();
    } else if (variant === 'talk_small') {
      ctx.fillStyle = '#3a1a24';
      ctx.beginPath();
      ctx.ellipse(0, 4, 16, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (variant === 'talk_wide') {
      ctx.fillStyle = '#3a1a24';
      ctx.beginPath();
      ctx.ellipse(0, 4, 24, 20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.ellipse(0, 14, 13, 8, 0, 0, Math.PI);
      ctx.fill();
    } else if (variant === 'happy_smile') {
      ctx.beginPath();
      ctx.ellipse(0, -8, 26, 22, 0, 0.14 * Math.PI, 0.86 * Math.PI);
      ctx.stroke();
    } else if (variant === 'smug_grin') {
      ctx.beginPath();
      ctx.moveTo(-22, 4);
      ctx.quadraticCurveTo(6, 14, 28, -8);
      ctx.stroke();
    } else if (variant === 'proud_open' || variant === 'proud_talk') {
      const h = variant === 'proud_talk' ? 38 : 28;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-36, -8);
      ctx.quadraticCurveTo(0, h, 36, -8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (variant === 'shocked_o' || variant === 'shocked_wide') {
      const ry = variant === 'shocked_wide' ? 30 : 23;
      ctx.fillStyle = '#3a1a24';
      ctx.beginPath();
      ctx.ellipse(0, 4, 21, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (variant === 'strained_grit') {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(-34, -12, 68, 24, 9);
      ctx.fill();
      ctx.stroke();
      strokeInk(5);
      ctx.beginPath();
      ctx.moveTo(-30, 0);
      ctx.lineTo(30, 0);
      ctx.moveTo(-12, -12);
      ctx.lineTo(-12, 12);
      ctx.moveTo(12, -12);
      ctx.lineTo(12, 12);
      ctx.stroke();
    } else if (variant === 'hyped_shout' || variant === 'hyped_wide') {
      const ry = variant === 'hyped_wide' ? 29 : 23;
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.ellipse(0, 4, 34, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-20, -14, 40, 10);
    } else if (variant === 'exhausted_pant' || variant === 'exhausted_wide') {
      const ry = variant === 'exhausted_wide' ? 24 : 18;
      ctx.fillStyle = '#3a1a24';
      ctx.beginPath();
      ctx.ellipse(0, 4, 25, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fb7185';
      ctx.beginPath();
      ctx.ellipse(0, 15, 13, 10, 0, 0, Math.PI);
      ctx.fill();
      ctx.stroke();
    } else if (variant === 'thinking_wave') {
      ctx.beginPath();
      ctx.moveTo(-22, 4);
      ctx.quadraticCurveTo(-8, -4, 4, 4);
      ctx.quadraticCurveTo(14, 10, 24, 2);
      ctx.stroke();
    } else {
      // frown
      ctx.beginPath();
      ctx.moveTo(-22, 10);
      ctx.quadraticCurveTo(0, -6, 22, 10);
      ctx.stroke();
    }

    ctx.restore();
  };

  const eyeVariants = [
    ['normal', 'focused', 'thinking', 'happy'],
    ['proud', 'shocked', 'eureka', 'hyped'],
    ['strained', 'exhausted', 'blink', 'bloodshot'],
    ['dizzy', 'smug', 'angry', 'wink'],
    ['shifty_left', 'shifty_right', 'shifty_left', 'shifty_right'],
  ];
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 4; c++) {
      drawEyeCell(c, r, eyeVariants[r][c]);
    }
  }

  const mouthVariants = [
    ['neutral', 'talk_small', 'talk_wide', 'happy_smile'],
    ['smug_grin', 'proud_open', 'proud_talk', 'shocked_o'],
    ['shocked_wide', 'strained_grit', 'hyped_shout', 'hyped_wide'],
    ['exhausted_pant', 'exhausted_wide', 'thinking_wave', 'frown'],
  ];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      drawMouthCell(c, r + 5, mouthVariants[r][c]);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedFaceAtlasTex = tex;
  return tex;
}

function resolveEyeCell(
  expr: ScientistExpression,
  blink: boolean,
  pose?: ScientistDrawState['pose'],
  walkPhase = 0,
  eyeLookX?: number,
): [number, number] {
  if (blink) return [2, 2];
  if (typeof eyeLookX === 'number' && Math.abs(eyeLookX) > 0.22) {
    return eyeLookX < 0 ? [0, 4] : [1, 4];
  }
  if (pose === 'look_around') {
    return Math.sin(walkPhase * 2.1) < 0 ? [0, 4] : [1, 4];
  }
  switch (expr) {
    case 'focused':
      return [1, 0];
    case 'thinking':
      return [2, 0];
    case 'happy':
      return [3, 0];
    case 'proud':
      return [0, 1];
    case 'shocked':
      return [1, 1];
    case 'eureka':
      return [2, 1];
    case 'hyped':
      return [3, 1];
    case 'strained':
      return [0, 2];
    case 'exhausted':
      return [1, 2];
    default:
      return [0, 0];
  }
}

function resolveMouthCell(expr: ScientistExpression, talking: boolean): [number, number] {
  switch (expr) {
    case 'shocked':
      return talking ? [0, 7] : [3, 6];
    case 'strained':
      return [1, 7];
    case 'hyped':
      return talking ? [3, 7] : [2, 7];
    case 'exhausted':
      return talking ? [1, 8] : [0, 8];
    case 'eureka':
    case 'proud':
      return talking ? [2, 6] : [1, 6];
    case 'happy':
      return talking ? [1, 5] : [3, 5];
    case 'thinking':
      return talking ? [1, 5] : [2, 8];
    case 'focused':
    default:
      return talking ? [2, 5] : [0, 5];
  }
}

function createCurvedFacePlateGeometry(
  width: number,
  height: number,
  rx: number,
  ry: number,
  rz: number,
  yCenter: number,
  surfaceOffset = 0.011,
): THREE.BufferGeometry {
  const geom = new THREE.PlaneGeometry(width, height, 8, 4);
  const pos = geom.getAttribute('position');
  const uv = geom.getAttribute('uv');
  const unitUv = new Float32Array(uv.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const ly = pos.getY(i);
    const yAbs = yCenter + ly;
    const ny = Math.max(-0.92, Math.min(0.92, yAbs / ry));
    const sliceScale = Math.sqrt(Math.max(0.18, 1 - ny * ny));
    const theta = (lx / (rx * sliceScale)) * 0.92;
    const xOut = Math.sin(theta) * (rx * sliceScale + surfaceOffset);
    const zOut = Math.cos(theta) * (rz * sliceScale + surfaceOffset);
    pos.setXYZ(i, xOut, yAbs, zOut);
    unitUv[i * 2] = uv.getX(i);
    unitUv[i * 2 + 1] = uv.getY(i);
  }
  geom.userData.unitUv = unitUv;
  geom.computeVertexNormals();
  return geom;
}

function applyAtlasCellUV(geom: THREE.BufferGeometry, col: number, row: number): void {
  const unitUv = geom.userData.unitUv as Float32Array | undefined;
  if (!unitUv) return;
  const uv = geom.getAttribute('uv');
  const rowSpan = 1 / 9;
  const padU = 0.004;
  const padV = 0.003;
  const u0 = col * 0.25 + padU;
  const u1 = (col + 1) * 0.25 - padU;
  const v1 = 1 - row * rowSpan - padV;
  const v0 = 1 - (row + 1) * rowSpan + padV;
  for (let i = 0; i < uv.count; i++) {
    const ux = unitUv[i * 2];
    const uy = unitUv[i * 2 + 1];
    uv.setXY(i, u0 + (u1 - u0) * ux, v0 + (v1 - v0) * uy);
  }
  uv.needsUpdate = true;
}

interface LimbRig {
  upperPivot: THREE.Group;
  lowerPivot: THREE.Group;
  endPivot: THREE.Group;
  upperMesh: THREE.Mesh;
  jointMesh: THREE.Mesh;
  lowerMesh: THREE.Mesh;
  endMesh: THREE.Mesh;
}

const _lHandScratch = new THREE.Vector3();
const _rHandScratch = new THREE.Vector3();
const _barMidScratch = new THREE.Vector3();
const _qLowerScratch = new THREE.Quaternion();
const _desiredEulerScratch = new THREE.Euler();
const _qDesiredScratch = new THREE.Quaternion();

export class Stickman3DRig {
  public readonly root: THREE.Group;
  private readonly hipPivot: THREE.Group;
  private readonly torsoPivot: THREE.Group;
  private readonly neckPivot: THREE.Group;
  private readonly headPivot: THREE.Group;
  private readonly headSocket: THREE.Group;
  private readonly headMesh: THREE.Mesh;

  private readonly eyesPlate: THREE.Mesh;
  private readonly mouthPlate: THREE.Mesh;
  private readonly glassesGroup: THREE.Group;
  private readonly mustacheGroup: THREE.Group;
  private readonly sweatGroup: THREE.Group;

  private readonly hairShortGroup: THREE.Group;
  private readonly hairPonytailGroup: THREE.Group;
  private readonly ponytailPivot: THREE.Group;
  private readonly headgearMap: Record<Exclude<HeadgearStyle, 'none'>, THREE.Group>;

  private readonly coatGroup: THREE.Group;
  private readonly gymCropGroup: THREE.Group;
  private readonly gymTankGroup: THREE.Group;
  private readonly hoodieGroup: THREE.Group;

  private readonly leftArm: LimbRig;
  private readonly rightArm: LimbRig;
  private readonly leftLeg: LimbRig;
  private readonly rightLeg: LimbRig;

  private readonly leftSneakerGroup: THREE.Group;
  private readonly rightSneakerGroup: THREE.Group;
  private readonly leftClassicShoe: THREE.Mesh;
  private readonly rightClassicShoe: THREE.Mesh;

  private readonly rightPropMap: Record<Exclude<HeldPropId, 'none'>, THREE.Group>;
  private readonly leftDumbbellGroup: THREE.Group;
  private readonly twoHandBarbellGroup: THREE.Group;
  private readonly benchSupportGroup: THREE.Group;

  // Dynamic materials updated cleanly on appearance change
  private readonly skinMat: THREE.MeshToonMaterial;
  private readonly hairMat: THREE.MeshToonMaterial;
  private readonly coatMat: THREE.MeshToonMaterial;
  private readonly coatShadeMat: THREE.MeshToonMaterial;
  private readonly vestMat: THREE.MeshToonMaterial;
  private readonly tieMat: THREE.MeshToonMaterial;
  private readonly hatMat: THREE.MeshToonMaterial;
  private readonly hatBandMat: THREE.MeshToonMaterial;
  private readonly inkLimbMat: THREE.MeshToonMaterial;
  private readonly whiteDetailMat: THREE.MeshToonMaterial;
  private readonly sneakerAccentMat: THREE.MeshToonMaterial;

  private readonly disposables: { dispose: () => void }[] = [];
  private appearance: CharacterAppearance;
  private lastAppKey = '';
  private lastEyeCellKey = '';
  private lastMouthCellKey = '';

  constructor(appearance?: CharacterAppearance) {
    this.appearance = appearance ?? DEFAULT_APPEARANCE;
    const grad = getV2ToonGrad();

    const makeToon = (color: THREE.ColorRepresentation, extra?: Partial<THREE.MeshToonMaterialParameters>) => {
      const m = new THREE.MeshToonMaterial({ color, gradientMap: grad, ...extra });
      this.disposables.push(m);
      return m;
    };

    this.skinMat = makeToon(this.appearance.skinColor);
    this.hairMat = makeToon(this.appearance.hairColor);
    this.coatMat = makeToon(this.appearance.coatColor);
    this.coatShadeMat = makeToon(this.appearance.coatShadeColor);
    this.vestMat = makeToon(this.appearance.vestColor);
    this.tieMat = makeToon(this.appearance.tieColor);
    this.hatMat = makeToon(this.appearance.hatColor);
    this.hatBandMat = makeToon(this.appearance.hatBandColor);
    this.inkLimbMat = makeToon(INK_COLOR);
    this.whiteDetailMat = makeToon('#f8fafc');
    this.sneakerAccentMat = makeToon(this.appearance.coatColor);

    this.root = new THREE.Group();
    this.hipPivot = new THREE.Group();
    this.hipPivot.position.set(0, 0.56, 0);
    this.root.add(this.hipPivot);

    this.torsoPivot = new THREE.Group();
    this.hipPivot.add(this.torsoPivot);

    // ========================
    // 1. OUTFIT VARIANTS (Sculpted rounded capsules, no flat sharp-top tubes!)
    // ========================
    this.coatGroup = new THREE.Group();
    const coatMesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.155, 0.24, 8, 18),
      this.coatMat,
    );
    coatMesh.scale.set(1.04, 1.0, 0.86);
    coatMesh.position.y = 0.25;
    coatMesh.castShadow = true;
    coatMesh.receiveShadow = true;
    addScreenSpaceOutline(coatMesh, 2.4, INK_COLOR);
    this.coatGroup.add(coatMesh);

    const vestGeom = new THREE.ConeGeometry(0.084, 0.22, 3);
    vestGeom.rotateX(Math.PI);
    const vestMesh = new THREE.Mesh(vestGeom, this.vestMat);
    vestMesh.scale.set(1, 1, 0.22);
    vestMesh.position.set(0, 0.34, 0.132);
    addScreenSpaceOutline(vestMesh, 1.8, INK_COLOR);
    this.coatGroup.add(vestMesh);

    const bowL = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.052, 3), this.tieMat);
    bowL.rotation.z = -Math.PI / 2;
    bowL.scale.set(1, 1, 0.3);
    bowL.position.set(-0.028, 0.425, 0.148);
    const bowR = bowL.clone();
    bowR.rotation.z = Math.PI / 2;
    bowR.position.set(0.028, 0.425, 0.148);
    const bowKnot = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), this.tieMat);
    bowKnot.position.set(0, 0.425, 0.154);
    this.coatGroup.add(bowL, bowR, bowKnot);

    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.062, 0.018), this.whiteDetailMat);
    pocket.position.set(0.068, 0.31, 0.142);
    const penMat = makeToon('#0ea5e9');
    const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.042, 8), penMat);
    pen.position.set(0.068, 0.352, 0.145);
    this.coatGroup.add(pocket, pen);
    this.torsoPivot.add(this.coatGroup);

    // Gym Crop Top + Sleek Midriff + Athletic Shorts
    this.gymCropGroup = new THREE.Group();
    const shortsWaist = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.128, 0.04, 8, 16),
      this.vestMat,
    );
    shortsWaist.scale.set(1.04, 1.0, 0.88);
    shortsWaist.position.y = 0.02;
    shortsWaist.castShadow = true;
    addScreenSpaceOutline(shortsWaist, 2.2, INK_COLOR);
    this.gymCropGroup.add(shortsWaist);

    for (const side of [-1, 1]) {
      const cuff = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.064, 0.045, 6, 12),
        this.vestMat,
      );
      cuff.position.set(side * 0.072, -0.045, 0);
      cuff.castShadow = true;
      addScreenSpaceOutline(cuff, 2.0, INK_COLOR);
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(0.015, 0.1, 0.028),
        this.whiteDetailMat,
      );
      stripe.position.set(side * 0.132, -0.02, 0);
      this.gymCropGroup.add(cuff, stripe);
    }

    const midriff = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.098, 0.11, 8, 16),
      this.skinMat,
    );
    midriff.scale.set(1.02, 1.0, 0.86);
    midriff.position.y = 0.17;
    midriff.castShadow = true;
    addScreenSpaceOutline(midriff, 2.1, INK_COLOR);
    this.gymCropGroup.add(midriff);

    const cropTop = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.128, 0.12, 8, 18),
      this.coatMat,
    );
    cropTop.scale.set(1.06, 1.0, 0.86);
    cropTop.position.y = 0.34;
    cropTop.castShadow = true;
    addScreenSpaceOutline(cropTop, 2.3, INK_COLOR);
    this.gymCropGroup.add(cropTop);

    // Sleek sporty white V-collar trim
    for (const side of [-1, 1]) {
      const strapTrim = new THREE.Mesh(
        new THREE.BoxGeometry(0.022, 0.11, 0.02),
        this.whiteDetailMat,
      );
      strapTrim.position.set(side * 0.056, 0.405, 0.105);
      strapTrim.rotation.z = side * 0.36;
      this.gymCropGroup.add(strapTrim);
    }
    this.torsoPivot.add(this.gymCropGroup);

    // Gym Sleeveless Tank + Trunks
    this.gymTankGroup = new THREE.Group();
    const trunks = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.138, 0.05, 8, 16),
      this.vestMat,
    );
    trunks.scale.set(1.04, 1.0, 0.88);
    trunks.position.y = 0.02;
    trunks.castShadow = true;
    addScreenSpaceOutline(trunks, 2.2, INK_COLOR);
    this.gymTankGroup.add(trunks);

    const tankBody = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.142, 0.21, 8, 18),
      this.coatMat,
    );
    tankBody.scale.set(1.06, 1.0, 0.86);
    tankBody.position.y = 0.27;
    tankBody.castShadow = true;
    addScreenSpaceOutline(tankBody, 2.3, INK_COLOR);
    this.gymTankGroup.add(tankBody);
    this.torsoPivot.add(this.gymTankGroup);

    // Stealth Pullover Hoodie + Cowl + Kangaroo Pocket
    this.hoodieGroup = new THREE.Group();
    const hoodiePants = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.136, 0.05, 8, 16),
      this.vestMat,
    );
    hoodiePants.scale.set(1.04, 1.0, 0.88);
    hoodiePants.position.y = 0.02;
    hoodiePants.castShadow = true;
    addScreenSpaceOutline(hoodiePants, 2.2, INK_COLOR);
    this.hoodieGroup.add(hoodiePants);

    const hoodieTorso = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.156, 0.22, 8, 18),
      this.coatMat,
    );
    hoodieTorso.scale.set(1.06, 1.0, 0.88);
    hoodieTorso.position.y = 0.27;
    hoodieTorso.castShadow = true;
    hoodieTorso.receiveShadow = true;
    addScreenSpaceOutline(hoodieTorso, 2.4, INK_COLOR);
    this.hoodieGroup.add(hoodieTorso);

    const hoodieCowl = new THREE.Mesh(
      new THREE.TorusGeometry(0.115, 0.042, 10, 18),
      this.coatShadeMat,
    );
    hoodieCowl.rotation.x = Math.PI / 2 - 0.16;
    hoodieCowl.position.set(0, 0.455, -0.01);
    hoodieCowl.castShadow = true;
    addScreenSpaceOutline(hoodieCowl, 2.0, INK_COLOR);
    this.hoodieGroup.add(hoodieCowl);

    const kangarooPocket = new THREE.Mesh(
      new THREE.BoxGeometry(0.17, 0.1, 0.032),
      this.coatShadeMat,
    );
    kangarooPocket.position.set(0, 0.18, 0.145);
    addScreenSpaceOutline(kangarooPocket, 1.8, INK_COLOR);
    this.hoodieGroup.add(kangarooPocket);

    for (const side of [-1, 1]) {
      const stringMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.007, 0.007, 0.12, 6),
        this.tieMat,
      );
      stringMesh.position.set(side * 0.038, 0.37, 0.148);
      stringMesh.rotation.z = side * 0.06;
      this.hoodieGroup.add(stringMesh);
    }
    this.torsoPivot.add(this.hoodieGroup);

    // ========================
    // 2. NECK & VOLUMETRIC 3D HEAD + FLUSH FACE ATLAS + 2.5D LAYERS
    // ========================
    this.neckPivot = new THREE.Group();
    this.neckPivot.position.set(0, 0.46, 0);
    this.torsoPivot.add(this.neckPivot);

    const neckMesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.046, 0.045, 6, 10),
      this.inkLimbMat,
    );
    neckMesh.position.y = 0.035;
    neckMesh.castShadow = true;
    this.neckPivot.add(neckMesh);

    this.headPivot = new THREE.Group();
    this.headPivot.position.set(0, 0.275, 0);
    this.neckPivot.add(this.headPivot);

    // Explicit Head Socket parented to headPivot for all hair & headgear attachments
    this.headSocket = new THREE.Group();
    this.headPivot.add(this.headSocket);

    const headRx = HEAD_RX;
    const headRy = HEAD_RY;
    const headRz = HEAD_RZ;

    this.headMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 26, 22), this.skinMat);
    this.headMesh.scale.set(headRx, headRy, headRz);
    this.headMesh.castShadow = true;
    this.headMesh.receiveShadow = true;
    addScreenSpaceOutline(this.headMesh, 2.5, INK_COLOR);
    this.headPivot.add(this.headMesh);

    const atlasTex = getFaceAtlasTexture();
    const faceMat = new THREE.MeshBasicMaterial({
      map: atlasTex,
      transparent: true,
      alphaTest: 0.3,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.disposables.push(faceMat);

    const eyesGeom = createCurvedFacePlateGeometry(0.35, 0.155, headRx, headRy, headRz, 0.018);
    this.eyesPlate = new THREE.Mesh(eyesGeom, faceMat);
    this.headPivot.add(this.eyesPlate);

    const mouthGeom = createCurvedFacePlateGeometry(0.24, 0.125, headRx, headRy, headRz, -0.092);
    this.mouthPlate = new THREE.Mesh(mouthGeom, faceMat);
    this.headPivot.add(this.mouthPlate);

    // 3D Round Glasses
    this.glassesGroup = new THREE.Group();
    this.glassesGroup.position.set(0, 0.018, headRz + 0.015);
    const lensMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    this.disposables.push(lensMat);
    for (const side of [-1, 1]) {
      const rim = new THREE.Mesh(
        new THREE.TorusGeometry(0.058, 0.011, 8, 20),
        this.inkLimbMat,
      );
      rim.position.set(side * 0.072, 0, 0);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.054, 18), lensMat);
      lens.position.set(side * 0.072, 0, -0.002);
      this.glassesGroup.add(rim, lens);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.014, 0.012), this.inkLimbMat);
    this.glassesGroup.add(bridge);
    this.headPivot.add(this.glassesGroup);

    // 2.5D Sculpted Mustache
    this.mustacheGroup = new THREE.Group();
    this.mustacheGroup.position.set(0, -0.048, headRz + 0.014);
    for (const side of [-1, 1]) {
      const stacheWing = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.022, 0.055, 5, 10),
        this.hairMat,
      );
      stacheWing.rotation.z = side * 1.25;
      stacheWing.position.set(side * 0.038, -0.004, 0);
      addScreenSpaceOutline(stacheWing, 1.8, INK_COLOR);
      this.mustacheGroup.add(stacheWing);
    }
    this.headPivot.add(this.mustacheGroup);

    // 2.5D Sweat Drop Accent
    this.sweatGroup = new THREE.Group();
    this.sweatGroup.position.set(0.24, 0.1, 0.11);
    const sweatMat = makeToon('#67e8f9');
    const sweatCone = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.065, 10), sweatMat);
    addScreenSpaceOutline(sweatCone, 1.8, INK_COLOR);
    this.sweatGroup.add(sweatCone);
    this.sweatGroup.visible = false;
    this.headPivot.add(this.sweatGroup);

    // Hair: Short Tuft (clean crown accent, well above brow line!)
    this.hairShortGroup = new THREE.Group();
    const tuftConfigs: [number, number, number, number][] = [
      [-0.07, 0.215, 0.02, 0.095],
      [0.02, 0.235, 0.0, 0.105],
      [0.10, 0.205, 0.01, 0.085],
      [-0.01, 0.185, -0.12, 0.135],
    ];
    tuftConfigs.forEach(([x, y, z, r]) => {
      const s = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), this.hairMat);
      s.position.set(x, y, z);
      s.scale.set(1.12, 0.82, 0.96);
      s.castShadow = true;
      addScreenSpaceOutline(s, 2.2, INK_COLOR);
      this.hairShortGroup.add(s);
    });
    this.headSocket.add(this.hairShortGroup);

    // Hair: Sleek High Crown Cap + Swinging Ponytail (clean silhouette, zero side locks!)
    this.hairPonytailGroup = new THREE.Group();
    const hairDome = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.44),
      this.hairMat,
    );
    hairDome.scale.set(headRx + 0.011, headRy + 0.011, headRz + 0.011);
    hairDome.rotation.x = -0.28;
    hairDome.castShadow = true;
    addScreenSpaceOutline(hairDome, 2.3, INK_COLOR);
    this.hairPonytailGroup.add(hairDome);

    this.ponytailPivot = new THREE.Group();
    this.ponytailPivot.position.set(0, 0.05, -0.225);
    const scrunchie = new THREE.Mesh(
      new THREE.TorusGeometry(0.042, 0.018, 8, 16),
      this.hatBandMat,
    );
    addScreenSpaceOutline(scrunchie, 1.8, INK_COLOR);
    this.ponytailPivot.add(scrunchie);

    const tailUpper = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.054, 0.15, 6, 12),
      this.hairMat,
    );
    tailUpper.position.set(0, -0.11, -0.055);
    tailUpper.rotation.x = -0.32;
    tailUpper.castShadow = true;
    addScreenSpaceOutline(tailUpper, 2.2, INK_COLOR);

    const tailTip = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.21, 12), this.hairMat);
    tailTip.rotation.x = Math.PI - 0.12;
    tailTip.position.set(0, -0.29, -0.09);
    tailTip.castShadow = true;
    addScreenSpaceOutline(tailTip, 2.2, INK_COLOR);

    this.ponytailPivot.add(tailUpper, tailTip);
    this.hairPonytailGroup.add(this.ponytailPivot);
    this.headSocket.add(this.hairPonytailGroup);

    // 3D Headgear Socket (strictly parented inside headSocket so hats never clip or detach)
    this.headgearMap = this.buildHeadgearGroups();
    Object.values(this.headgearMap).forEach((g) => {
      g.visible = false;
      this.headSocket.add(g);
    });

    // ========================
    // 3. ARTICULATED 3D CAPSULE LIMBS & TUCKED SHOULDER/HIP SOCKETS
    // ========================
    this.leftArm = this.buildLimb(0.038, 0.155, 0.04, 0.036, 0.155, 0.052, this.skinMat, true);
    this.rightArm = this.buildLimb(0.038, 0.155, 0.04, 0.036, 0.155, 0.052, this.skinMat, true);
    this.leftArm.upperPivot.position.set(-0.152, 0.415, 0);
    this.rightArm.upperPivot.position.set(0.152, 0.415, 0);
    for (const shoulderPivot of [this.leftArm.upperPivot, this.rightArm.upperPivot]) {
      const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), this.inkLimbMat);
      shoulderCap.castShadow = true;
      shoulderPivot.add(shoulderCap);
    }
    this.torsoPivot.add(this.leftArm.upperPivot, this.rightArm.upperPivot);

    this.leftLeg = this.buildLimb(0.043, 0.215, 0.045, 0.041, 0.215, 0.042, this.inkLimbMat, false);
    this.rightLeg = this.buildLimb(0.043, 0.215, 0.045, 0.041, 0.215, 0.042, this.inkLimbMat, false);
    this.leftLeg.upperPivot.position.set(-0.095, 0, 0);
    this.rightLeg.upperPivot.position.set(0.095, 0, 0);
    for (const hipSocketCapPivot of [this.leftLeg.upperPivot, this.rightLeg.upperPivot]) {
      const hipCap = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), this.inkLimbMat);
      hipCap.castShadow = true;
      hipSocketCapPivot.add(hipCap);
    }
    this.hipPivot.add(this.leftLeg.upperPivot, this.rightLeg.upperPivot);

    // Shoes (Classic Capsules vs Athletic Sneakers)
    this.leftClassicShoe = this.leftLeg.endMesh;
    this.rightClassicShoe = this.rightLeg.endMesh;
    this.leftClassicShoe.scale.set(1.0, 0.72, 1.9);
    this.leftClassicShoe.position.set(0, 0.015, 0.038);
    this.rightClassicShoe.scale.set(1.0, 0.72, 1.9);
    this.rightClassicShoe.position.set(0, 0.015, 0.038);

    this.leftSneakerGroup = this.buildSneakerGroup();
    this.rightSneakerGroup = this.buildSneakerGroup();
    this.leftLeg.endPivot.add(this.leftSneakerGroup);
    this.rightLeg.endPivot.add(this.rightSneakerGroup);

    // ========================
    // 4. HAND-SOCKETED 3D PROPS
    // ========================
    this.rightPropMap = this.buildPropGroups();
    Object.values(this.rightPropMap).forEach((g) => {
      g.visible = false;
      this.rightArm.endPivot.add(g);
    });
    this.leftDumbbellGroup = this.buildDumbbellMesh();
    this.leftDumbbellGroup.visible = false;
    this.leftArm.endPivot.add(this.leftDumbbellGroup);

    this.twoHandBarbellGroup = this.buildBarbellMesh();
    this.twoHandBarbellGroup.visible = false;
    this.root.add(this.twoHandBarbellGroup);

    this.benchSupportGroup = this.buildBenchSupportGroup();
    this.benchSupportGroup.visible = false;
    this.root.add(this.benchSupportGroup);

    this.syncAppearance();
  }

  private buildLimb(
    upperR: number,
    upperLen: number,
    jointR: number,
    lowerR: number,
    lowerLen: number,
    endR: number,
    endMat: THREE.Material,
    isArm: boolean,
  ): LimbRig {
    const segSpan1 = upperLen + upperR * 1.4;
    const segSpan2 = lowerLen + lowerR * 1.4;

    const upperPivot = new THREE.Group();
    const upperMesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(upperR, upperLen, 6, 10),
      this.inkLimbMat,
    );
    upperMesh.position.y = -segSpan1 * 0.5;
    upperMesh.castShadow = true;
    upperPivot.add(upperMesh);

    const lowerPivot = new THREE.Group();
    lowerPivot.position.y = -segSpan1;
    upperPivot.add(lowerPivot);

    const jointMesh = new THREE.Mesh(new THREE.SphereGeometry(jointR, 10, 8), this.inkLimbMat);
    jointMesh.castShadow = true;
    lowerPivot.add(jointMesh);

    const lowerMesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(lowerR, lowerLen, 6, 10),
      this.inkLimbMat,
    );
    lowerMesh.position.y = -segSpan2 * 0.5;
    lowerMesh.castShadow = true;
    lowerPivot.add(lowerMesh);

    const endPivot = new THREE.Group();
    endPivot.position.y = -segSpan2;
    lowerPivot.add(endPivot);

    const endMesh = new THREE.Mesh(
      new THREE.SphereGeometry(endR, 12, 10),
      isArm ? endMat : this.inkLimbMat,
    );
    endMesh.castShadow = true;
    if (isArm) {
      addScreenSpaceOutline(endMesh, 2.0, INK_COLOR);
    }
    endPivot.add(endMesh);

    return {
      upperPivot,
      lowerPivot,
      endPivot,
      upperMesh,
      jointMesh,
      lowerMesh,
      endMesh,
    };
  }

  private buildSneakerGroup(): THREE.Group {
    const g = new THREE.Group();
    const upper = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.044, 0.08, 6, 10),
      this.whiteDetailMat,
    );
    upper.rotation.x = Math.PI / 2;
    upper.position.set(0, 0.036, 0.036);
    upper.castShadow = true;
    addScreenSpaceOutline(upper, 2.0, INK_COLOR);

    const sole = new THREE.Mesh(
      new THREE.BoxGeometry(0.095, 0.028, 0.175),
      this.sneakerAccentMat,
    );
    sole.position.set(0, 0.012, 0.036);
    sole.castShadow = true;
    addScreenSpaceOutline(sole, 1.8, INK_COLOR);

    const heel = new THREE.Mesh(
      new THREE.BoxGeometry(0.092, 0.056, 0.055),
      this.sneakerAccentMat,
    );
    heel.position.set(0, 0.038, -0.025);
    addScreenSpaceOutline(heel, 1.8, INK_COLOR);

    g.add(upper, sole, heel);
    return g;
  }

  private buildHeadgearGroups(): Record<Exclude<HeadgearStyle, 'none'>, THREE.Group> {
    // Boater (crown clears top skull cleanly; brim sits outside skull silhouette)
    const boater = new THREE.Group();
    boater.position.set(0, 0.218, 0);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.355, 0.365, 0.028, 26), this.hatMat);
    brim.castShadow = true;
    addScreenSpaceOutline(brim, 2.2, INK_COLOR);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.218, 0.145, 24), this.hatMat);
    crown.position.y = 0.082;
    crown.castShadow = true;
    addScreenSpaceOutline(crown, 2.2, INK_COLOR);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.220, 0.045, 24), this.hatBandMat);
    band.position.y = 0.036;
    boater.add(brim, crown, band);

    // Detective Fedora
    const detective = new THREE.Group();
    detective.position.set(0, 0.212, 0);
    const dBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.026, 26), this.hatMat);
    dBrim.castShadow = true;
    addScreenSpaceOutline(dBrim, 2.2, INK_COLOR);
    const dCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.220, 0.175, 24), this.hatMat);
    dCrown.position.y = 0.092;
    dCrown.castShadow = true;
    addScreenSpaceOutline(dCrown, 2.2, INK_COLOR);
    const dBand = new THREE.Mesh(new THREE.CylinderGeometry(0.212, 0.221, 0.038, 24), this.hatBandMat);
    dBand.position.y = 0.03;
    detective.add(dBrim, dCrown, dBand);

    // Baseball Cap (strictly concentric with head ellipsoid (HEAD_RX/Y/Z + 0.022) + crescent visor — zero skull clipping!)
    const cap = new THREE.Group();
    cap.rotation.x = -0.14;
    const capPhi = Math.PI * 0.40;
    const capDome = new THREE.Mesh(
      new THREE.SphereGeometry(1, 26, 16, 0, Math.PI * 2, 0, capPhi),
      this.hatMat,
    );
    capDome.scale.set(HEAD_RX + 0.022, HEAD_RY + 0.022, HEAD_RZ + 0.022);
    capDome.castShadow = true;
    addScreenSpaceOutline(capDome, 2.2, INK_COLOR);

    const capButton = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), this.hatBandMat);
    capButton.position.set(0, HEAD_RY + 0.024, 0);
    addScreenSpaceOutline(capButton, 1.8, INK_COLOR);

    const capRimY = (HEAD_RY + 0.022) * Math.cos(capPhi);
    const capRimTrim = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.014, 8, 28),
      this.hatBandMat,
    );
    capRimTrim.rotation.x = Math.PI / 2;
    capRimTrim.scale.set(
      (HEAD_RX + 0.022) * Math.sin(capPhi),
      (HEAD_RZ + 0.022) * Math.sin(capPhi),
      1,
    );
    capRimTrim.position.y = capRimY;

    // Crescent visor starting flush at cap rim so zero vertices enter the skull
    const visorShape = new THREE.Shape();
    const steps = 20;
    const maxA = Math.PI * 0.44;
    for (let i = 0; i <= steps; i++) {
      const t = -maxA + (i / steps) * (maxA * 2);
      const ox = (HEAD_RX + 0.015) * Math.sin(t);
      const oz = (HEAD_RZ + 0.012) * Math.cos(t) + 0.175 * Math.pow(Math.max(0, Math.cos(t)), 0.65);
      if (i === 0) visorShape.moveTo(ox, oz);
      else visorShape.lineTo(ox, oz);
    }
    for (let i = steps; i >= 0; i--) {
      const t = -maxA + (i / steps) * (maxA * 2);
      const ix = (HEAD_RX - 0.002) * Math.sin(t);
      const iz = (HEAD_RZ - 0.002) * Math.cos(t);
      visorShape.lineTo(ix, iz);
    }
    visorShape.closePath();

    const billGeom = new THREE.ExtrudeGeometry(visorShape, {
      depth: 0.016,
      bevelEnabled: false,
      curveSegments: 16,
    });
    billGeom.rotateX(Math.PI / 2);
    billGeom.translate(0, 0.008, 0);
    const capBill = new THREE.Mesh(billGeom, this.hatBandMat);
    capBill.position.set(0, capRimY + 0.004, 0);
    capBill.rotation.x = 0.05;
    capBill.castShadow = true;
    addScreenSpaceOutline(capBill, 2.0, INK_COLOR);
    cap.add(capDome, capButton, capRimTrim, capBill);

    // Chef Toque
    const chef = new THREE.Group();
    chef.position.set(0, 0.216, 0);
    const cBand = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.11, 22), this.hatMat);
    cBand.position.y = 0.05;
    addScreenSpaceOutline(cBand, 2.1, INK_COLOR);
    for (const [px, py, pz, r] of [
      [-0.1, 0.16, 0, 0.13],
      [0.1, 0.16, 0, 0.13],
      [0, 0.20, 0.02, 0.155],
    ]) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), this.hatMat);
      puff.position.set(px, py, pz);
      puff.castShadow = true;
      addScreenSpaceOutline(puff, 2.1, INK_COLOR);
      chef.add(puff);
    }
    chef.add(cBand);

    // Bandana (concentric with head ellipsoid + elliptical headband + back knot tails)
    const bandana = new THREE.Group();
    const bandPhi = Math.PI * 0.40;
    const bDome = new THREE.Mesh(
      new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, bandPhi),
      this.hatMat,
    );
    bDome.scale.set(HEAD_RX + 0.020, HEAD_RY + 0.020, HEAD_RZ + 0.020);
    addScreenSpaceOutline(bDome, 2.1, INK_COLOR);
    const bRimY = (HEAD_RY + 0.020) * Math.cos(bandPhi);
    const bRibbon = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 0.05, 24),
      this.hatBandMat,
    );
    bRibbon.scale.set(
      (HEAD_RX + 0.023) * Math.sin(bandPhi),
      1,
      (HEAD_RZ + 0.023) * Math.sin(bandPhi),
    );
    bRibbon.position.y = bRimY + 0.015;
    for (const side of [-1, 1]) {
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.14, 8), this.hatBandMat);
      tail.position.set(side * 0.036, bRimY - 0.02, -(HEAD_RZ + 0.035));
      tail.rotation.set(0.65, 0, side * 0.38);
      addScreenSpaceOutline(tail, 1.8, INK_COLOR);
      bandana.add(tail);
    }
    bandana.add(bDome, bRibbon);

    // Sci-Fi Visor (elliptically fitted around head + glasses clearance)
    const visor = new THREE.Group();
    visor.position.set(0, 0.022, 0);
    const visorMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.58,
    });
    this.disposables.push(visorMat);
    const visorArc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.268, 0.268, 0.125, 22, 1, true, -0.95, 1.9),
      visorMat,
    );
    visorArc.scale.set(1.06, 1.0, 0.96);
    addScreenSpaceOutline(visorArc, 1.9, INK_COLOR);
    visor.add(visorArc);

    return { boater, detective, cap, chef, bandana, visor };
  }

  private buildDumbbellMesh(): THREE.Group {
    const g = new THREE.Group();
    const steel = new THREE.MeshToonMaterial({ color: '#94a3b8', gradientMap: getV2ToonGrad() });
    const plate = new THREE.MeshToonMaterial({ color: '#1e293b', gradientMap: getV2ToonGrad() });
    const red = new THREE.MeshToonMaterial({ color: '#ef4444', gradientMap: getV2ToonGrad() });
    this.disposables.push(steel, plate, red);

    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.26, 10), steel);
    bar.rotation.z = Math.PI / 2;
    bar.castShadow = true;
    addScreenSpaceOutline(bar, 1.8, INK_COLOR);
    g.add(bar);

    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.052, 14), plate);
      w.rotation.z = Math.PI / 2;
      w.position.x = s * 0.105;
      w.castShadow = true;
      addScreenSpaceOutline(w, 2.0, INK_COLOR);
      const trim = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.058, 14), red);
      trim.rotation.z = Math.PI / 2;
      trim.position.x = s * 0.105;
      g.add(w, trim);
    }
    return g;
  }

  private buildBarbellMesh(): THREE.Group {
    const g = new THREE.Group();
    const chrome = new THREE.MeshToonMaterial({ color: '#cbd5e1', gradientMap: getV2ToonGrad() });
    const collar = new THREE.MeshToonMaterial({ color: '#475569', gradientMap: getV2ToonGrad() });
    const plateDark = new THREE.MeshToonMaterial({ color: '#1e293b', gradientMap: getV2ToonGrad() });
    const redPlate = new THREE.MeshToonMaterial({ color: '#ef4444', gradientMap: getV2ToonGrad() });
    const bluePlate = new THREE.MeshToonMaterial({ color: '#3b82f6', gradientMap: getV2ToonGrad() });
    this.disposables.push(chrome, collar, plateDark, redPlate, bluePlate);

    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 1.38, 12), chrome);
    bar.rotation.z = Math.PI / 2;
    bar.castShadow = true;
    addScreenSpaceOutline(bar, 1.8, INK_COLOR);
    g.add(bar);

    for (const s of [-1, 1]) {
      const innerCollar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.032, 0.036, 12),
        collar,
      );
      innerCollar.rotation.z = Math.PI / 2;
      innerCollar.position.x = s * 0.39;
      addScreenSpaceOutline(innerCollar, 1.8, INK_COLOR);

      const bigPlate = new THREE.Mesh(
        new THREE.CylinderGeometry(0.145, 0.145, 0.036, 18),
        plateDark,
      );
      bigPlate.rotation.z = Math.PI / 2;
      bigPlate.position.x = s * 0.44;
      bigPlate.castShadow = true;
      addScreenSpaceOutline(bigPlate, 2.1, INK_COLOR);

      const midPlate = new THREE.Mesh(
        new THREE.CylinderGeometry(0.115, 0.115, 0.032, 18),
        redPlate,
      );
      midPlate.rotation.z = Math.PI / 2;
      midPlate.position.x = s * 0.49;
      midPlate.castShadow = true;
      addScreenSpaceOutline(midPlate, 1.9, INK_COLOR);

      const outerPlate = new THREE.Mesh(
        new THREE.CylinderGeometry(0.084, 0.084, 0.028, 16),
        bluePlate,
      );
      outerPlate.rotation.z = Math.PI / 2;
      outerPlate.position.x = s * 0.535;
      outerPlate.castShadow = true;
      addScreenSpaceOutline(outerPlate, 1.8, INK_COLOR);

      const endCap = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.03, 12), collar);
      endCap.rotation.z = Math.PI / 2;
      endCap.position.x = s * 0.575;
      g.add(innerCollar, bigPlate, midPlate, outerPlate, endCap);
    }
    return g;
  }

  private buildBenchSupportGroup(): THREE.Group {
    const g = new THREE.Group();
    const padMat = new THREE.MeshToonMaterial({ color: '#1e293b', gradientMap: getV2ToonGrad() });
    const frameMat = new THREE.MeshToonMaterial({ color: '#64748b', gradientMap: getV2ToonGrad() });
    const accentMat = new THREE.MeshToonMaterial({ color: '#ef4444', gradientMap: getV2ToonGrad() });
    this.disposables.push(padMat, frameMat, accentMat);

    // Padded backrest + seat cushion supporting supine torso without clipping
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.078, 0.94), padMat);
    pad.position.set(0, 0.305, -0.49);
    pad.castShadow = true;
    pad.receiveShadow = true;
    addScreenSpaceOutline(pad, 2.0, INK_COLOR);

    const trimStripe = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.018, 0.92), accentMat);
    trimStripe.position.set(0, 0.275, -0.49);

    const spineBeam = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.055, 0.84), frameMat);
    spineBeam.position.set(0, 0.24, -0.49);
    addScreenSpaceOutline(spineBeam, 1.8, INK_COLOR);

    // Front & rear steel stanchions resting flush on y = 0
    for (const zPos of [-0.14, -0.84]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.24, 0.075), frameMat);
      post.position.set(0, 0.12, zPos);
      post.castShadow = true;
      addScreenSpaceOutline(post, 1.8, INK_COLOR);

      const footBar = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.04, 0.065), frameMat);
      footBar.position.set(0, 0.02, zPos);
      footBar.castShadow = true;
      addScreenSpaceOutline(footBar, 1.8, INK_COLOR);
      g.add(post, footBar);
    }

    g.add(pad, trimStripe, spineBeam);
    return g;
  }

  private buildPropGroups(): Record<Exclude<HeldPropId, 'none'>, THREE.Group> {
    const grad = getV2ToonGrad();
    const mt = (color: THREE.ColorRepresentation, extra?: Partial<THREE.MeshToonMaterialParameters>) => {
      const m = new THREE.MeshToonMaterial({ color, gradientMap: grad, ...extra });
      this.disposables.push(m);
      return m;
    };

    // Magnifier
    const magnifier = new THREE.Group();
    const mStem = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.18, 10), mt('#6b4c3b'));
    mStem.position.y = 0.09;
    addScreenSpaceOutline(mStem, 1.9, INK_COLOR);
    const mRing = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.016, 10, 22), mt('#475569'));
    mRing.position.y = 0.25;
    addScreenSpaceOutline(mRing, 2.0, INK_COLOR);
    const mGlass = new THREE.Mesh(
      new THREE.CircleGeometry(0.08, 18),
      mt('#a5f3fc', { transparent: true, opacity: 0.55 }),
    );
    mGlass.position.y = 0.25;
    magnifier.add(mStem, mRing, mGlass);

    // Suitcase
    const suitcase = new THREE.Group();
    const scBox = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.20, 0.11), mt('#9a5b32'));
    scBox.position.y = -0.14;
    scBox.castShadow = true;
    addScreenSpaceOutline(scBox, 2.2, INK_COLOR);
    const scHandle = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.011, 8, 14, Math.PI), mt('#1e293b'));
    scHandle.position.y = -0.04;
    suitcase.add(scBox, scHandle);

    // Mug
    const mug = new THREE.Group();
    const mugBody = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.052, 0.13, 14), mt('#e2e8f0'));
    mugBody.position.y = 0.03;
    mugBody.castShadow = true;
    addScreenSpaceOutline(mugBody, 2.0, INK_COLOR);
    const mugEar = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.009, 8, 14), mt('#cbd5e1'));
    mugEar.position.set(0.055, 0.03, 0);
    mug.add(mugBody, mugEar);

    // Glowing Penicillin Bottle
    const penicillin = new THREE.Group();
    const pBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.072, 0.076, 0.18, 16),
      mt('#fbbf24', { emissive: '#f59e0b', emissiveIntensity: 0.45 }),
    );
    pBody.position.y = 0.09;
    pBody.castShadow = true;
    addScreenSpaceOutline(pBody, 2.1, INK_COLOR);
    const pCap = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.05, 12), mt('#d97706'));
    pCap.position.y = 0.20;
    addScreenSpaceOutline(pCap, 1.9, INK_COLOR);
    penicillin.add(pBody, pCap);

    // Laptop
    const laptop = new THREE.Group();
    const lBase = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.16), mt('#64748b'));
    addScreenSpaceOutline(lBase, 1.9, INK_COLOR);
    const lScreen = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.15, 0.016), mt('#1e293b'));
    lScreen.position.set(0, 0.08, -0.075);
    lScreen.rotation.x = -0.2;
    addScreenSpaceOutline(lScreen, 1.9, INK_COLOR);
    laptop.add(lBase, lScreen);

    // Spyglass
    const spyglass = new THREE.Group();
    const spTube = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.024, 0.26, 12), mt('#eab308'));
    spTube.rotation.x = Math.PI / 2;
    spTube.position.z = 0.12;
    addScreenSpaceOutline(spTube, 1.9, INK_COLOR);
    spyglass.add(spTube);

    // Microphone
    const microphone = new THREE.Group();
    const micStem = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.014, 0.17, 10), mt('#27272a'));
    micStem.position.y = 0.08;
    addScreenSpaceOutline(micStem, 1.8, INK_COLOR);
    const micHead = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), mt('#94a3b8'));
    micHead.position.y = 0.19;
    addScreenSpaceOutline(micHead, 2.0, INK_COLOR);
    microphone.add(micStem, micHead);

    // Flashlight
    const flashlight = new THREE.Group();
    const flTube = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.022, 0.18, 12), mt('#475569'));
    flTube.rotation.x = Math.PI / 2;
    flTube.position.z = 0.08;
    addScreenSpaceOutline(flTube, 1.9, INK_COLOR);
    const flHead = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.025, 0.05, 12), mt('#fef08a'));
    flHead.rotation.x = Math.PI / 2;
    flHead.position.z = 0.19;
    addScreenSpaceOutline(flHead, 1.9, INK_COLOR);
    flashlight.add(flTube, flHead);

    // Dumbbell
    const dumbbell = this.buildDumbbellMesh();
    // Placeholder node so HeldPropId map remains complete (2-hand barbell lives in twoHandBarbellGroup)
    const barbell = new THREE.Group();

    const mb = (color: THREE.ColorRepresentation, doubleSide = true) => {
      const m = new THREE.MeshBasicMaterial({
        color,
        side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
      });
      this.disposables.push(m);
      return m;
    };

    // Smartphone (sits cleanly above/in front of palm sphere so screen & lens stay 100% unobstructed)
    const smartphone = new THREE.Group();
    smartphone.position.set(0, 0.115, 0.048);
    const phBody = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.225, 0.024), mt('#475569'));
    phBody.castShadow = true;
    addScreenSpaceOutline(phBody, 2.1, INK_COLOR);

    const phScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.105, 0.19), mb('#38bdf8'));
    phScreen.position.set(0, 0, 0.014);

    const phCard = new THREE.Mesh(new THREE.PlaneGeometry(0.082, 0.075), mb('#f8fafc'));
    phCard.position.set(0, 0.025, 0.016);

    const phRec = new THREE.Mesh(new THREE.CircleGeometry(0.012, 10), mb('#ef4444'));
    phRec.position.set(-0.028, 0.075, 0.016);

    const phCamBump = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.048, 0.01), mt('#0f172a'));
    phCamBump.position.set(-0.025, 0.068, -0.014);
    const phLens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.008, 12),
      mb('#93c5fd', false),
    );
    phLens.rotation.x = Math.PI / 2;
    phLens.position.set(-0.025, 0.068, -0.02);

    smartphone.add(phBody, phScreen, phCard, phRec, phCamBump, phLens);

    return {
      magnifier,
      suitcase,
      mug,
      penicillin,
      laptop,
      spyglass,
      microphone,
      flashlight,
      dumbbell,
      barbell,
      smartphone,
    };
  }

  public setAppearance(appearance?: CharacterAppearance): void {
    this.appearance = appearance ?? DEFAULT_APPEARANCE;
    this.syncAppearance();
  }

  private syncAppearance(): void {
    const app = this.appearance;
    const key = `${app.id}:${app.skinColor}:${app.hairColor}:${app.coatColor}:${app.coatShadeColor}:${app.vestColor}:${app.tieColor}:${app.headgear}:${app.hatColor}:${app.hatBandColor}:${app.glasses}:${app.mustache}:${app.outfitStyle ?? 'coat'}:${app.hairStyle ?? 'short'}`;
    if (key === this.lastAppKey) return;
    this.lastAppKey = key;

    this.skinMat.color.set(app.skinColor);
    this.hairMat.color.set(app.hairColor);
    this.coatMat.color.set(app.coatColor);
    this.coatShadeMat.color.set(app.coatShadeColor);
    this.vestMat.color.set(app.vestColor);
    this.tieMat.color.set(app.tieColor);
    this.hatMat.color.set(app.hatColor);
    this.hatBandMat.color.set(app.hatBandColor);
    this.sneakerAccentMat.color.set(app.coatColor);

    const outfit = app.outfitStyle ?? 'coat';
    this.coatGroup.visible = outfit === 'coat';
    this.gymCropGroup.visible = outfit === 'gym_crop';
    this.gymTankGroup.visible = outfit === 'gym_tank';
    this.hoodieGroup.visible = outfit === 'hoodie';

    const showSkinHands = outfit === 'gym_crop' || outfit === 'gym_tank';
    const handMat = showSkinHands ? this.skinMat : this.inkLimbMat;
    this.leftArm.endMesh.material = handMat;
    this.rightArm.endMesh.material = handMat;

    const showSneakers = outfit === 'gym_crop';
    this.leftSneakerGroup.visible = showSneakers;
    this.rightSneakerGroup.visible = showSneakers;
    this.leftClassicShoe.visible = !showSneakers;
    this.rightClassicShoe.visible = !showSneakers;

    const shoulderX =
      outfit === 'gym_crop'
        ? 0.142
        : outfit === 'gym_tank'
          ? 0.152
          : outfit === 'hoodie'
            ? 0.166
            : 0.162;
    this.leftArm.upperPivot.position.x = -shoulderX;
    this.rightArm.upperPivot.position.x = shoulderX;

    this.glassesGroup.visible = app.glasses;
    this.mustacheGroup.visible = app.mustache;

    const hStyle = app.hairStyle ?? 'short';
    this.hairShortGroup.visible = hStyle === 'short';
    this.hairPonytailGroup.visible = hStyle === 'ponytail';
  }

  public getHeadSocket(): THREE.Group {
    return this.headSocket;
  }

  public getHeadWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateWorldMatrix(true, false);
    this.headMesh.updateWorldMatrix(true, false);
    return this.headMesh.getWorldPosition(out);
  }

  public getChestWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    this.torsoPivot.updateWorldMatrix(true, false);
    out.set(0, 0.34, 0);
    return this.torsoPivot.localToWorld(out);
  }

  public getPropWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    if (this.twoHandBarbellGroup.visible) {
      this.twoHandBarbellGroup.updateWorldMatrix(true, false);
      return this.twoHandBarbellGroup.getWorldPosition(out);
    }
    this.rightArm.endPivot.updateWorldMatrix(true, false);
    return this.rightArm.endPivot.getWorldPosition(out);
  }

  public update(state: ScientistDrawState): void {
    const app = state.appearance ?? this.appearance;
    if (app !== this.appearance) {
      this.appearance = app;
      this.syncAppearance();
    }

    // Rotate character root to true 3D facingYaw (facing +Z when facingYaw === 0)
    this.root.rotation.y = state.facingYaw;

    // Squash & Stretch at root
    const sqY = Math.max(0.75, state.squashY || 1);
    const sqXZ = 1 / Math.sqrt(sqY);
    this.root.scale.set(sqXZ, sqY, sqXZ);

    // Update Face Atlas UVs (zero texture uploads!)
    const [eCol, eRow] = resolveEyeCell(
      state.expression,
      state.blink,
      state.pose,
      state.walkPhase,
      state.eyeLookX,
    );
    const eKey = `${eCol}:${eRow}`;
    if (eKey !== this.lastEyeCellKey) {
      this.lastEyeCellKey = eKey;
      applyAtlasCellUV(this.eyesPlate.geometry, eCol, eRow);
    }

    const talking = state.talkPulse > 0.45;
    const [mCol, mRow] = resolveMouthCell(state.expression, talking);
    const mKey = `${mCol}:${mRow}`;
    if (mKey !== this.lastMouthCellKey) {
      this.lastMouthCellKey = mKey;
      applyAtlasCellUV(this.mouthPlate.geometry, mCol, mRow);
    }

    this.sweatGroup.visible =
      state.expression === 'shocked' ||
      state.expression === 'strained' ||
      state.expression === 'exhausted';

    // Headgear visibility + suppress spiky short-hair tufts underneath solid hats so hair never clips
    const showCustomHeadgear =
      (state.hat || (app.headgear !== 'none' && app.headgear !== 'boater')) &&
      app.headgear !== 'none';
    for (const [hKey, hGroup] of Object.entries(this.headgearMap)) {
      hGroup.visible = showCustomHeadgear && hKey === app.headgear;
    }
    const hStyle = app.hairStyle ?? 'short';
    const hasSolidHat = showCustomHeadgear && app.headgear !== 'visor';
    this.hairShortGroup.visible = hStyle === 'short' && !hasSolidHat;
    this.hairPonytailGroup.visible = hStyle === 'ponytail';

    // Held prop & bench support visibility
    for (const [pKey, pGroup] of Object.entries(this.rightPropMap)) {
      pGroup.visible = pKey !== 'barbell' && state.prop === pKey;
    }
    this.leftDumbbellGroup.visible = state.prop === 'dumbbell' && state.pose === 'lift';
    this.twoHandBarbellGroup.visible = state.prop === 'barbell';
    this.benchSupportGroup.visible = state.pose === 'bench_press';

    // Reset default limb & face rotations
    this.hipPivot.position.set(0, 0.56, 0);
    this.hipPivot.rotation.set(0, 0, 0);
    this.torsoPivot.rotation.set(state.torsoLean * 0.85, 0, 0);
    this.neckPivot.rotation.set(0, 0, 0);
    this.headPivot.rotation.set(0, 0, state.headTilt);
    this.eyesPlate.rotation.set(0, typeof state.eyeLookX === 'number' ? state.eyeLookX * 0.11 : 0, 0);

    this.leftLeg.upperPivot.scale.set(1, 1, 1);
    this.rightLeg.upperPivot.scale.set(1, 1, 1);
    this.leftLeg.endPivot.scale.set(1, 1, 1);
    this.rightLeg.endPivot.scale.set(1, 1, 1);
    this.leftLeg.upperPivot.rotation.set(0, 0, 0.04);
    this.rightLeg.upperPivot.rotation.set(0, 0, -0.04);
    this.leftLeg.lowerPivot.rotation.set(0, 0, 0);
    this.rightLeg.lowerPivot.rotation.set(0, 0, 0);

    this.leftArm.upperPivot.rotation.set(0.08, 0, -0.18);
    this.leftArm.lowerPivot.rotation.set(-0.22, 0, 0);
    this.rightArm.upperPivot.rotation.set(0.08, 0, 0.18);
    this.rightArm.lowerPivot.rotation.set(-0.22, 0, 0);
    this.rightArm.endPivot.rotation.set(0, 0, 0);
    this.ponytailPivot.rotation.set(Math.sin(state.walkPhase * 0.8) * 0.1, 0, Math.sin(state.walkPhase * 0.6) * 0.08);

    const wp = state.walkPhase;
    const isMovingPose =
      state.pose === 'rush' || state.pose === 'cardio_run' || state.pose === 'flee_run';

    if (isMovingPose) {
      const freq = state.pose === 'flee_run' ? 1.45 : 1.0;
      const stride = Math.sin(wp * freq);
      const amp = state.pose === 'rush' ? 0.68 : 0.82;
      this.hipPivot.position.y = 0.56 + Math.abs(Math.cos(wp * freq)) * 0.035;
      this.torsoPivot.rotation.x = state.pose === 'flee_run' ? 0.36 : 0.24;
      this.leftLeg.upperPivot.rotation.x = -stride * amp;
      this.rightLeg.upperPivot.rotation.x = stride * amp;
      this.leftLeg.lowerPivot.rotation.x = Math.max(0, stride) * 0.85;
      this.rightLeg.lowerPivot.rotation.x = Math.max(0, -stride) * 0.85;
      this.leftArm.upperPivot.rotation.x = stride * 0.85;
      this.rightArm.upperPivot.rotation.x = -stride * 0.85;
      this.leftArm.lowerPivot.rotation.x = -1.1;
      this.rightArm.lowerPivot.rotation.x = -1.1;
      this.ponytailPivot.rotation.x = 0.42 + Math.abs(stride) * 0.22;
    } else if (state.pose === 'walk') {
      const stride = Math.sin(wp * 0.95);
      this.hipPivot.position.y = 0.56 + Math.abs(Math.cos(wp * 0.95)) * 0.02;
      this.hipPivot.rotation.z = stride * 0.028;
      this.torsoPivot.rotation.x = 0.06;
      this.leftLeg.upperPivot.rotation.x = -stride * 0.48;
      this.rightLeg.upperPivot.rotation.x = stride * 0.48;
      this.leftLeg.lowerPivot.rotation.x = Math.max(0, stride) * 0.55;
      this.rightLeg.lowerPivot.rotation.x = Math.max(0, -stride) * 0.55;
      this.leftArm.upperPivot.rotation.x = stride * 0.42;
      this.rightArm.upperPivot.rotation.x = -stride * 0.42;
      this.leftArm.lowerPivot.rotation.x = -0.35;
      this.rightArm.lowerPivot.rotation.x = -0.35;
      this.ponytailPivot.rotation.x = 0.16 + Math.abs(stride) * 0.1;
    } else if (state.pose === 'yoga_bend') {
      const breathe = Math.sin(wp * 0.7);
      this.hipPivot.position.set(0, 0.822 + breathe * 0.01, -0.08);
      this.leftLeg.upperPivot.scale.set(1, 1.48, 1);
      this.rightLeg.upperPivot.scale.set(1, 1.48, 1);
      this.leftLeg.endPivot.scale.set(1, 1 / 1.48, 1);
      this.rightLeg.endPivot.scale.set(1, 1 / 1.48, 1);

      const bendAngle = 2.18 + breathe * 0.04;
      this.torsoPivot.rotation.x = bendAngle;
      this.headPivot.rotation.x = 0.28 + breathe * 0.03;
      this.leftArm.upperPivot.rotation.set(-bendAngle + 0.14, 0, -0.1);
      this.rightArm.upperPivot.rotation.set(-bendAngle + 0.14, 0, 0.1);
      this.leftArm.lowerPivot.rotation.set(-0.1, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-0.1, 0, 0);
      this.ponytailPivot.rotation.x = -bendAngle - 0.15;
    } else if (state.pose === 'inspect') {
      this.torsoPivot.rotation.x = 0.12;
      this.rightArm.upperPivot.rotation.set(-0.92, -0.18, 0.16);
      this.rightArm.lowerPivot.rotation.set(-0.85, 0, 0);
      this.leftArm.upperPivot.rotation.set(0.14, 0, -0.18);
    } else if (state.pose === 'stack') {
      const reach = Math.sin(wp) * 0.12;
      this.torsoPivot.rotation.x = 0.08;
      this.leftArm.upperPivot.rotation.set(-0.85 + reach, 0.24, -0.1);
      this.rightArm.upperPivot.rotation.set(-0.92 - reach, -0.24, 0.1);
      this.leftArm.lowerPivot.rotation.set(-0.75, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-0.75, 0, 0);
    } else if (state.pose === 'drop_jaw') {
      this.torsoPivot.rotation.x = -0.14;
      this.headPivot.rotation.x = -0.12;
      this.leftArm.upperPivot.rotation.set(-1.35, 0.35, -0.45);
      this.leftArm.lowerPivot.rotation.set(-1.25, 0, 0);
      this.rightArm.upperPivot.rotation.set(-0.65, -0.25, 0.42);
      this.rightArm.lowerPivot.rotation.set(-0.85, 0, 0);
    } else if (state.pose === 'scratch') {
      this.headPivot.rotation.z = 0.14;
      this.rightArm.upperPivot.rotation.set(-1.75, -0.25, 0.85);
      this.rightArm.lowerPivot.rotation.set(-1.65, 0, -0.4);
    } else if (state.pose === 'point_up' || state.pose === 'present') {
      this.torsoPivot.rotation.x = -0.08;
      this.rightArm.upperPivot.rotation.set(-1.55, 0, 0.35);
      this.rightArm.lowerPivot.rotation.set(-0.35, 0, 0);
      this.leftArm.upperPivot.rotation.set(0.18, 0, -0.26);
    } else if (state.pose === 'lift') {
      const curl = Math.sin(wp) * 0.5 + 0.5;
      this.leftLeg.upperPivot.rotation.z = 0.14;
      this.rightLeg.upperPivot.rotation.z = -0.14;
      this.leftArm.upperPivot.rotation.set(-0.35 - curl * 0.45, 0, -0.35);
      this.rightArm.upperPivot.rotation.set(-0.35 - curl * 0.45, 0, 0.35);
      this.leftArm.lowerPivot.rotation.set(-0.45 - curl * 1.45, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-0.45 - curl * 1.45, 0, 0);
    } else if (state.pose === 'bench_press') {
      const press = 0.5 - 0.5 * Math.cos(wp);
      this.hipPivot.position.set(0, 0.45, -0.14);
      this.torsoPivot.rotation.set(-Math.PI * 0.5 + 0.04, 0, 0);
      this.headPivot.rotation.set(0.22, 0, state.headTilt);

      // Feet planted wide on floor, knees bent over bench edge
      this.leftLeg.upperPivot.rotation.set(-1.32, 0, 0.16);
      this.rightLeg.upperPivot.rotation.set(-1.32, 0, -0.16);
      this.leftLeg.lowerPivot.rotation.set(1.36, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(1.36, 0, 0);

      // Vertical bar press from chest hover to full lockout
      const upperX = THREE.MathUtils.lerp(-0.74, -1.60, press);
      const flareZ = THREE.MathUtils.lerp(0.54, 0.14, press);
      const elbowX = THREE.MathUtils.lerp(-1.38, -0.06, press);
      this.leftArm.upperPivot.rotation.set(upperX, 0, -flareZ);
      this.rightArm.upperPivot.rotation.set(upperX, 0, flareZ);
      this.leftArm.lowerPivot.rotation.set(elbowX, 0, 0);
      this.rightArm.lowerPivot.rotation.set(elbowX, 0, 0);
      this.ponytailPivot.rotation.x = 0.35;
    } else if (state.pose === 'deadlift') {
      const lift = 0.5 - 0.5 * Math.cos(wp);
      const hipY = THREE.MathUtils.lerp(0.48, 0.56, lift);
      const hipZ = THREE.MathUtils.lerp(-0.11, 0, lift);
      this.hipPivot.position.set(0, hipY, hipZ);

      const torsoX = THREE.MathUtils.lerp(0.95, -0.04, lift);
      this.torsoPivot.rotation.set(torsoX, 0, 0);
      this.headPivot.rotation.set(THREE.MathUtils.lerp(-0.58, 0.04, lift), 0, state.headTilt);

      const thighX = THREE.MathUtils.lerp(-0.62, -0.04, lift);
      const kneeX = THREE.MathUtils.lerp(0.92, 0.05, lift);
      this.leftLeg.upperPivot.rotation.set(thighX, 0, 0.11);
      this.rightLeg.upperPivot.rotation.set(thighX, 0, -0.11);
      this.leftLeg.lowerPivot.rotation.set(kneeX, 0, 0);
      this.rightLeg.lowerPivot.rotation.set(kneeX, 0, 0);

      // Arms hang vertically downward in front of shins/thighs to grip the barbell
      const armX = -torsoX - THREE.MathUtils.lerp(0.11, 0.09, lift);
      this.leftArm.upperPivot.rotation.set(armX, 0, -0.09);
      this.rightArm.upperPivot.rotation.set(armX, 0, 0.09);
      this.leftArm.lowerPivot.rotation.set(-0.06, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-0.06, 0, 0);
      this.ponytailPivot.rotation.x = -torsoX * 0.45 + 0.12;
    } else if (state.pose === 'punch') {
      const jab = Math.sin(wp);
      const rExt = Math.max(0, jab);
      const lExt = Math.max(0, -jab);
      this.torsoPivot.rotation.y = jab * 0.22;
      this.leftArm.upperPivot.rotation.set(-0.9 - lExt * 0.55, 0.2, -0.22);
      this.leftArm.lowerPivot.rotation.set(-1.45 + lExt * 1.25, 0, 0);
      this.rightArm.upperPivot.rotation.set(-0.9 - rExt * 0.55, -0.2, 0.22);
      this.rightArm.lowerPivot.rotation.set(-1.45 + rExt * 1.25, 0, 0);
    } else if (state.pose === 'stretch') {
      const sway = Math.sin(wp * 0.7) * 0.18;
      this.torsoPivot.rotation.z = sway;
      this.leftArm.upperPivot.rotation.set(-2.55, 0, -0.32 + sway * 0.4);
      this.rightArm.upperPivot.rotation.set(-2.55, 0, 0.32 + sway * 0.4);
      this.leftArm.lowerPivot.rotation.set(-0.22, 0, 0);
      this.rightArm.lowerPivot.rotation.set(-0.22, 0, 0);
    } else if (state.pose === 'phone_check') {
      // Hold phone PERFECTLY VERTICALLY at chest/chin level and look right at the screen
      this.headPivot.rotation.set(0.14, 0.14, state.headTilt);
      this.eyesPlate.rotation.y = 0.06;
      this.rightArm.upperPivot.rotation.set(-1.02, -0.30, 0.18);
      this.rightArm.lowerPivot.rotation.set(-1.32, 0.16, 0);
      if (state.expression === 'shocked') {
        this.leftArm.upperPivot.rotation.set(-1.35, 0.32, -0.25);
        this.leftArm.lowerPivot.rotation.set(-1.35, 0, 0);
      } else {
        this.leftArm.upperPivot.rotation.set(-0.82, 0.32, -0.26);
        this.leftArm.lowerPivot.rotation.set(-1.08, 0, 0);
      }
    } else if (state.pose === 'sneak_photo') {
      // Crouch forward and hold phone PERFECTLY VERTICALLY with rear camera aimed outward at target
      this.torsoPivot.rotation.x = 0.26;
      this.hipPivot.position.y = 0.51;
      this.leftLeg.upperPivot.rotation.x = -0.26;
      this.rightLeg.upperPivot.rotation.x = -0.18;
      this.leftLeg.lowerPivot.rotation.x = 0.45;
      this.rightLeg.lowerPivot.rotation.x = 0.38;
      this.rightArm.upperPivot.rotation.set(-1.32, -0.14, 0.08);
      this.rightArm.lowerPivot.rotation.set(-0.56, 0, 0);
    } else if (state.pose === 'look_around') {
      // Both head peeks left/right AND eyes dart sharply left & right!
      const peek = Math.sin(wp * 1.15);
      const eyeDart = Math.sin(wp * 2.1);
      this.torsoPivot.rotation.x = 0.14;
      this.headPivot.rotation.y = peek * 0.42;
      this.eyesPlate.rotation.y = eyeDart * 0.11;
      this.rightArm.upperPivot.rotation.set(-1.15, -0.18, 0.28);
      this.rightArm.lowerPivot.rotation.set(-1.25, 0, 0);
    }

    // Strict world/root-space verticality constraint: held smartphones ALWAYS stay 100% upright (pitch = 0, roll = 0)
    if (state.prop === 'smartphone') {
      _qLowerScratch
        .copy(this.hipPivot.quaternion)
        .multiply(this.torsoPivot.quaternion)
        .multiply(this.rightArm.upperPivot.quaternion)
        .multiply(this.rightArm.lowerPivot.quaternion);
      const desiredYaw =
        state.pose === 'sneak_photo'
          ? Math.PI
          : state.pose === 'phone_check'
            ? -Math.PI * 0.78
            : state.pose === 'flee_run'
              ? Math.PI * 0.85
              : 0.28;
      _desiredEulerScratch.set(0, desiredYaw, 0, 'YXZ');
      _qDesiredScratch.setFromEuler(_desiredEulerScratch);
      this.rightArm.endPivot.quaternion
        .copy(_qLowerScratch)
        .invert()
        .multiply(_qDesiredScratch)
        .normalize();
    }

    // Sync two-hand Olympic barbell flush between left and right hand sockets
    if (this.twoHandBarbellGroup.visible) {
      this.root.updateMatrixWorld(true);
      this.leftArm.endPivot.getWorldPosition(_lHandScratch);
      this.rightArm.endPivot.getWorldPosition(_rHandScratch);
      this.root.worldToLocal(_lHandScratch);
      this.root.worldToLocal(_rHandScratch);
      _barMidScratch.addVectors(_lHandScratch, _rHandScratch).multiplyScalar(0.5);
      this.twoHandBarbellGroup.position.copy(_barMidScratch);
    }
  }

  public dispose(): void {
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && !obj.geometry.userData?.isSharedResource) {
        obj.geometry.dispose();
      }
    });
    this.disposables.forEach((d) => {
      if (!(d as { userData?: { isSharedResource?: boolean } }).userData?.isSharedResource) {
        d.dispose();
      }
    });
  }
}
