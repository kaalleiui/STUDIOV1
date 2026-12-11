import * as THREE from 'three';
import { addScreenSpaceOutline, createScreenSpaceOutlineMaterial, createToonGradient } from './shaders';
import { deformStylizedHeadUnitPoint } from './stylizedBodyGeometry';

export interface DentistDisposable {
  dispose(): void;
}

const INK = 0x16121e;

let cachedClinicToonGrad: THREE.DataTexture | null = null;
function getClinicToonGrad(): THREE.DataTexture {
  if (!cachedClinicToonGrad) {
    cachedClinicToonGrad = createToonGradient([130, 198, 255]);
  }
  return cachedClinicToonGrad;
}

/**
 * Generates a rich ceramic tile clinic floor CanvasTexture (pure geometric seams + subtle speckle, ZERO text!).
 */
function createClinicFloorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#bdd0de';
    ctx.fillRect(0, 0, 512, 512);
    // Subtle checkerboard ceramic tile contrast
    ctx.fillStyle = '#a9c0d1';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillRect(256, 256, 256, 256);
    // Delicate bevel highlights on tile edges
    ctx.strokeStyle = 'rgba(235, 244, 252, 0.45)';
    ctx.lineWidth = 2;
    for (const [tx, ty] of [
      [3, 3],
      [259, 3],
      [3, 259],
      [259, 259],
    ]) {
      ctx.strokeRect(tx, ty, 250, 250);
    }
    // Subtle ceramic mineral grain (zero text)
    let seed = 31415;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    for (let i = 0; i < 650; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(95, 122, 145, 0.10)' : 'rgba(240, 248, 255, 0.14)';
      ctx.fillRect(rand() * 512, rand() * 512, 2.2, 2.2);
    }
    // Crisp slate grout lines
    ctx.strokeStyle = 'rgba(116, 144, 168, 0.72)';
    ctx.lineWidth = 4;
    ctx.strokeRect(1.5, 1.5, 253, 253);
    ctx.strokeRect(257.5, 1.5, 253, 253);
    ctx.strokeRect(1.5, 257.5, 253, 253);
    ctx.strokeRect(257.5, 257.5, 253, 253);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates glazed ceramic subway-tile texture for clinic lower wainscot walls (ZERO text!).
 */
function createClinicSubwayTileTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#739bb2'; // grout color
    ctx.fillRect(0, 0, 512, 512);
    const cols = 4;
    const rows = 8;
    const tw = 512 / cols;
    const th = 512 / rows;
    let seed = 9187;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (tw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const x = col * tw + offset;
        const y = r * th;
        const shade = Math.round((rand() - 0.5) * 14);
        const rr = 142 + shade;
        const gg = 186 + shade;
        const bb = 208 + shade;
        ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
        ctx.fillRect(x + 3, y + 3, tw - 6, th - 6);
        // Glossy ceramic top bevel
        ctx.fillStyle = 'rgba(235, 248, 255, 0.35)';
        ctx.fillRect(x + 4, y + 4, tw - 8, 4);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates matte sage-slate plaster texture for clinic upper walls so Doctor's white lab coat pops cleanly!
 */
function createClinicPlasterWallTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#b4cbd8';
    ctx.fillRect(0, 0, 512, 512);
    let seed = 5521;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    // Soft vertical architectural paneling / subtle plaster texture (zero text)
    for (let x = 0; x < 512; x += 64) {
      ctx.fillStyle = 'rgba(138, 168, 186, 0.24)';
      ctx.fillRect(x, 0, 2, 512);
      ctx.fillStyle = 'rgba(220, 236, 245, 0.16)';
      ctx.fillRect(x + 2, 0, 2, 512);
    }
    for (let i = 0; i < 1400; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(92, 120, 140, 0.08)' : 'rgba(236, 246, 252, 0.09)';
      ctx.fillRect(rand() * 512, rand() * 512, 3 + rand() * 5, 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates a clean, text-free minimalist tooth illustration CanvasTexture for clinic wall art.
 */
function createToothPosterTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#dcebf4';
    ctx.fillRect(0, 0, 256, 320);
    // Soft teal geometric backdrop circle
    ctx.fillStyle = '#8ec3d8';
    ctx.beginPath();
    ctx.arc(128, 160, 84, 0, Math.PI * 2);
    ctx.fill();
    // Stylized rounded tooth silhouette (pure icon, zero letters!)
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 6;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(82, 126);
    ctx.bezierCurveTo(80, 96, 112, 92, 128, 108);
    ctx.bezierCurveTo(144, 92, 176, 96, 174, 126);
    ctx.bezierCurveTo(176, 160, 164, 198, 152, 224);
    ctx.bezierCurveTo(144, 232, 134, 218, 128, 188);
    ctx.bezierCurveTo(122, 218, 112, 232, 104, 224);
    ctx.bezierCurveTo(92, 198, 80, 160, 82, 126);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Tiny sparkle accent
    ctx.fillStyle = '#bae6fd';
    ctx.beginPath();
    ctx.arc(154, 124, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface DentistClinicEnvironmentHandles {
  root: THREE.Group;
  dentalUnitGroup: THREE.Group;
  instrumentTrayGroup: THREE.Group;
  traySyringeRestPos: THREE.Vector3;
  doctorStoolGroup: THREE.Group;
  cabinetGroup: THREE.Group;
  tissueBoxGroup: THREE.Group;
  tissueBoxPopupSheet: THREE.Mesh;
  exitDoorPivot: THREE.Group;
  examLampLight: THREE.SpotLight | THREE.PointLight;
  disposables: DentistDisposable[];
}

/**
 * Builds the entire text-free, UI-free 3D Dental Clinic environment:
 * - Warm-white / pastel-blue walls, glossy low-roughness floor, frosted-glass window, minimalist cabinet
 * - Multi-part light-blue synthetic leather Dental Chair + articulated stainless tray + mouth mirror + overhead exam lamp
 * - 5-wheel rolling swivel Doctor Stool beside the chair
 * - Plain white Tissue Box on the cabinet counter + exit door on right wall
 */
export function buildDentistClinicEnvironment(lowSpec = false): DentistClinicEnvironmentHandles {
  const root = new THREE.Group();
  root.name = 'dentist_clinic_environment';
  const disposables: DentistDisposable[] = [];
  const grad = getClinicToonGrad();

  const reg = <T extends DentistDisposable>(d: T): T => {
    disposables.push(d);
    return d;
  };

  // --- Shared PBR & Stylized Clinic Materials (ZERO text/decals anywhere) ---
  const floorTex = reg(createClinicFloorTexture());
  const wallTileTex = reg(createClinicSubwayTileTexture());
  const wallPlasterTex = reg(createClinicPlasterWallTexture());
  const floorMat = reg(
    new THREE.MeshStandardMaterial({
      map: floorTex,
      color: 0xffffff,
      roughness: 0.32,
      metalness: 0.04,
    }),
  );
  const wallUpperMat = reg(
    new THREE.MeshStandardMaterial({
      map: wallPlasterTex,
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.0,
    }),
  );
  const wallPastelMat = reg(
    new THREE.MeshStandardMaterial({
      map: wallTileTex,
      color: 0xffffff,
      roughness: 0.45,
      metalness: 0.04,
    }),
  );
  const trimWhiteMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xdbe6ef,
      roughness: 0.46,
      metalness: 0.04,
    }),
  );
  const ceilingMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xc9d9e4,
      roughness: 0.88,
    }),
  );
  const chromeMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xd8e2ec,
      roughness: 0.18,
      metalness: 0.88,
    }),
  );
  const darkMetalMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.34,
      metalness: 0.62,
    }),
  );
  const unitShellMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xdce7f0,
      roughness: 0.34,
      metalness: 0.06,
    }),
  );
  const chairLeatherMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0x4eaed9, // Synthetic blue dental leather
      roughness: 0.38,
      metalness: 0.04,
    }),
  );
  const chairLeatherShadeMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0x3791bc,
      roughness: 0.42,
      metalness: 0.04,
    }),
  );
  const cabinetBodyMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0x8ea8b8, // Matte muted sage-slate cabinetry so white lab coat never blends in!
      roughness: 0.48,
      metalness: 0.04,
    }),
  );
  const counterTopMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0x4d667a, // Dark slate countertop
      roughness: 0.28,
      metalness: 0.08,
    }),
  );
  const frostedGlassMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xdff3ff,
      emissive: 0xbfe6ff,
      emissiveIntensity: 0.42,
      roughness: 0.56,
      metalness: 0.05,
    }),
  );
  const doorWoodMat = reg(
    new THREE.MeshStandardMaterial({
      color: 0xe2d5c4,
      roughness: 0.52,
      metalness: 0.02,
    }),
  );
  const lampGlowMat = reg(
    new THREE.MeshBasicMaterial({
      color: 0xfffdf2,
    }),
  );
  const tissueBoxMat = reg(
    new THREE.MeshToonMaterial({
      color: 0xf1f7fc,
      gradientMap: grad,
    }),
  );
  const tissuePaperMat = reg(
    new THREE.MeshToonMaterial({
      color: 0xffffff,
      gradientMap: grad,
      side: THREE.DoubleSide,
    }),
  );

  // =========================================================================
  // 1. ROOM ARCHITECTURE (Glossy Floor, Pastel Walls, Frosted Window, Door)
  // =========================================================================
  const floorGeo = reg(new THREE.PlaneGeometry(9.6, 8.8));
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  const ceilGeo = reg(new THREE.PlaneGeometry(9.6, 8.8));
  const ceil = new THREE.Mesh(ceilGeo, ceilingMat);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = 3.5;
  root.add(ceil);

  // Recessed ceiling light panels
  const panelGeo = reg(new THREE.PlaneGeometry(1.4, 0.55));
  for (const [px, pz] of [
    [-0.9, -0.3],
    [1.1, -0.3],
    [0.1, 1.3],
  ]) {
    const lp = new THREE.Mesh(panelGeo, lampGlowMat);
    lp.rotation.x = Math.PI / 2;
    lp.position.set(px, 3.48, pz);
    root.add(lp);
  }

  // Helper for two-tone clinic wall (pastel blue wainscot + warm white upper)
  const addClinicWall = (
    w: number,
    x: number,
    z: number,
    rotY: number,
  ) => {
    const wg = new THREE.Group();
    wg.position.set(x, 0, z);
    wg.rotation.y = rotY;

    const lowerGeo = reg(new THREE.BoxGeometry(w, 1.15, 0.12));
    const lower = new THREE.Mesh(lowerGeo, wallPastelMat);
    lower.position.set(0, 0.575, 0);
    lower.receiveShadow = true;
    wg.add(lower);

    const upperGeo = reg(new THREE.BoxGeometry(w, 2.38, 0.12));
    const upper = new THREE.Mesh(upperGeo, wallUpperMat);
    upper.position.set(0, 1.15 + 1.19, 0);
    upper.receiveShadow = true;
    wg.add(upper);

    const railGeo = reg(new THREE.BoxGeometry(w, 0.055, 0.145));
    const rail = new THREE.Mesh(railGeo, trimWhiteMat);
    rail.position.set(0, 1.15, 0);
    wg.add(rail);

    const baseGeo = reg(new THREE.BoxGeometry(w, 0.09, 0.145));
    const base = new THREE.Mesh(baseGeo, trimWhiteMat);
    base.position.set(0, 0.045, 0);
    wg.add(base);

    root.add(wg);
  };

  addClinicWall(8.6, 0, -2.55, 0); // Back wall
  addClinicWall(7.8, -3.55, 0.6, Math.PI / 2); // Left wall
  addClinicWall(7.8, 3.35, 0.6, -Math.PI / 2); // Right wall
  addClinicWall(8.6, 0, 4.35, Math.PI); // Rear enclosure behind camera

  // --- Large Frosted-Glass Window on Back Wall (left/center-left) ---
  const windowGroup = new THREE.Group();
  windowGroup.position.set(-1.15, 2.02, -2.47);
  const winW = 2.05;
  const winH = 1.48;
  const glassGeo = reg(new THREE.PlaneGeometry(winW - 0.1, winH - 0.1));
  const glassMesh = new THREE.Mesh(glassGeo, frostedGlassMat);
  glassMesh.position.z = 0.02;
  windowGroup.add(glassMesh);

  const frameThick = 0.065;
  const frameDepth = 0.08;
  const topBotFrameGeo = reg(new THREE.BoxGeometry(winW, frameThick, frameDepth));
  const sideFrameGeo = reg(new THREE.BoxGeometry(frameThick, winH, frameDepth));
  const topF = new THREE.Mesh(topBotFrameGeo, trimWhiteMat);
  topF.position.y = winH * 0.5;
  const botF = new THREE.Mesh(topBotFrameGeo, trimWhiteMat);
  botF.position.y = -winH * 0.5;
  const leftF = new THREE.Mesh(sideFrameGeo, trimWhiteMat);
  leftF.position.x = -winW * 0.5;
  const rightF = new THREE.Mesh(sideFrameGeo, trimWhiteMat);
  rightF.position.x = winW * 0.5;
  const midMullionV = new THREE.Mesh(reg(new THREE.BoxGeometry(0.036, winH - 0.08, 0.05)), trimWhiteMat);
  const midMullionH = new THREE.Mesh(reg(new THREE.BoxGeometry(winW - 0.08, 0.032, 0.05)), trimWhiteMat);
  midMullionH.position.y = 0.12;
  windowGroup.add(topF, botF, leftF, rightF, midMullionV, midMullionH);
  root.add(windowGroup);

  // --- Minimalist Framed Tooth Silhouette Poster on Back Wall (ZERO text!) ---
  const posterGroup = new THREE.Group();
  posterGroup.position.set(0.18, 2.04, -2.47);
  const posterFrame = new THREE.Mesh(reg(new THREE.BoxGeometry(0.56, 0.70, 0.032)), darkMetalMat);
  addScreenSpaceOutline(posterFrame, 1.4, INK);
  const posterTex = reg(createToothPosterTexture());
  const posterArt = new THREE.Mesh(
    reg(new THREE.PlaneGeometry(0.49, 0.63)),
    reg(new THREE.MeshStandardMaterial({ map: posterTex, roughness: 0.65 })),
  );
  posterArt.position.z = 0.018;
  posterGroup.add(posterFrame, posterArt);
  root.add(posterGroup);

  // --- Minimalist Round Analog Wall Clock on Back Wall Right (ZERO numbers/text!) ---
  const clockGroup = new THREE.Group();
  clockGroup.position.set(2.58, 2.20, -2.47);
  const clockRim = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.21, 0.21, 0.045, 24)), darkMetalMat);
  clockRim.rotation.x = Math.PI / 2;
  addScreenSpaceOutline(clockRim, 1.4, INK);
  const clockFace = new THREE.Mesh(reg(new THREE.CircleGeometry(0.185, 24)), trimWhiteMat);
  clockFace.position.z = 0.025;
  const hourHand = new THREE.Mesh(reg(new THREE.BoxGeometry(0.014, 0.095, 0.008)), darkMetalMat);
  hourHand.position.set(-0.028, 0.028, 0.030);
  hourHand.rotation.z = 0.78;
  const minHand = new THREE.Mesh(reg(new THREE.BoxGeometry(0.010, 0.135, 0.008)), darkMetalMat);
  minHand.position.set(0.032, 0.042, 0.032);
  minHand.rotation.z = -0.62;
  clockGroup.add(clockRim, clockFace, hourHand, minHand);
  for (let i = 0; i < 4; i++) {
    const tick = new THREE.Mesh(reg(new THREE.BoxGeometry(0.012, 0.026, 0.006)), darkMetalMat);
    const a = (i * Math.PI) / 2;
    tick.position.set(Math.sin(a) * 0.155, Math.cos(a) * 0.155, 0.028);
    tick.rotation.z = -a;
    clockGroup.add(tick);
  }
  root.add(clockGroup);

  // --- Clinic Exit Door on Right Wall (x = 3.26, z = -0.55) for Scene 4C ---
  const doorFrameGroup = new THREE.Group();
  doorFrameGroup.position.set(3.26, 0, -0.55);
  doorFrameGroup.rotation.y = -Math.PI / 2;

  const doorW = 1.02;
  const doorH = 2.22;
  const jambVGeo = reg(new THREE.BoxGeometry(0.08, doorH + 0.06, 0.14));
  const jambTopGeo = reg(new THREE.BoxGeometry(doorW + 0.16, 0.08, 0.14));
  const jambL = new THREE.Mesh(jambVGeo, trimWhiteMat);
  jambL.position.set(-doorW * 0.5 - 0.04, (doorH + 0.06) * 0.5, 0);
  const jambR = new THREE.Mesh(jambVGeo, trimWhiteMat);
  jambR.position.set(doorW * 0.5 + 0.04, (doorH + 0.06) * 0.5, 0);
  const jambT = new THREE.Mesh(jambTopGeo, trimWhiteMat);
  jambT.position.set(0, doorH + 0.04, 0);
  doorFrameGroup.add(jambL, jambR, jambT);

  const exitDoorPivot = new THREE.Group();
  exitDoorPivot.position.set(-doorW * 0.5, 0, 0);
  const doorLeafGeo = reg(new THREE.BoxGeometry(doorW - 0.02, doorH - 0.02, 0.055));
  const doorLeaf = new THREE.Mesh(doorLeafGeo, doorWoodMat);
  doorLeaf.position.set(doorW * 0.5, doorH * 0.5, 0);
  doorLeaf.castShadow = true;
  doorLeaf.receiveShadow = true;
  addScreenSpaceOutline(doorLeaf, 1.5, INK);
  exitDoorPivot.add(doorLeaf);

  // Small frosted vertical window strip in the clinic door (zero text)
  const doorGlass = new THREE.Mesh(reg(new THREE.BoxGeometry(0.24, 0.72, 0.062)), frostedGlassMat);
  doorGlass.position.set(doorW * 0.65, 1.48, 0);
  exitDoorPivot.add(doorGlass);

  // Chrome lever handle
  const handleBase = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.028, 0.028, 0.07, 12)), chromeMat);
  handleBase.rotation.x = Math.PI / 2;
  handleBase.position.set(doorW - 0.12, 1.0, 0);
  const handleLever = new THREE.Mesh(reg(new THREE.BoxGeometry(0.12, 0.024, 0.024)), chromeMat);
  handleLever.position.set(doorW - 0.17, 1.0, 0.05);
  exitDoorPivot.add(handleBase, handleLever);

  doorFrameGroup.add(exitDoorPivot);
  root.add(doorFrameGroup);

  // =========================================================================
  // 2. MINIMALIST MEDICAL CABINET & PLAIN TISSUE BOX (Zero Labels/Text!)
  // =========================================================================
  const cabinetGroup = new THREE.Group();
  cabinetGroup.name = 'medical_cabinet';
  cabinetGroup.position.set(1.42, 0, -2.06);

  const cabW = 1.82;
  const cabH = 0.86;
  const cabD = 0.58;
  const cabBody = new THREE.Mesh(reg(new THREE.BoxGeometry(cabW, cabH, cabD)), cabinetBodyMat);
  cabBody.position.set(0, cabH * 0.5, 0);
  cabBody.castShadow = true;
  cabBody.receiveShadow = true;
  addScreenSpaceOutline(cabBody, 1.5, INK);
  cabinetGroup.add(cabBody);

  const counterMesh = new THREE.Mesh(reg(new THREE.BoxGeometry(cabW + 0.04, 0.045, cabD + 0.04)), counterTopMat);
  counterMesh.position.set(0, cabH + 0.022, 0.01);
  counterMesh.receiveShadow = true;
  addScreenSpaceOutline(counterMesh, 1.3, INK);
  cabinetGroup.add(counterMesh);

  // Clean minimalist drawers & chrome bar handles (3 bays, zero text)
  const handleGeo = reg(new THREE.BoxGeometry(0.18, 0.018, 0.024));
  const doorLineGeo = reg(new THREE.BoxGeometry(0.008, cabH - 0.12, 0.01));
  for (const bx of [-0.58, 0.0, 0.58]) {
    const hTop = new THREE.Mesh(handleGeo, chromeMat);
    hTop.position.set(bx, 0.72, cabD * 0.5 + 0.014);
    const hLow = new THREE.Mesh(handleGeo, chromeMat);
    hLow.position.set(bx, 0.44, cabD * 0.5 + 0.014);
    cabinetGroup.add(hTop, hLow);
  }
  for (const sx of [-0.30, 0.30]) {
    const seam = new THREE.Mesh(doorLineGeo, darkMetalMat);
    seam.position.set(sx, cabH * 0.5, cabD * 0.5 + 0.004);
    cabinetGroup.add(seam);
  }

  // Minimalist stainless sink basin & arched faucet on right side of cabinet
  const sinkBasin = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.17, 0.15, 0.02, 20)), chromeMat);
  sinkBasin.position.set(0.54, cabH + 0.046, 0.0);
  const faucetStem = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.014, 0.016, 0.22, 12)), chromeMat);
  faucetStem.position.set(0.54, cabH + 0.15, -0.18);
  const faucetSpout = new THREE.Mesh(reg(new THREE.TorusGeometry(0.075, 0.012, 8, 16, Math.PI)), chromeMat);
  faucetSpout.position.set(0.54, cabH + 0.25, -0.105);
  faucetSpout.rotation.y = Math.PI / 2;
  cabinetGroup.add(sinkBasin, faucetStem, faucetSpout);

  // Upper wall storage cabinet (plain white doors, zero text)
  const upperCab = new THREE.Mesh(reg(new THREE.BoxGeometry(1.76, 0.68, 0.36)), cabinetBodyMat);
  upperCab.position.set(0, 2.02, -0.12);
  upperCab.castShadow = true;
  addScreenSpaceOutline(upperCab, 1.4, INK);
  cabinetGroup.add(upperCab);
  for (const bx of [-0.55, 0.0, 0.55]) {
    const uh = new THREE.Mesh(handleGeo, chromeMat);
    uh.position.set(bx, 1.76, 0.075);
    cabinetGroup.add(uh);
  }

  // --- Plain White Tissue Box on Left Side of Cabinet Counter ---
  // World position: (1.42 - 0.56 = 0.86, 0.905, -2.06 + 0.14 = -1.92)
  const tissueBoxGroup = new THREE.Group();
  tissueBoxGroup.name = 'plain_tissue_box';
  tissueBoxGroup.position.set(-0.56, cabH + 0.045, 0.12);

  const boxW = 0.24;
  const boxH = 0.105;
  const boxD = 0.135;
  const tBox = new THREE.Mesh(reg(new THREE.BoxGeometry(boxW, boxH, boxD)), tissueBoxMat);
  tBox.position.y = boxH * 0.5;
  tBox.castShadow = true;
  tBox.receiveShadow = true;
  addScreenSpaceOutline(tBox, 1.7, INK);
  tissueBoxGroup.add(tBox);

  // Dark oval dispenser slot on top
  const slotMesh = new THREE.Mesh(
    reg(new THREE.PlaneGeometry(0.11, 0.032)),
    reg(new THREE.MeshBasicMaterial({ color: 0x334155 })),
  );
  slotMesh.rotation.x = -Math.PI / 2;
  slotMesh.position.y = boxH + 0.002;
  tissueBoxGroup.add(slotMesh);

  // Thin white pop-up tissue peak ready to be pulled!
  const popupGeo = reg(new THREE.PlaneGeometry(0.095, 0.095, 4, 4));
  const ppPos = popupGeo.attributes.position;
  for (let i = 0; i < ppPos.count; i++) {
    const x = ppPos.getX(i);
    const y = ppPos.getY(i);
    const zWave = Math.sin(x * 38) * 0.012 + (y + 0.045) * 0.18;
    ppPos.setZ(i, zWave);
  }
  popupGeo.computeVertexNormals();
  const tissueBoxPopupSheet = new THREE.Mesh(popupGeo, tissuePaperMat);
  tissueBoxPopupSheet.position.set(0, boxH + 0.042, 0);
  tissueBoxPopupSheet.rotation.y = 0.22;
  addScreenSpaceOutline(tissueBoxPopupSheet, 1.3, INK);
  tissueBoxGroup.add(tissueBoxPopupSheet);

  cabinetGroup.add(tissueBoxGroup);
  root.add(cabinetGroup);

  // =========================================================================
  // 3. DENTAL UNIT / KURSI PASIEN (Multi-part Composite Group)
  // =========================================================================
  const dentalUnitGroup = new THREE.Group();
  dentalUnitGroup.name = 'dental_unit_chair';
  dentalUnitGroup.position.set(-0.42, 0, -0.08);
  dentalUnitGroup.rotation.y = 0.22;

  // Heavy contoured pedestal base & lift column
  const pedBase = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.36, 0.42, 0.09, 24)), unitShellMat);
  pedBase.scale.set(1.0, 1.0, 1.38);
  pedBase.position.set(0, 0.045, -0.08);
  pedBase.castShadow = true;
  pedBase.receiveShadow = true;
  addScreenSpaceOutline(pedBase, 1.7, INK);
  dentalUnitGroup.add(pedBase);

  const liftCol = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.14, 0.18, 0.36, 18)), unitShellMat);
  liftCol.position.set(0, 0.24, -0.10);
  liftCol.rotation.x = 0.12;
  liftCol.castShadow = true;
  addScreenSpaceOutline(liftCol, 1.5, INK);
  dentalUnitGroup.add(liftCol);

  // Under-seat mechanical pan
  const seatPan = new THREE.Mesh(reg(new THREE.BoxGeometry(0.52, 0.07, 0.52)), unitShellMat);
  seatPan.position.set(0, 0.41, 0.02);
  addScreenSpaceOutline(seatPan, 1.4, INK);
  dentalUnitGroup.add(seatPan);

  // Contoured Light-Blue Synthetic Leather Seat Cushion
  const seatCushion = new THREE.Mesh(reg(new THREE.BoxGeometry(0.56, 0.11, 0.56)), chairLeatherMat);
  seatCushion.position.set(0, 0.49, 0.04);
  seatCushion.castShadow = true;
  seatCushion.receiveShadow = true;
  addScreenSpaceOutline(seatCushion, 1.9, INK);
  dentalUnitGroup.add(seatCushion);

  // Reclined Backrest Cushion (angled smoothly back with clean anatomical clearance for torso & anime head!)
  const backrestGroup = new THREE.Group();
  backrestGroup.position.set(0, 0.50, -0.215);
  backrestGroup.rotation.x = -0.44; // Comfortable dental recline

  const backShell = new THREE.Mesh(reg(new THREE.BoxGeometry(0.50, 0.68, 0.055)), unitShellMat);
  backShell.position.set(0, 0.34, -0.062);
  addScreenSpaceOutline(backShell, 1.5, INK);
  const backPad = new THREE.Mesh(reg(new THREE.BoxGeometry(0.54, 0.66, 0.08)), chairLeatherMat);
  backPad.position.set(0, 0.34, 0.0);
  backPad.castShadow = true;
  backPad.receiveShadow = true;
  addScreenSpaceOutline(backPad, 1.9, INK);

  // Side bolsters along backrest
  const bolsterGeo = reg(new THREE.CapsuleGeometry(0.05, 0.52, 6, 10));
  for (const sx of [-0.26, 0.26]) {
    const bol = new THREE.Mesh(bolsterGeo, chairLeatherShadeMat);
    bol.position.set(sx, 0.34, 0.015);
    backrestGroup.add(bol);
  }

  // Contoured Headrest Pillow recessed cleanly behind stylized head sphere
  const headStem = new THREE.Mesh(reg(new THREE.BoxGeometry(0.06, 0.16, 0.025)), chromeMat);
  headStem.position.set(0, 0.72, -0.052);
  const headrest = new THREE.Mesh(reg(new THREE.BoxGeometry(0.32, 0.19, 0.07)), chairLeatherShadeMat);
  headrest.position.set(0, 0.84, -0.085);
  headrest.rotation.x = 0.22;
  headrest.castShadow = true;
  addScreenSpaceOutline(headrest, 1.8, INK);
  backrestGroup.add(backShell, backPad, headStem, headrest);
  dentalUnitGroup.add(backrestGroup);

  // Front Legrest / Footrest Cushion (sloped clearly downward so hanging calves never intersect!)
  const legrestGroup = new THREE.Group();
  legrestGroup.position.set(0, 0.46, 0.28);
  legrestGroup.rotation.x = 0.78;
  const legPad = new THREE.Mesh(reg(new THREE.BoxGeometry(0.50, 0.09, 0.44)), chairLeatherMat);
  legPad.position.set(0, -0.02, 0.20);
  legPad.castShadow = true;
  addScreenSpaceOutline(legPad, 1.8, INK);
  const footGuard = new THREE.Mesh(reg(new THREE.BoxGeometry(0.46, 0.06, 0.14)), darkMetalMat);
  footGuard.position.set(0, -0.01, 0.42);
  legrestGroup.add(legPad, footGuard);
  dentalUnitGroup.add(legrestGroup);

  // Dual Padded Armrests (spaced cleanly outside Patient elbows)
  for (const sx of [-0.365, 0.365]) {
    const armStrut = new THREE.Mesh(reg(new THREE.BoxGeometry(0.045, 0.20, 0.06)), unitShellMat);
    armStrut.position.set(sx, 0.54, -0.02);
    const armPad = new THREE.Mesh(reg(new THREE.BoxGeometry(0.095, 0.06, 0.40)), chairLeatherShadeMat);
    armPad.position.set(sx, 0.65, 0.06);
    armPad.castShadow = true;
    addScreenSpaceOutline(armPad, 1.7, INK);
    dentalUnitGroup.add(armStrut, armPad);
  }

  // Side Dental Cuspidor & Lamp Post on Left Side of Unit
  const sidePod = new THREE.Mesh(reg(new THREE.BoxGeometry(0.24, 0.52, 0.34)), unitShellMat);
  sidePod.position.set(-0.46, 0.52, -0.02);
  sidePod.castShadow = true;
  addScreenSpaceOutline(sidePod, 1.6, INK);
  dentalUnitGroup.add(sidePod);

  const bowlMesh = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.11, 0.07, 0.11, 18)), trimWhiteMat);
  bowlMesh.position.set(-0.46, 0.82, 0.02);
  addScreenSpaceOutline(bowlMesh, 1.5, INK);
  dentalUnitGroup.add(bowlMesh);

  // Overhead Examination Spotlight Arm & Glowing Lamp Head
  const lampPost = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.024, 0.028, 1.48, 14)), chromeMat);
  lampPost.position.set(-0.48, 1.38, -0.10);
  const lampArm1 = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.018, 0.018, 0.62, 12)), chromeMat);
  lampArm1.position.set(-0.26, 2.08, 0.02);
  lampArm1.rotation.z = Math.PI * 0.46;
  lampArm1.rotation.y = -0.35;

  const lampHeadGroup = new THREE.Group();
  lampHeadGroup.position.set(-0.02, 1.98, 0.14);
  lampHeadGroup.rotation.x = 0.42;
  const lampCasing = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.14, 0.19, 0.08, 22)), unitShellMat);
  addScreenSpaceOutline(lampCasing, 1.7, INK);
  const lampLens = new THREE.Mesh(reg(new THREE.CircleGeometry(0.155, 22)), lampGlowMat);
  lampLens.rotation.x = Math.PI / 2;
  lampLens.position.y = -0.042;
  // Side grab handles on exam lamp
  for (const sx of [-0.19, 0.19]) {
    const lh = new THREE.Mesh(reg(new THREE.TorusGeometry(0.04, 0.009, 8, 14)), chromeMat);
    lh.position.set(sx, -0.01, 0);
    lampHeadGroup.add(lh);
  }
  lampHeadGroup.add(lampCasing, lampLens);
  dentalUnitGroup.add(lampPost, lampArm1, lampHeadGroup);

  const examLampLight = lowSpec
    ? new THREE.PointLight(0xfffef2, 1.15, 4.5, 1.6)
    : new THREE.PointLight(0xfffef2, 1.45, 5.0, 1.5);
  examLampLight.position.set(-0.02, 1.85, 0.16);
  dentalUnitGroup.add(examLampLight);

  // --- Articulated Stainless Steel Instrument Tray (Nampan Instrumen & Kaca Mulut) ---
  // Mounted neatly beside chair with generous clearance from Doctor's seated arms!
  const trayBoom = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.016, 0.016, 0.42, 12)), chromeMat);
  trayBoom.rotation.z = Math.PI * 0.5;
  trayBoom.position.set(0.40, 0.72, 0.22);
  dentalUnitGroup.add(trayBoom);

  const instrumentTrayGroup = new THREE.Group();
  instrumentTrayGroup.name = 'instrument_tray';
  instrumentTrayGroup.position.set(0.56, 0.78, 0.22);

  const traySupport = new THREE.Mesh(reg(new THREE.BoxGeometry(0.36, 0.032, 0.26)), unitShellMat);
  traySupport.position.y = -0.018;
  addScreenSpaceOutline(traySupport, 1.5, INK);
  instrumentTrayGroup.add(traySupport);

  // Gleaming stainless steel lipped tray
  const trayBase = new THREE.Mesh(reg(new THREE.BoxGeometry(0.32, 0.012, 0.22)), chromeMat);
  trayBase.position.y = 0.004;
  trayBase.castShadow = true;
  trayBase.receiveShadow = true;
  addScreenSpaceOutline(trayBase, 1.6, INK);
  instrumentTrayGroup.add(trayBase);

  // Rim walls of stainless tray
  const rimFBGeo = reg(new THREE.BoxGeometry(0.32, 0.022, 0.01));
  const rimLRGeo = reg(new THREE.BoxGeometry(0.01, 0.022, 0.22));
  const rimF = new THREE.Mesh(rimFBGeo, chromeMat);
  rimF.position.set(0, 0.012, 0.105);
  const rimB = new THREE.Mesh(rimFBGeo, chromeMat);
  rimB.position.set(0, 0.012, -0.105);
  const rimL = new THREE.Mesh(rimLRGeo, chromeMat);
  rimL.position.set(-0.155, 0.012, 0);
  const rimR = new THREE.Mesh(rimLRGeo, chromeMat);
  rimR.position.set(0.155, 0.012, 0);
  instrumentTrayGroup.add(rimF, rimB, rimL, rimR);

  // Mouth Mirror (Kaca Mulut) resting on left side of tray
  const mirrorGroup = new THREE.Group();
  mirrorGroup.position.set(-0.07, 0.018, 0.0);
  mirrorGroup.rotation.y = 0.25;
  const mirrorHandle = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.0055, 0.0055, 0.15, 10)), chromeMat);
  mirrorHandle.rotation.x = Math.PI / 2;
  const mirrorHead = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.018, 0.018, 0.005, 16)), chromeMat);
  mirrorHead.position.set(0, 0.004, 0.085);
  mirrorGroup.add(mirrorHandle, mirrorHead);
  instrumentTrayGroup.add(mirrorGroup);

  // Dental Probe resting beside mouth mirror
  const probeMesh = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.004, 0.004, 0.145, 8)), chromeMat);
  probeMesh.rotation.x = Math.PI / 2;
  probeMesh.rotation.z = -0.14;
  probeMesh.position.set(-0.015, 0.016, -0.005);
  instrumentTrayGroup.add(probeMesh);

  dentalUnitGroup.add(instrumentTrayGroup);
  root.add(dentalUnitGroup);

  // Compute exact world-space rest coordinate of syringe on tray
  root.updateMatrixWorld(true);
  const traySyringeRestPos = new THREE.Vector3(0.045, 0.020, -0.004).applyMatrix4(
    instrumentTrayGroup.matrixWorld,
  );

  // =========================================================================
  // 4. KURSI DOKTER (Rolling Swivel Medical Stool)
  // =========================================================================
  const doctorStoolGroup = new THREE.Group();
  doctorStoolGroup.name = 'doctor_rolling_stool';
  doctorStoolGroup.position.set(1.02, 0, 0.12);

  // 5-spoke chrome caster base
  const hubMesh = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.04, 0.045, 0.07, 14)), chromeMat);
  hubMesh.position.y = 0.075;
  doctorStoolGroup.add(hubMesh);

  const spokeGeo = reg(new THREE.BoxGeometry(0.032, 0.024, 0.22));
  const casterGeo = reg(new THREE.CylinderGeometry(0.026, 0.026, 0.024, 12));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const sp = new THREE.Mesh(spokeGeo, chromeMat);
    sp.position.set(Math.sin(a) * 0.11, 0.062, Math.cos(a) * 0.11);
    sp.rotation.y = a;
    doctorStoolGroup.add(sp);

    const wheel = new THREE.Mesh(casterGeo, darkMetalMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.rotation.y = a;
    wheel.position.set(Math.sin(a) * 0.205, 0.026, Math.cos(a) * 0.205);
    doctorStoolGroup.add(wheel);
  }

  // Pneumatic center lift cylinder (ergonomic height y=0.375 top so pelvis & thighs clear seat cleanly!)
  const stoolStem = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.028, 0.034, 0.23, 14)), chromeMat);
  stoolStem.position.y = 0.190;
  doctorStoolGroup.add(stoolStem);

  // Chrome circular footrest ring around cylinder
  const footRing = new THREE.Mesh(reg(new THREE.TorusGeometry(0.145, 0.011, 8, 24)), chromeMat);
  footRing.rotation.x = Math.PI / 2;
  footRing.position.y = 0.125;
  doctorStoolGroup.add(footRing);

  // Compact cushioned round medical stool seat (top at y = 0.375, r = 0.145 — zero thigh or torso clipping!)
  const stoolSeat = new THREE.Mesh(reg(new THREE.CylinderGeometry(0.145, 0.140, 0.054, 22)), chairLeatherMat);
  stoolSeat.position.y = 0.348;
  stoolSeat.castShadow = true;
  stoolSeat.receiveShadow = true;
  addScreenSpaceOutline(stoolSeat, 1.8, INK);
  doctorStoolGroup.add(stoolSeat);

  // Curved low backrest on rear (+X side behind dentist; swivels dynamically with Doctor!)
  const backBracket = new THREE.Mesh(reg(new THREE.BoxGeometry(0.032, 0.24, 0.032)), chromeMat);
  backBracket.position.set(0.215, 0.46, 0);
  const backLumbar = new THREE.Mesh(reg(new THREE.BoxGeometry(0.055, 0.16, 0.26)), chairLeatherShadeMat);
  backLumbar.position.set(0.215, 0.60, 0);
  addScreenSpaceOutline(backLumbar, 1.7, INK);
  doctorStoolGroup.add(backBracket, backLumbar);

  root.add(doctorStoolGroup);

  return {
    root,
    dentalUnitGroup,
    instrumentTrayGroup,
    traySyringeRestPos,
    doctorStoolGroup,
    cabinetGroup,
    tissueBoxGroup,
    tissueBoxPopupSheet,
    exitDoorPivot,
    examLampLight,
    disposables,
  };
}

/**
 * Builds the gleaming metallic Dental Syringe (Alat Suntik Medis) — zero text!
 * Origin at finger-grip center, pointing along +Y / +Z cleanly when held in hand.
 */
export function buildDentalSyringeGroup(disposables: DentistDisposable[]): THREE.Group {
  const g = new THREE.Group();
  g.name = 'dental_syringe';

  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xeaf2fa,
    roughness: 0.14,
    metalness: 0.92,
  });
  const needleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.1,
    metalness: 0.96,
  });
  const glassBarrelMat = new THREE.MeshStandardMaterial({
    color: 0xd8f3ff,
    roughness: 0.18,
    metalness: 0.12,
    transparent: true,
    opacity: 0.72,
  });
  disposables.push(metalMat, needleMat, glassBarrelMat);

  // Main shiny stainless syringe barrel (along Y axis)
  const barrelGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.14, 14);
  const barrel = new THREE.Mesh(barrelGeo, metalMat);
  barrel.castShadow = true;
  addScreenSpaceOutline(barrel, 1.6, INK);
  g.add(barrel);

  // Translucent anesthetic cartridge window inside barrel
  const cartGeo = new THREE.CylinderGeometry(0.0118, 0.0118, 0.068, 12);
  const cart = new THREE.Mesh(cartGeo, glassBarrelMat);
  cart.position.y = 0.01;
  g.add(cart);

  // Finger grip crossbar
  const gripGeo = new THREE.BoxGeometry(0.056, 0.012, 0.016);
  const grip = new THREE.Mesh(gripGeo, metalMat);
  grip.position.y = -0.068;
  addScreenSpaceOutline(grip, 1.4, INK);
  g.add(grip);

  // Plunger rod + thumb ring at bottom (-Y)
  const rodGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.065, 10);
  const rod = new THREE.Mesh(rodGeo, metalMat);
  rod.position.y = -0.10;
  const ringGeo = new THREE.TorusGeometry(0.018, 0.0042, 8, 18);
  const ring = new THREE.Mesh(ringGeo, metalMat);
  ring.position.y = -0.146;
  addScreenSpaceOutline(ring, 1.3, INK);
  g.add(rod, ring);

  // Tapered needle hub + fine needle tip (+Y)
  const hubGeo = new THREE.ConeGeometry(0.011, 0.026, 12);
  const hub = new THREE.Mesh(hubGeo, metalMat);
  hub.position.y = 0.082;
  const needleGeo = new THREE.CylinderGeometry(0.0014, 0.0022, 0.088, 8);
  const needle = new THREE.Mesh(needleGeo, needleMat);
  needle.position.y = 0.136;
  g.add(hub, needle);

  disposables.push(barrelGeo, cartGeo, gripGeo, rodGeo, ringGeo, hubGeo, needleGeo);
  return g;
}

/**
 * Builds a thin crumpled white tissue sheet (PlaneGeometry) held by Patient / Dentist!
 */
export function buildTissueSheetGroup(disposables: DentistDisposable[]): THREE.Group {
  const g = new THREE.Group();
  g.name = 'tissue_sheet';

  const geo = new THREE.PlaneGeometry(0.14, 0.14, 6, 6);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = Math.sin(x * 32 + 0.4) * 0.014 + Math.cos(y * 28) * 0.012;
    pos.setZ(i, z);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshToonMaterial({
    color: 0xffffff,
    gradientMap: getClinicToonGrad(),
    side: THREE.DoubleSide,
  });
  disposables.push(geo, mat);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  addScreenSpaceOutline(mesh, 1.4, INK);
  g.add(mesh);
  return g;
}

export interface DentistDynamicBibRig {
  /** Attach directly to Patient torsoPivot (neck chain + alligator clips). */
  collarGroup: THREE.Group;
  /** Attach directly to clinic scene root (world-space Verlet cloth bib + syncing ink outline). */
  clothGroup: THREE.Group;
  setVisible: (visible: boolean) => void;
  resetPose: (torsoMatrixWorld: THREE.Matrix4) => void;
  update: (torsoMatrixWorld: THREE.Matrix4, dt: number, frozen?: boolean) => void;
}

/**
 * Builds a real-time Verlet Cloth Physics Patient Dental Bib:
 * - Pinned at upper alligator clips on `torsoPivot`
 * - Draped dynamically in world space with structural + shear + bend springs
 * - Enforces smooth ellipsoid chest/abdomen collision clearance so it NEVER clips tee/belt!
 */
export function buildDynamicDentalBibRig(disposables: DentistDisposable[]): DentistDynamicBibRig {
  const collarGroup = new THREE.Group();
  collarGroup.name = 'patient_dental_bib_collar';

  const clothGroup = new THREE.Group();
  clothGroup.name = 'patient_dental_bib_cloth';

  const bibMat = new THREE.MeshToonMaterial({
    color: 0x89d4f5,
    gradientMap: getClinicToonGrad(),
    side: THREE.FrontSide,
  });
  const clipMat = new THREE.MeshStandardMaterial({
    color: 0xdbe5f0,
    roughness: 0.2,
    metalness: 0.85,
  });
  const outlineMat = createScreenSpaceOutlineMaterial(1.55, INK);

  // Silver bib-clip chain curving cleanly around the neck base (inside torsoPivot coords)
  const chainGeo = new THREE.TorusGeometry(0.092, 0.0046, 6, 22, Math.PI * 1.45);
  const chainMesh = new THREE.Mesh(chainGeo, clipMat);
  chainMesh.position.set(0, 0.408, 0.004);
  chainMesh.rotation.x = Math.PI * 0.52;
  chainMesh.rotation.z = Math.PI * 0.78;
  collarGroup.add(chainMesh);

  // Two small metallic alligator clips hugging upper corners of bib at front chest
  const clipGeo = new THREE.BoxGeometry(0.017, 0.024, 0.012);
  for (const sx of [-0.088, 0.088]) {
    const clip = new THREE.Mesh(clipGeo, clipMat);
    clip.position.set(sx, 0.398, 0.122);
    collarGroup.add(clip);
  }

  // Grid dimensions for dynamic cloth simulation
  const COLS = 9;
  const ROWS = 8;
  const N = COLS * ROWS;
  const HALF_W = 0.124;
  const HEIGHT = 0.305;

  // Compute torso-local anchor + initial rest surface wrapping chest contour
  const anchorLocal = new Float32Array(N * 3);
  const evalChestSurface = (c: number, r: number, out: THREE.Vector3) => {
    const u = c / (COLS - 1); // 0..1
    const v = r / (ROWS - 1); // 0 top .. 1 bottom
    const normX = (u - 0.5) * 2; // -1..1
    const flare = 0.94 + 0.12 * v;
    const lx = normX * HALF_W * flare;
    const collarDrop = (1 - v) * (1 - normX * normX) * 0.022;
    const ly = 0.402 - v * HEIGHT - collarDrop;
    // Match SeamlessSkinnedBody chest + waist profile (chest rZ ~0.104 at upper chest, tapering slightly near waist)
    const chestZProfile = 0.104 * (1 - v * 0.12) + 0.015;
    const lz = chestZProfile + 0.014 * (1 - normX * normX) + v * 0.012;
    out.set(lx, ly, lz);
  };

  const tmpV = new THREE.Vector3();
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const idx = r * COLS + c;
      evalChestSurface(c, r, tmpV);
      anchorLocal[idx * 3] = tmpV.x;
      anchorLocal[idx * 3 + 1] = tmpV.y;
      anchorLocal[idx * 3 + 2] = tmpV.z;
    }
  }

  // Verlet SoA state (front = P, prev = Q)
  const px = new Float32Array(N);
  const py = new Float32Array(N);
  const pz = new Float32Array(N);
  const qx = new Float32Array(N);
  const qy = new Float32Array(N);
  const qz = new Float32Array(N);

  // Precompute spring constraints (structural + shear + row skip bend)
  const consA: number[] = [];
  const consB: number[] = [];
  const consLen: number[] = [];
  const addCons = (a: number, b: number) => {
    const dx = anchorLocal[a * 3] - anchorLocal[b * 3];
    const dy = anchorLocal[a * 3 + 1] - anchorLocal[b * 3 + 1];
    const dz = anchorLocal[a * 3 + 2] - anchorLocal[b * 3 + 2];
    const d = Math.hypot(dx, dy, dz);
    if (d > 1e-4) {
      consA.push(a);
      consB.push(b);
      consLen.push(d);
    }
  };
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const id = r * COLS + c;
      if (c + 1 < COLS) addCons(id, id + 1);
      if (r + 1 < ROWS) addCons(id, id + COLS);
      if (c + 1 < COLS && r + 1 < ROWS) {
        addCons(id, id + COLS + 1);
        addCons(id + 1, id + COLS);
      }
      if (r + 2 < ROWS) addCons(id, id + COLS * 2);
      if (c + 2 < COLS) addCons(id, id + 2);
    }
  }

  // Build double-layered thick cloth mesh geometry (Front N vertices + Back N vertices + stitched border)
  const bibGeo = new THREE.BufferGeometry();
  const positions = new Float32Array(N * 2 * 3);
  const normals = new Float32Array(N * 2 * 3);
  const uvs = new Float32Array(N * 2 * 2);
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const id = r * COLS + c;
      const u = c / (COLS - 1);
      const v = 1 - r / (ROWS - 1);
      uvs[id * 2] = u;
      uvs[id * 2 + 1] = v;
      uvs[(N + id) * 2] = u;
      uvs[(N + id) * 2 + 1] = v;
    }
  }

  const indices: number[] = [];
  for (let r = 0; r < ROWS - 1; r++) {
    for (let c = 0; c < COLS - 1; c++) {
      const a = r * COLS + c;
      const b = a + 1;
      const d = a + COLS;
      const e = d + 1;
      // Front faces (+Z)
      indices.push(a, d, b, b, d, e);
      // Back faces (-Z)
      const ba = N + a;
      const bb = N + b;
      const bd = N + d;
      const be = N + e;
      indices.push(ba, bb, bd, bb, be, bd);
    }
  }
  // Stitch perimeter border edges so front & back form a watertight cloth shell for clean outline!
  for (let c = 0; c < COLS - 1; c++) {
    // Top edge (r = 0)
    const f0 = c;
    const f1 = c + 1;
    indices.push(f0, f1, N + f0, f1, N + f1, N + f0);
    // Bottom edge (r = ROWS - 1)
    const b0 = (ROWS - 1) * COLS + c;
    const b1 = b0 + 1;
    indices.push(b0, N + b0, b1, b1, N + b0, N + b1);
  }
  for (let r = 0; r < ROWS - 1; r++) {
    // Left edge (c = 0)
    const l0 = r * COLS;
    const l1 = (r + 1) * COLS;
    indices.push(l0, N + l0, l1, l1, N + l0, N + l1);
    // Right edge (c = COLS - 1)
    const r0 = r * COLS + (COLS - 1);
    const r1 = (r + 1) * COLS + (COLS - 1);
    indices.push(r0, r1, N + r0, r1, N + r1, N + r0);
  }

  bibGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  bibGeo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  bibGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  bibGeo.setIndex(indices);

  const bibMesh = new THREE.Mesh(bibGeo, bibMat);
  bibMesh.castShadow = true;
  bibMesh.frustumCulled = false;

  // Share the exact dynamic BufferGeometry with outlineMesh so ink outline tracks cloth every frame!
  const outlineMesh = new THREE.Mesh(bibGeo, outlineMat);
  outlineMesh.castShadow = false;
  outlineMesh.frustumCulled = false;
  clothGroup.add(bibMesh, outlineMesh);

  disposables.push(bibMat, clipMat, chainGeo, clipGeo, bibGeo);

  // Scratch vectors & matrices (zero GC in loop)
  const _invTorsoMat = new THREE.Matrix4();
  const _prevAnchorMid = new THREE.Vector3();
  const _curAnchorMid = new THREE.Vector3();
  const _pWorld = new THREE.Vector3();
  const _pLocal = new THREE.Vector3();
  let initialized = false;

  const writeMeshFromParticles = (torsoMat: THREE.Matrix4) => {
    const posAttr = bibGeo.getAttribute('position') as THREE.BufferAttribute;
    // Compute torso world +Z normal direction as gentle thickness offset axis
    const e = torsoMat.elements;
    let nzX = e[8];
    let nzY = e[9];
    let nzZ = e[10];
    const nzLen = Math.hypot(nzX, nzY, nzZ) || 1;
    nzX /= nzLen;
    nzY /= nzLen;
    nzZ /= nzLen;

    const halfThick = 0.0022;
    for (let i = 0; i < N; i++) {
      const x = px[i];
      const y = py[i];
      const z = pz[i];
      posAttr.setXYZ(i, x + nzX * halfThick, y + nzY * halfThick, z + nzZ * halfThick);
      posAttr.setXYZ(N + i, x - nzX * halfThick, y - nzY * halfThick, z - nzZ * halfThick);
    }
    posAttr.needsUpdate = true;
    bibGeo.computeVertexNormals();
  };

  const collideChestInTorsoLocal = (torsoMat: THREE.Matrix4) => {
    _invTorsoMat.copy(torsoMat).invert();
    for (let r = 1; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const i = r * COLS + c;
        _pWorld.set(px[i], py[i], pz[i]);
        _pLocal.copy(_pWorld).applyMatrix4(_invTorsoMat);

        // Chest & torso collider envelope in torsoPivot space: keep bib cleanly outside shirt surface!
        const chestCenterY = 0.22;
        const rx = 0.142;
        const ry = 0.245;
        const rz = 0.114;
        const nx = _pLocal.x / rx;
        const ny = (_pLocal.y - chestCenterY) / ry;
        const nz = _pLocal.z / rz;
        const d2 = nx * nx + ny * ny + nz * nz;
        if (d2 < 1.0 && _pLocal.y > 0.02 && _pLocal.y < 0.44) {
          // Push particle forward cleanly (+Z chest front) outside torso ellipsoid
          const zMin = rz * Math.sqrt(Math.max(0.02, 1.0 - Math.min(0.96, nx * nx + ny * ny * 0.42)));
          if (_pLocal.z < zMin) {
            _pLocal.z = zMin;
          }
          _pWorld.copy(_pLocal).applyMatrix4(torsoMat);
          px[i] = _pWorld.x;
          py[i] = _pWorld.y;
          pz[i] = _pWorld.z;
        }
      }
    }
  };

  const resetPose = (torsoMat: THREE.Matrix4) => {
    for (let i = 0; i < N; i++) {
      _pWorld
        .set(anchorLocal[i * 3], anchorLocal[i * 3 + 1], anchorLocal[i * 3 + 2])
        .applyMatrix4(torsoMat);
      px[i] = qx[i] = _pWorld.x;
      py[i] = qy[i] = _pWorld.y;
      pz[i] = qz[i] = _pWorld.z;
    }
    _prevAnchorMid.set(px[4], py[4], pz[4]);
    initialized = true;
    writeMeshFromParticles(torsoMat);
  };

  const stepPhysics = (torsoMat: THREE.Matrix4, dt: number, iterations: number) => {
    const safeDt = Math.min(0.033, Math.max(0.002, dt));
    const dt2 = safeDt * safeDt;
    const damp = 0.90;

    // 1. Pin top collar row (r = 0) & subtle collar edge follow
    for (let c = 0; c < COLS; c++) {
      _pWorld
        .set(anchorLocal[c * 3], anchorLocal[c * 3 + 1], anchorLocal[c * 3 + 2])
        .applyMatrix4(torsoMat);
      px[c] = qx[c] = _pWorld.x;
      py[c] = qy[c] = _pWorld.y;
      pz[c] = qz[c] = _pWorld.z;
    }

    // 2. Verlet integration with gravity & gentle natural drape inertia
    const gravY = -7.8;
    for (let i = COLS; i < N; i++) {
      const vx = (px[i] - qx[i]) * damp;
      const vy = (py[i] - qy[i]) * damp;
      const vz = (pz[i] - qz[i]) * damp;
      qx[i] = px[i];
      qy[i] = py[i];
      qz[i] = pz[i];
      px[i] += vx;
      py[i] += vy + gravY * dt2;
      pz[i] += vz;
    }

    // 3. Distance constraints + torso collision clearance
    for (let it = 0; it < iterations; it++) {
      for (let k = 0; k < consA.length; k++) {
        const a = consA[k];
        const b = consB[k];
        const dx = px[b] - px[a];
        const dy = py[b] - py[a];
        const dz = pz[b] - pz[a];
        const dist = Math.hypot(dx, dy, dz) || 1e-5;
        const diff = (dist - consLen[k]) / dist;
        const aPin = a < COLS;
        const bPin = b < COLS;
        if (aPin && bPin) continue;
        if (aPin) {
          px[b] -= dx * diff;
          py[b] -= dy * diff;
          pz[b] -= dz * diff;
        } else if (bPin) {
          px[a] += dx * diff;
          py[a] += dy * diff;
          pz[a] += dz * diff;
        } else {
          const half = diff * 0.5;
          px[a] += dx * half;
          py[a] += dy * half;
          pz[a] += dz * half;
          px[b] -= dx * half;
          py[b] -= dy * half;
          pz[b] -= dz * half;
        }
      }
      if (it % 2 === 1 || it === iterations - 1) {
        collideChestInTorsoLocal(torsoMat);
      }
    }
  };

  const update = (torsoMat: THREE.Matrix4, dt: number, frozen = false) => {
    _curAnchorMid
      .set(anchorLocal[4 * 3], anchorLocal[4 * 3 + 1], anchorLocal[4 * 3 + 2])
      .applyMatrix4(torsoMat);

    // On first frame OR scrub/hard-cut teleport (>0.35m jump), snap cleanly & settle 16 substeps
    const jumpDist = initialized ? _curAnchorMid.distanceTo(_prevAnchorMid) : 99;
    if (!initialized || jumpDist > 0.35) {
      resetPose(torsoMat);
      for (let s = 0; s < 14; s++) {
        stepPhysics(torsoMat, 1 / 60, 5);
      }
    } else if (!frozen) {
      stepPhysics(torsoMat, dt, 6);
    } else {
      // Frozen beat still keeps top row pinned and collision valid
      stepPhysics(torsoMat, 0.001, 2);
    }

    _prevAnchorMid.copy(_curAnchorMid);
    writeMeshFromParticles(torsoMat);
  };

  return {
    collarGroup,
    clothGroup,
    setVisible: (v: boolean) => {
      collarGroup.visible = v;
      clothGroup.visible = v;
    },
    resetPose,
    update,
  };
}

/**
 * Legacy static fallback alias (kept for API compatibility).
 */
export function buildDentalBibGroup(disposables: DentistDisposable[]): THREE.Group {
  const g = new THREE.Group();
  const rig = buildDynamicDentalBibRig(disposables);
  rig.resetPose(new THREE.Matrix4());
  g.add(rig.collarGroup, rig.clothGroup);
  return g;
}

/**
 * Builds the Dentist's pulled-down light-blue surgical mask hugging the sculpted chin contour
 * cleanly with pleated relief folds and continuous white elastic ear straps anchored to both ears.
 */
export function buildPulledDownMaskGroup(disposables: DentistDisposable[]): THREE.Group {
  const g = new THREE.Group();
  g.name = 'dentist_chin_mask';

  const maskMat = new THREE.MeshToonMaterial({
    color: 0x5ec6f2,
    gradientMap: getClinicToonGrad(),
    side: THREE.FrontSide,
  });
  const pleatLineMat = new THREE.MeshBasicMaterial({ color: 0x2299d8 });
  const strapMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });

  // Head proportions matching Stickman3DRig (HEAD_RX = 0.26, HEAD_RY = 0.245, HEAD_RZ = 0.23)
  const HEAD_RX = 0.26;
  const HEAD_RY = 0.245;
  const HEAD_RZ = 0.23;

  // Build contoured front + back shell conforming tightly to chin BELOW open mouth (ny <= -0.54)!
  const cols = 18;
  const rows = 8;
  const countPerSide = cols * rows;
  const positions = new Float32Array(countPerSide * 2 * 3);
  const p = new THREE.Vector3();
  const pxV = new THREE.Vector3();
  const pyV = new THREE.Vector3();

  const evalChinSurface = (theta: number, ny: number, out: THREE.Vector3) => {
    const ringR = Math.sqrt(Math.max(0.02, 1 - ny * ny));
    const nx = ringR * Math.sin(theta);
    const nz = ringR * Math.cos(theta);
    deformStylizedHeadUnitPoint(nx, ny, nz, out);
    out.set(out.x * HEAD_RX, out.y * HEAD_RY, out.z * HEAD_RZ);
  };

  for (let r = 0; r < rows; r++) {
    const v = r / (rows - 1); // 0 bottom chin .. 1 upper edge strictly below mouth
    const ny = -0.93 + v * 0.39; // [-0.93 .. -0.54]
    const thetaSpan = 0.80 + v * 0.08;
    const pleatWave = Math.sin(v * Math.PI * 3.0) * Math.sin(v * Math.PI);
    const offsetOuter = 0.0068 + Math.max(0, pleatWave) * 0.0032 + (1 - v) * 0.0020;
    const offsetInner = 0.0014;

    for (let c = 0; c < cols; c++) {
      const u = c / (cols - 1);
      const theta = (u - 0.5) * 2 * thetaSpan;
      evalChinSurface(theta, ny, p);
      evalChinSurface(theta + 0.02, ny, pxV);
      evalChinSurface(theta, ny + 0.02, pyV);

      const tx = pxV.x - p.x;
      const ty = pxV.y - p.y;
      const tz = pxV.z - p.z;
      const bx = pyV.x - p.x;
      const by = pyV.y - p.y;
      const bz = pyV.z - p.z;
      let gx = ty * bz - tz * by;
      let gy = tz * bx - tx * bz;
      let gz = tx * by - ty * bx;
      const gLen = Math.hypot(gx, gy, gz) || 1;
      gx /= gLen;
      gy /= gLen;
      gz /= gLen;

      const idx = r * cols + c;
      positions[idx * 3] = p.x + gx * offsetOuter;
      positions[idx * 3 + 1] = p.y + gy * offsetOuter;
      positions[idx * 3 + 2] = p.z + gz * offsetOuter;

      positions[(countPerSide + idx) * 3] = p.x + gx * offsetInner;
      positions[(countPerSide + idx) * 3 + 1] = p.y + gy * offsetInner;
      positions[(countPerSide + idx) * 3 + 2] = p.z + gz * offsetInner;
    }
  }

  const indices: number[] = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = a + cols;
      const e = d + 1;
      indices.push(a, b, d, b, e, d);
      const ba = countPerSide + a;
      const bb = countPerSide + b;
      const bd = countPerSide + d;
      const be = countPerSide + e;
      indices.push(ba, bd, bb, bb, bd, be);
    }
  }
  for (let c = 0; c < cols - 1; c++) {
    const t0 = (rows - 1) * cols + c;
    const t1 = t0 + 1;
    indices.push(t0, countPerSide + t0, t1, t1, countPerSide + t0, countPerSide + t1);
    indices.push(c, c + 1, countPerSide + c, c + 1, countPerSide + c + 1, countPerSide + c);
  }
  for (let r = 0; r < rows - 1; r++) {
    const l0 = r * cols;
    const l1 = (r + 1) * cols;
    indices.push(l0, l1, countPerSide + l0, l1, countPerSide + l1, countPerSide + l0);
    const rr0 = r * cols + (cols - 1);
    const rr1 = (r + 1) * cols + (cols - 1);
    indices.push(rr0, countPerSide + rr0, rr1, rr1, countPerSide + rr0, countPerSide + rr1);
  }

  const maskGeo = new THREE.BufferGeometry();
  maskGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  maskGeo.setIndex(indices);
  maskGeo.computeVertexNormals();

  const maskMesh = new THREE.Mesh(maskGeo, maskMat);
  maskMesh.castShadow = true;
  addScreenSpaceOutline(maskMesh, 1.3, INK);
  g.add(maskMesh);

  // Two crisp horizontal pleat accents across the lowered chin mask front
  for (const nyPleat of [-0.66, -0.79]) {
    const curvePts: THREE.Vector3[] = [];
    for (let s = 0; s <= 10; s++) {
      const theta = ((s / 10) - 0.5) * 1.46;
      const vPt = new THREE.Vector3();
      evalChinSurface(theta, nyPleat, vPt);
      const len = vPt.length() || 1;
      vPt.addScaledVector(vPt.clone().divideScalar(len), 0.0105);
      curvePts.push(vPt);
    }
    const pleatGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curvePts), 14, 0.0017, 5, false);
    const pleatMesh = new THREE.Mesh(pleatGeo, pleatLineMat);
    g.add(pleatMesh);
    disposables.push(pleatGeo);
  }

  // Continuous white elastic ear-loop straps routed flush along sculpted cheeks directly into ears!
  for (const sx of [-1, 1]) {
    const earAnchor = new THREE.Vector3(sx * HEAD_RX * 0.915, -0.028, -0.022);
    const cheekUpper = new THREE.Vector3();
    evalChinSurface(sx * 1.05, -0.38, cheekUpper);
    cheekUpper.multiplyScalar(1.028);

    const maskTopCorner = new THREE.Vector3();
    evalChinSurface(sx * 0.85, -0.55, maskTopCorner);
    maskTopCorner.multiplyScalar(1.032);

    const maskBotCorner = new THREE.Vector3();
    evalChinSurface(sx * 0.78, -0.88, maskBotCorner);
    maskBotCorner.multiplyScalar(1.034);

    const cheekLower = new THREE.Vector3();
    evalChinSurface(sx * 1.06, -0.58, cheekLower);
    cheekLower.multiplyScalar(1.030);

    const upperCurve = new THREE.CatmullRomCurve3([maskTopCorner, cheekUpper, earAnchor]);
    const lowerCurve = new THREE.CatmullRomCurve3([maskBotCorner, cheekLower, earAnchor]);
    const upperStrapGeo = new THREE.TubeGeometry(upperCurve, 12, 0.0030, 6, false);
    const lowerStrapGeo = new THREE.TubeGeometry(lowerCurve, 12, 0.0028, 6, false);
    g.add(new THREE.Mesh(upperStrapGeo, strapMat), new THREE.Mesh(lowerStrapGeo, strapMat));
    disposables.push(upperStrapGeo, lowerStrapGeo);
  }

  disposables.push(maskMat, pleatLineMat, strapMat, maskGeo);
  return g;
}

/**
 * Builds animated translucent glistening tear drops attached below the Dentist's eyes
 * for crying beats (1B, 2C, 3A, 3B, 3C) — clean visual comedy, zero text/floating UI!
 */
export function buildTeardropsGroup(disposables: DentistDisposable[]): {
  group: THREE.Group;
  drops: THREE.Mesh[];
} {
  const group = new THREE.Group();
  group.name = 'dentist_teardrops';

  const tearMat = new THREE.MeshStandardMaterial({
    color: 0x93e2ff,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.25,
    roughness: 0.1,
    metalness: 0.1,
    transparent: true,
    opacity: 0.88,
  });
  const dropGeo = new THREE.SphereGeometry(0.017, 10, 10);
  dropGeo.scale(0.85, 1.35, 0.85);
  disposables.push(tearMat, dropGeo);

  const drops: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(dropGeo, tearMat);
    m.visible = false;
    group.add(m);
    drops.push(m);
  }
  return { group, drops };
}
