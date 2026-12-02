import * as THREE from 'three';
import {
  addInkOutline,
  createBackdropShader,
  createMirrorReflectiveShaderMaterial,
  createToonGradient,
} from './shaders';
import { ScientistCardRig, ScientistDrawState } from './toonCast';
import type { CameraFocusContext } from './cameraMath';
import {
  buildPropMesh,
  BuiltProp,
  makeContactShadowTexture,
  makeLightShaftTexture,
  makeSignTexture,
  makeTileTexture,
  makeWoodPlankTexture,
} from './modularProps';
import type { WorldHandles } from './worldBuilder';
import type { LightPresetKey } from '../story/penicillinData';
import {
  DirectorOverrides,
  EditableObjectId,
  getLightingOverride,
  getObjectOverride,
} from '../story/directorStore';
import {
  mapLightMoodToPresetKey,
  PropAssetId,
  ShortProject,
  StudioSceneBeat,
} from '../story/studioTypes';
import { getCharacterPreset } from '../story/assetCatalog';

const MODULAR_LIGHT_MOODS: Record<
  LightPresetKey,
  {
    top: string;
    horizon: string;
    fog: string;
    keyColor: string;
    keyIntensity: number;
    hemiSky: string;
    hemiGround: string;
    hemiIntensity: number;
    rimColor: string;
    rimIntensity: number;
    shaftOpacity: number;
    shaftColor: string;
  }
> = {
  london_day: {
    top: '#244e8f',
    horizon: '#b8d7f0',
    fog: '#adc9e3',
    keyColor: '#ffe7bd',
    keyIntensity: 2.35,
    hemiSky: '#86bdf0',
    hemiGround: '#322b44',
    hemiIntensity: 0.6,
    rimColor: '#fde68a',
    rimIntensity: 2.2,
    shaftOpacity: 0.45,
    shaftColor: '#fff1c9',
  },
  vacation_golden: {
    top: '#4e3775',
    horizon: '#ffbe70',
    fog: '#dfa26b',
    keyColor: '#ffb15e',
    keyIntensity: 2.55,
    hemiSky: '#ebb082',
    hemiGround: '#2c2246',
    hemiIntensity: 0.56,
    rimColor: '#ff8e3c',
    rimIntensity: 2.8,
    shaftOpacity: 0.62,
    shaftColor: '#ffd080',
  },
  sep3_cool: {
    top: '#1e365c',
    horizon: '#7da5cc',
    fog: '#7297ba',
    keyColor: '#dbeafe',
    keyIntensity: 2.15,
    hemiSky: '#7ab2f0',
    hemiGround: '#252f46',
    hemiIntensity: 0.56,
    rimColor: '#34d399',
    rimIntensity: 3.1,
    shaftOpacity: 0.3,
    shaftColor: '#c7e3ff',
  },
  macro_dish: {
    top: '#0f1c33',
    horizon: '#234466',
    fog: '#1c354f',
    keyColor: '#e0f2fe',
    keyIntensity: 2.0,
    hemiSky: '#53b7d8',
    hemiGround: '#161f32',
    hemiIntensity: 0.52,
    rimColor: '#2dd4bf',
    rimIntensity: 3.8,
    shaftOpacity: 0.16,
    shaftColor: '#99f6e4',
  },
  eureka_spark: {
    top: '#222d54',
    horizon: '#6883b8',
    fog: '#4f6899',
    keyColor: '#fef08a',
    keyIntensity: 2.45,
    hemiSky: '#98ccf5',
    hemiGround: '#241f57',
    hemiIntensity: 0.55,
    rimColor: '#fbbf24',
    rimIntensity: 4.0,
    shaftOpacity: 0.4,
    shaftColor: '#fef08a',
  },
  basement_cool: {
    top: '#0c1d2b',
    horizon: '#1e4859',
    fog: '#153745',
    keyColor: '#99f6e4',
    keyIntensity: 2.1,
    hemiSky: '#3cc7b4',
    hemiGround: '#101a24',
    hemiIntensity: 0.52,
    rimColor: '#2dd4bf',
    rimIntensity: 3.6,
    shaftOpacity: 0.0,
    shaftColor: '#5eead4',
  },
  thermal_split: {
    top: '#2a224d',
    horizon: '#fb923c',
    fog: '#c47555',
    keyColor: '#ffd28a',
    keyIntensity: 2.35,
    hemiSky: '#93c5fd',
    hemiGround: '#452b23',
    hemiIntensity: 0.58,
    rimColor: '#38bdf8',
    rimIntensity: 3.4,
    shaftOpacity: 0.35,
    shaftColor: '#fde68a',
  },
  hero_penicillin: {
    top: '#1e274a',
    horizon: '#f5b867',
    fog: '#ba8c5d',
    keyColor: '#ffe09e',
    keyIntensity: 2.7,
    hemiSky: '#f5d27a',
    hemiGround: '#2b2042',
    hemiIntensity: 0.62,
    rimColor: '#fbbf24',
    rimIntensity: 4.2,
    shaftOpacity: 0.6,
    shaftColor: '#ffe599',
  },
};

export function buildModularWorld(
  scene: THREE.Scene,
  isSoftwareGl: boolean,
  project: ShortProject,
): WorldHandles {
  const root = new THREE.Group();
  scene.add(root);

  const rigVersion = project.rigVersion ?? 'v2';
  const toonGrad = createToonGradient([115, 190, 255]);
  const contactTex = makeContactShadowTexture();
  const shaftTex = makeLightShaftTexture();
  const woodTex = makeWoodPlankTexture('#a86b3e', '#9c6036');
  const tileTex = makeTileTexture(
    project.stageTheme === 'gym' ? '#5c6472' : project.palette.floor,
    project.stageTheme === 'gym' ? '#67707e' : '#cbd5e1',
    project.stageTheme === 'gym' ? '#404754' : '#607385',
  );
  const signTex = makeSignTexture(
    project.signTitle || project.title.toUpperCase(),
    project.signSubtitle || project.language.toUpperCase(),
    project.stageTheme === 'gym' ? '#1e2430' : '#f8fafc',
    project.stageTheme === 'gym' ? '#f8fafc' : '#1e293b',
    project.palette.accent || '#10b981',
  );

  const disposables: { dispose: () => void }[] = [
    toonGrad,
    contactTex,
    shaftTex,
    woodTex,
    tileTex,
    signTex,
  ];

  const toon = (color: number | string, opts: Partial<THREE.MeshToonMaterialParameters> = {}) => {
    const mat = new THREE.MeshToonMaterial({
      color,
      gradientMap: toonGrad,
      ...opts,
    });
    disposables.push(mat);
    return mat;
  };

  const addContactShadow = (parent: THREE.Object3D, w: number, d: number, y = 0.005, opacity = 0.6) => {
    const mat = new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      opacity,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    disposables.push(mat);
    const geom = new THREE.PlaneGeometry(w, d);
    geom.rotateX(-Math.PI / 2);
    const disc = new THREE.Mesh(geom, mat);
    disc.position.y = y;
    parent.add(disc);
    return disc;
  };

  // Sky / Horizon Backdrop
  const { material: backdropMat, uniforms: backdropUniforms } = createBackdropShader(
    project.palette.skyTop,
    project.palette.skyHorizon,
  );
  disposables.push(backdropMat);
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(28, 24, 16), backdropMat);
  root.add(skyDome);

  // Layered Lighting
  const hemiLight = new THREE.HemisphereLight(0x86bdf0, 0x322b44, 0.58);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xffe7bd, 2.35);
  keyLight.position.set(3.8, 6.8, 4.6);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -3.8;
    keyLight.shadow.camera.right = 3.8;
    keyLight.shadow.camera.top = 3.8;
    keyLight.shadow.camera.bottom = -3.8;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 18;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.035;
  }
  scene.add(keyLight);

  const rimLight = new THREE.PointLight(project.palette.accent || '#34d399', 2.8, 8);
  rimLight.position.set(0.15, 1.85, -0.75);
  scene.add(rimLight);

  // Volumetric Sunbeam Shafts
  const shaftMat = new THREE.MeshBasicMaterial({
    map: shaftTex,
    color: 0xfff1c9,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  disposables.push(shaftMat);
  const shaftGroup = new THREE.Group();
  const shaft1 = new THREE.Mesh(new THREE.PlaneGeometry(1.85, 3.6), shaftMat);
  shaft1.position.set(0, 1.95, -0.85);
  shaft1.rotation.x = 0.68;
  shaftGroup.add(shaft1);
  root.add(shaftGroup);

  // Build Stage Theme Geometry
  const theme = project.stageTheme;
  const stageSurfaceGroup = new THREE.Group();
  root.add(stageSurfaceGroup);

  let propSurfaceY = 0.95;
  let oceanMesh: THREE.Mesh | null = null;
  let corridorLight: THREE.PointLight | null = null;
  const ambientAnimatedProps: BuiltProp[] = [];
  const bgExtraRigs: {
    rig: ScientistCardRig;
    pose: ScientistDrawState['pose'];
    expression: ScientistDrawState['expression'];
    heldProp: ScientistDrawState['prop'];
    facingYaw: number;
    phaseOffset: number;
    appearance: ReturnType<typeof getCharacterPreset>;
  }[] = [];

  if (theme === 'science_lab' || theme === 'cozy_desk') {
    const floorMat = toon('#ffffff', { map: theme === 'cozy_desk' ? woodTex : tileTex });
    const floorMain = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.22, 6.4), floorMat);
    floorMain.position.set(0, -0.11, -0.15);
    floorMain.receiveShadow = true;
    root.add(floorMain);

    const wallMat = toon(project.palette.wall || (theme === 'cozy_desk' ? '#efe3d1' : '#d7e1eb'));
    const backWallL = new THREE.Mesh(new THREE.BoxGeometry(3.2, 5.2, 0.25), wallMat);
    backWallL.position.set(-2.9, 2.6, -2.5);
    backWallL.receiveShadow = true;
    const backWallR = new THREE.Mesh(new THREE.BoxGeometry(3.2, 5.2, 0.25), wallMat);
    backWallR.position.set(2.9, 2.6, -2.5);
    backWallR.receiveShadow = true;
    const backWallB = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.2, 0.25), wallMat);
    backWallB.position.set(0, 0.6, -2.5);
    backWallB.receiveShadow = true;
    const backWallT = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.5, 0.25), wallMat);
    backWallT.position.set(0, 4.45, -2.5);
    backWallT.receiveShadow = true;

    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.25, 5.2, 7.6), wallMat);
    sideL.position.set(-4.35, 2.6, 1.1);
    const sideR = new THREE.Mesh(new THREE.BoxGeometry(0.25, 5.2, 7.6), wallMat);
    sideR.position.set(4.35, 2.6, 1.1);
    root.add(backWallL, backWallR, backWallB, backWallT, sideL, sideR);

    // Desk / Workbench
    const frameMat = toon('#3b2820');
    const topMat = toon('#ffffff', { map: woodTex });
    const benchTop = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.14, 1.06), topMat);
    benchTop.position.set(0.18, 0.88, 0.05);
    benchTop.castShadow = true;
    benchTop.receiveShadow = true;
    addInkOutline(benchTop, 1.02);
    stageSurfaceGroup.add(benchTop);

    for (const lx of [-1.25, 1.6]) {
      for (const lz of [-0.38, 0.48]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.88, 0.12), frameMat);
        leg.position.set(lx, 0.44, lz);
        leg.castShadow = true;
        addInkOutline(leg, 1.05);
        stageSurfaceGroup.add(leg);
      }
    }

    if (theme === 'cozy_desk') {
      // Cozy shelf & warm desk lamp glow sphere
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.36), frameMat);
      shelf.position.set(2.2, 2.3, -2.2);
      shelf.castShadow = true;
      addInkOutline(shelf, 1.04);
      root.add(shelf);
    }
    propSurfaceY = 0.95;
  } else if (theme === 'city_street') {
    const road = new THREE.Mesh(new THREE.BoxGeometry(11, 0.22, 9), toon('#2c3240'));
    road.position.set(0, -0.11, 0);
    road.receiveShadow = true;
    root.add(road);

    const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.12, 2.6), toon('#64748b'));
    sidewalk.position.set(0, 0.06, -1.2);
    sidewalk.receiveShadow = true;
    addInkOutline(sidewalk, 1.01);
    stageSurfaceGroup.add(sidewalk);

    // Stylized city buildings
    const bColors = ['#475569', '#3b4a66', '#334155', '#525b76'];
    const bConfigs = [
      { x: -3.2, z: -3.8, w: 1.9, h: 4.8 },
      { x: -1.1, z: -4.2, w: 1.7, h: 5.8 },
      { x: 1.2, z: -4.0, w: 1.8, h: 5.1 },
      { x: 3.3, z: -3.7, w: 1.9, h: 4.5 },
    ];
    bConfigs.forEach((b, i) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, 1.6), toon(bColors[i % bColors.length]));
      mesh.position.set(b.x, b.h / 2, b.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      addInkOutline(mesh, 1.02);
      root.add(mesh);
    });
    propSurfaceY = 0.12;
  } else if (theme === 'ocean_deck') {
    // Ocean surface + Timber ship deck
    const waterMat = toon('#0284c7');
    oceanMesh = new THREE.Mesh(new THREE.PlaneGeometry(24, 24, 12, 12), waterMat);
    oceanMesh.rotation.x = -Math.PI / 2;
    oceanMesh.position.set(0, -0.45, -1);
    oceanMesh.receiveShadow = true;
    root.add(oceanMesh);

    const deckMat = toon('#ffffff', { map: woodTex });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.35, 4.2), deckMat);
    deck.position.set(0, -0.175, -0.35);
    deck.receiveShadow = true;
    addInkOutline(deck, 1.015);
    stageSurfaceGroup.add(deck);

    // Ship rail
    const railMat = toon('#6b4423');
    const railTop = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.1, 0.14), railMat);
    railTop.position.set(0, 0.85, -2.25);
    railTop.castShadow = true;
    addInkOutline(railTop, 1.04);
    stageSurfaceGroup.add(railTop);
    for (let px = -2.4; px <= 2.41; px += 0.8) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.85, 0.1), railMat);
      post.position.set(px, 0.425, -2.25);
      post.castShadow = true;
      stageSurfaceGroup.add(post);
    }
    propSurfaceY = 0.0;
  } else if (theme === 'gym') {
    // Spacious Gym Floor (Gray Tiles) + Lighter Gray Walls
    const grayFloorMat = toon('#ffffff', { map: tileTex });
    const gymFloor = new THREE.Mesh(new THREE.BoxGeometry(14.4, 0.24, 10.8), grayFloorMat);
    gymFloor.position.set(0, -0.12, -0.65);
    gymFloor.receiveShadow = true;
    root.add(gymFloor);

    // Central gray lifting platform zone with accent trim
    const platformMat = toon('#474f5c');
    const liftingPlatform = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.025, 2.8), platformMat);
    liftingPlatform.position.set(0, 0.012, -0.35);
    liftingPlatform.receiveShadow = true;
    stageSurfaceGroup.add(liftingPlatform);

    const stripeMat = toon(project.palette.accent || '#f97316');
    const laneTrimF = new THREE.Mesh(new THREE.BoxGeometry(7.24, 0.03, 0.08), stripeMat);
    laneTrimF.position.set(0, 0.016, 1.05);
    const laneTrimB = new THREE.Mesh(new THREE.BoxGeometry(7.24, 0.03, 0.08), stripeMat);
    laneTrimB.position.set(0, 0.016, -1.75);
    stageSurfaceGroup.add(laneTrimF, laneTrimB);

    // Lighter-tone gray industrial gym walls
    const wallMat = toon(project.palette.wall || '#b4bcc9');
    const wainscotMat = toon('#8d97a6');
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(14.4, 6.4, 0.28), wallMat);
    backWall.position.set(0, 3.2, -4.1);
    backWall.receiveShadow = true;
    const backTrim = new THREE.Mesh(new THREE.BoxGeometry(14.4, 0.95, 0.3), wainscotMat);
    backTrim.position.set(0, 0.475, -4.08);
    backTrim.receiveShadow = true;
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 6.4, 11.4), wallMat);
    sideL.position.set(-6.75, 3.2, 1.2);
    const sideR = new THREE.Mesh(new THREE.BoxGeometry(0.28, 6.4, 11.4), wallMat);
    sideR.position.set(6.75, 3.2, 1.2);
    root.add(backWall, backTrim, sideL, sideR);

    // Wide framed studio wall mirror with reflective GLSL shader
    const frameMat = toon('#334155');
    const mirrorFrame = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.65, 0.08), frameMat);
    mirrorFrame.position.set(0.35, 1.85, -3.93);
    addInkOutline(mirrorFrame, 1.02);
    const { material: mirrorGlassMat, uniforms: wallMirrorUniforms } =
      createMirrorReflectiveShaderMaterial({
        skyTop: project.palette.skyTop || '#334155',
        skyHorizon: project.palette.skyHorizon || '#94a3b8',
        floorColor: project.palette.floor || '#5c6472',
        accentColor: project.palette.accent || '#f97316',
        tint: '#c8e0f0',
        reflectivity: 0.86,
      });
    disposables.push(mirrorGlassMat);

    const wallMirrorGroup = new THREE.Group();
    const mirrorGlass = new THREE.Mesh(new THREE.PlaneGeometry(4.96, 2.42), mirrorGlassMat);
    mirrorGlass.position.set(0.35, 1.85, -3.88);
    wallMirrorGroup.add(mirrorFrame, mirrorGlass);
    root.add(wallMirrorGroup);
    ambientAnimatedProps.push({
      group: wallMirrorGroup,
      disposables: [],
      update: (t) => {
        wallMirrorUniforms.uTime.value = t;
      },
    });

    // Background Strength & Cardio Zones (permanently populating the bigger gym!)
    const bgPlacements: { pid: PropAssetId; x: number; z: number; rotY: number }[] = [
      // Left-rear strength machines
      { pid: 'lat_pulldown', x: -3.25, z: -2.75, rotY: 0.25 },
      { pid: 'pec_deck', x: -2.05, z: -2.85, rotY: 0.15 },
      // Center-rear power squat rack
      { pid: 'barbell_stand', x: -0.2, z: -3.05, rotY: 0 },
      // Right-rear cardio row (treadmill + elliptical)
      { pid: 'treadmill', x: 1.95, z: -2.75, rotY: -0.22 },
      { pid: 'elliptical', x: 3.15, z: -2.75, rotY: -0.28 },
    ];
    bgPlacements.forEach((bp) => {
      const bgProp = buildPropMesh(bp.pid, toonGrad);
      disposables.push(...bgProp.disposables);
      bgProp.group.position.set(bp.x, 0, bp.z);
      bgProp.group.rotation.y = bp.rotY;
      addContactShadow(bgProp.group, 0.75, 0.75, 0.004, 0.45);
      stageSurfaceGroup.add(bgProp.group);
      ambientAnimatedProps.push(bgProp);
    });

    // Background Extra Gym Characters (varied tank colors training in the background!)
    const extraCandidateIds = [
      'gym_extra_emerald',
      'gym_extra_orange',
      'gym_extra_violet',
      'gym_extra_gold',
    ].filter((id) => id !== project.character.id);
    const bgExtraSpecs: {
      id: string;
      x: number;
      y: number;
      z: number;
      pose: ScientistDrawState['pose'];
      expression: ScientistDrawState['expression'];
      heldProp: ScientistDrawState['prop'];
      facingYaw: number;
      phaseOffset: number;
    }[] = [
      {
        id: extraCandidateIds[0] ?? 'gym_extra_emerald',
        x: 2.02,
        y: 0.14,
        z: -2.68,
        pose: 'cardio_run',
        expression: 'focused',
        heldProp: 'none',
        facingYaw: -0.35,
        phaseOffset: 0.4,
      },
      {
        id: extraCandidateIds[1] ?? 'gym_extra_orange',
        x: -2.58,
        y: 0,
        z: -2.38,
        pose: 'lift',
        expression: 'strained',
        heldProp: 'dumbbell',
        facingYaw: 0.35,
        phaseOffset: 1.7,
      },
      {
        id: extraCandidateIds[2] ?? 'gym_extra_violet',
        x: -0.82,
        y: 0,
        z: -2.55,
        pose: 'stretch',
        expression: 'happy',
        heldProp: 'none',
        facingYaw: 0.15,
        phaseOffset: 2.9,
      },
    ];
    bgExtraSpecs.forEach((spec) => {
      const app = getCharacterPreset(spec.id);
      const rig = new ScientistCardRig(app, rigVersion);
      rig.group.position.set(spec.x, spec.y, spec.z);
      rig.group.scale.setScalar(0.84);
      stageSurfaceGroup.add(rig.group);
      bgExtraRigs.push({
        rig,
        pose: spec.pose,
        expression: spec.expression,
        heldProp: spec.heldProp,
        facingYaw: spec.facingYaw,
        phaseOffset: spec.phaseOffset,
        appearance: app,
      });
    });

    // Overhead industrial gym steel lighting trusses & bright LED light bars
    const rackSteel = toon('#334155');
    for (const tz of [-2.4, -0.4]) {
      const truss = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.16, 0.26), rackSteel);
      truss.position.set(0, 4.45, tz);
      addInkOutline(truss, 1.02);
      const ledBarMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.25, 1.35, 1.5) });
      disposables.push(ledBarMat);
      const ledBar = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.05, 0.12), ledBarMat);
      ledBar.position.set(0, 4.34, tz);
      root.add(truss, ledBar);
    }

    propSurfaceY = 0.0;
  } else if (theme === 'gym_studio') {
    // Quiet Gym Studio Room + Transparent Glass Corridor Door + Dim Outer Hallway
    const studioFloorMat = toon('#ffffff', { map: tileTex });
    const studioFloor = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.24, 10.8), studioFloorMat);
    studioFloor.position.set(0, -0.12, -0.8);
    studioFloor.receiveShadow = true;
    root.add(studioFloor);

    // Subtle soft studio area floor zone
    const zoneMat = toon('#4f5766');
    const studioPad = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.02, 3.6), zoneMat);
    studioPad.position.set(0, 0.01, -0.1);
    studioPad.receiveShadow = true;
    stageSurfaceGroup.add(studioPad);

    const wallMat = toon(project.palette.wall || '#b4bcc9');
    const hallWallMat = toon('#7b8596');
    const wainscotMat = toon('#8d97a6');

    // Left & right studio walls
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 5.8, 10.8), wallMat);
    sideL.position.set(-4.75, 2.9, -0.8);
    const sideR = new THREE.Mesh(new THREE.BoxGeometry(0.26, 5.8, 10.8), wallMat);
    sideR.position.set(4.75, 2.9, -0.8);

    // Partition rear wall with wide glass wall + central 1.54m glass door (clear visibility x: -2.25..+2.25)
    const partL = new THREE.Mesh(new THREE.BoxGeometry(2.5, 5.8, 0.22), wallMat);
    partL.position.set(-3.5, 2.9, -2.25);
    partL.receiveShadow = true;
    const partR = new THREE.Mesh(new THREE.BoxGeometry(2.5, 5.8, 0.22), wallMat);
    partR.position.set(3.5, 2.9, -2.25);
    partR.receiveShadow = true;
    const partTop = new THREE.Mesh(new THREE.BoxGeometry(4.6, 3.32, 0.22), wallMat);
    partTop.position.set(0, 4.14, -2.25);
    partTop.receiveShadow = true;

    const wainscotL = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.88, 0.24), wainscotMat);
    wainscotL.position.set(-3.5, 0.44, -2.24);
    const wainscotR = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.88, 0.24), wainscotMat);
    wainscotR.position.set(3.5, 0.44, -2.24);

    // Full-height transparent glass sidelight panels flanking the glass door (x: -2.25..-0.77 and +0.77..+2.25)
    const sideGlassMat = new THREE.MeshBasicMaterial({
      color: '#bce3f7',
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const sideMullionMat = toon('#334155');
    disposables.push(sideGlassMat);

    for (const sx of [-1.51, 1.51]) {
      const glassPanel = new THREE.Mesh(new THREE.PlaneGeometry(1.46, 2.38), sideGlassMat);
      glassPanel.position.set(sx, 1.24, -2.25);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 0.16), sideMullionMat);
      sill.position.set(sx, 0.03, -2.25);
      const head = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.12, 0.16), sideMullionMat);
      head.position.set(sx, 2.42, -2.25);
      const midRail = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.04, 0.08), sideMullionMat);
      midRail.position.set(sx, 0.68, -2.25);
      root.add(glassPanel, sill, head, midRail);
    }

    // Outer corridor rear wall behind the glass door (z = -4.65) + dark floor runner + moody lockers & EXIT sign
    const hallBack = new THREE.Mesh(new THREE.BoxGeometry(12.6, 5.8, 0.28), hallWallMat);
    hallBack.position.set(0, 2.9, -4.65);
    hallBack.receiveShadow = true;
    const hallRunner = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.02, 2.1), toon('#283142'));
    hallRunner.position.set(0, 0.01, -3.45);
    hallRunner.receiveShadow = true;

    const lockerMat = toon('#3b475c');
    for (let li = 0; li < 4; li++) {
      const locker = new THREE.Mesh(new THREE.BoxGeometry(0.56, 2.05, 0.44), lockerMat);
      locker.position.set(-2.35 + li * 0.58, 1.025, -4.25);
      locker.castShadow = true;
      locker.receiveShadow = true;
      addInkOutline(locker, 1.03);
      root.add(locker);
    }

    const exitSignMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.24, 0.28) });
    disposables.push(exitSignMat);
    const exitBox = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.18, 0.08), exitSignMat);
    exitBox.position.set(1.65, 2.58, -4.46);

    corridorLight = new THREE.PointLight('#38bdf8', 2.4, 7.2);
    corridorLight.position.set(0.0, 2.55, -3.4);
    scene.add(corridorLight);

    root.add(sideL, sideR, partL, partR, partTop, wainscotL, wainscotR, hallBack, hallRunner, exitBox);

    // Built-in transparent Glass Door inside the studio partition opening (z = -2.25)
    const builtDoor = buildPropMesh('glass_door', toonGrad);
    disposables.push(...builtDoor.disposables);
    builtDoor.group.position.set(0, 0, -2.25);
    stageSurfaceGroup.add(builtDoor.group);

    // Extra studio & corridor storytelling props (gym bag + water bottle, slatted bench, CCTV security cam)
    const builtBag = buildPropMesh('gym_bag_bottle', toonGrad);
    disposables.push(...builtBag.disposables);
    builtBag.group.position.set(-1.92, 0, -1.28);
    builtBag.group.rotation.y = 0.42;
    stageSurfaceGroup.add(builtBag.group);

    const builtBench = buildPropMesh('studio_bench', toonGrad);
    disposables.push(...builtBench.disposables);
    builtBench.group.position.set(2.15, 0, -1.32);
    builtBench.group.rotation.y = -0.32;
    stageSurfaceGroup.add(builtBench.group);

    const builtCctv = buildPropMesh('cctv_camera', toonGrad);
    disposables.push(...builtCctv.disposables);
    builtCctv.group.position.set(-2.15, 2.38, -2.38);
    builtCctv.group.rotation.y = 2.65;
    stageSurfaceGroup.add(builtCctv.group);
    ambientAnimatedProps.push(builtCctv);

    const studioCctv = buildPropMesh('cctv_camera', toonGrad);
    disposables.push(...studioCctv.disposables);
    studioCctv.group.position.set(2.48, 2.52, -2.1);
    studioCctv.group.rotation.y = -0.45;
    stageSurfaceGroup.add(studioCctv.group);
    ambientAnimatedProps.push(studioCctv);

    // Motivational wall poster on right studio partition
    const posterFrame = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.18, 0.05), sideMullionMat);
    posterFrame.position.set(3.35, 1.65, -2.12);
    addInkOutline(posterFrame, 1.03);
    const posterArt = new THREE.Mesh(
      new THREE.PlaneGeometry(0.78, 1.02),
      new THREE.MeshBasicMaterial({ color: '#f472b6' }),
    );
    posterArt.position.set(3.35, 1.65, -2.09);
    const posterInner = new THREE.Mesh(
      new THREE.PlaneGeometry(0.54, 0.34),
      new THREE.MeshBasicMaterial({ color: '#fdf2f8' }),
    );
    posterInner.position.set(3.35, 1.76, -2.085);
    disposables.push(posterArt.material as THREE.Material, posterInner.material as THREE.Material);
    root.add(posterFrame, posterArt, posterInner);

    // Reflective Studio Wall Mirror mounted along left wall
    const { material: sideMirrorMat, uniforms: sideMirrorUniforms } =
      createMirrorReflectiveShaderMaterial({
        skyTop: project.palette.skyTop || '#334155',
        skyHorizon: project.palette.skyHorizon || '#94a3b8',
        floorColor: project.palette.floor || '#5c6472',
        accentColor: project.palette.accent || '#8b5cf6',
        tint: '#c8e0f0',
        reflectivity: 0.86,
      });
    disposables.push(sideMirrorMat);
    const sideMirrorGroup = new THREE.Group();
    const sFrame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.35, 3.4), toon('#334155'));
    sFrame.position.set(-4.58, 1.55, -0.35);
    const sGlass = new THREE.Mesh(new THREE.PlaneGeometry(3.22, 2.16), sideMirrorMat);
    sGlass.rotation.y = Math.PI / 2;
    sGlass.position.set(-4.53, 1.55, -0.35);
    sideMirrorGroup.add(sFrame, sGlass);
    root.add(sideMirrorGroup);
    ambientAnimatedProps.push({
      group: sideMirrorGroup,
      disposables: [],
      update: (t) => {
        sideMirrorUniforms.uTime.value = t;
      },
    });

    // Overhead quiet studio ceiling LED bar
    const truss = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.14, 0.22), toon('#334155'));
    truss.position.set(0, 4.35, -0.6);
    const ledBarMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 1.3, 1.45) });
    disposables.push(ledBarMat);
    const ledBar = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.05, 0.12), ledBarMat);
    ledBar.position.set(0, 4.25, -0.6);
    root.add(truss, ledBar);

    propSurfaceY = 0.0;
  } else {
    // minimal_stage: Cyclorama infinity floor + glowing rim pedestal
    const stageFloor = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.2, 0.18, 40), toon(project.palette.floor || '#242a3d'));
    stageFloor.position.set(0, -0.09, -0.2);
    stageFloor.receiveShadow = true;
    root.add(stageFloor);

    const ringGlow = new THREE.Mesh(
      new THREE.TorusGeometry(1.75, 0.03, 10, 48),
      new THREE.MeshBasicMaterial({ color: project.palette.accent || '#a78bfa' }),
    );
    ringGlow.rotation.x = Math.PI / 2;
    ringGlow.position.set(0, 0.02, -0.25);
    stageSurfaceGroup.add(ringGlow);
    propSurfaceY = 0.0;
  }

  // Diegetic Wall / Stage Signboard
  const signMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.45, 0.72),
    new THREE.MeshBasicMaterial({ map: signTex }),
  );
  const baseSignPos =
    theme === 'city_street'
      ? new THREE.Vector3(-1.35, 2.55, -3.05)
      : theme === 'ocean_deck' || theme === 'minimal_stage'
        ? new THREE.Vector3(0.0, 2.55, -2.45)
        : theme === 'gym'
          ? new THREE.Vector3(-2.6, 3.65, -3.9)
          : theme === 'gym_studio'
            ? new THREE.Vector3(-2.35, 2.75, -2.1)
            : new THREE.Vector3(-1.85, 2.55, -2.32);
  signMesh.position.copy(baseSignPos);
  root.add(signMesh);

  // Build Modular Props on Stage (no hard cap so Director Mode can add/remove freely)
  const fallbackProps: PropAssetId[] =
    theme === 'gym'
      ? ['treadmill', 'weight_bench', 'dumbbell_rack']
      : theme === 'gym_studio'
        ? ['yoga_mat_flat', 'phone_tripod', 'large_wall_mirror']
        : ['laptop', 'coffee_mug'];
  const propIds: PropAssetId[] = Array.isArray(project.propIds) ? project.propIds : fallbackProps;

  const builtProps: { id: string; label: string; built: BuiltProp; basePos: THREE.Vector3 }[] = [];
  const propOffsetsX =
    theme === 'gym'
      ? propIds.length === 1
        ? [0.72]
        : propIds.length === 2
          ? [-1.12, 0.85]
          : [-1.32, 0.38, 1.42]
      : theme === 'gym_studio'
        ? propIds.length === 1
          ? [0.0]
          : propIds.length === 2
            ? [0.0, 0.82]
            : [0.0, 0.82, 2.55]
        : propIds.length === 1
          ? [0.42]
          : propIds.length === 2
            ? [-0.62, 0.58]
            : [-0.72, 0.12, 0.82];
  const propOffsetsZ =
    theme === 'gym'
      ? propIds.length === 1
        ? [-0.15]
        : propIds.length === 2
          ? [-0.85, -0.18]
          : [-1.0, -0.18, -0.88]
      : theme === 'gym_studio'
        ? propIds.length === 1
          ? [-0.28]
          : propIds.length === 2
            ? [-0.28, 0.72]
            : [-0.28, 0.72, -1.95]
        : propIds.length === 1
          ? [0.1]
          : propIds.length === 2
            ? [0.12, 0.14]
            : [0.12, 0.08, 0.04];

  const getSlotPos = (idx: number): THREE.Vector3 => {
    if (idx < 3 && propOffsetsX[idx] !== undefined && propOffsetsZ[idx] !== undefined) {
      return new THREE.Vector3(propOffsetsX[idx], propSurfaceY, propOffsetsZ[idx]);
    }
    const extraIdx = idx - 3;
    const side = extraIdx % 2 === 0 ? -1 : 1;
    const ring = Math.floor(extraIdx / 2);
    if (theme === 'science_lab' || theme === 'cozy_desk') {
      return new THREE.Vector3(side * (1.08 + ring * 0.32), propSurfaceY, 0.22 - ring * 0.22);
    }
    return new THREE.Vector3(
      side * (1.35 + (ring % 2) * 0.65),
      propSurfaceY,
      -0.45 + ring * 0.55,
    );
  };

  propIds.forEach((pid, idx) => {
    const built = buildPropMesh(pid, toonGrad);
    disposables.push(...built.disposables);
    const basePos = getSlotPos(idx);
    built.group.position.copy(basePos);
    if (theme === 'gym_studio' && pid === 'phone_tripod') {
      built.group.rotation.y = -2.45;
    } else if (theme === 'gym_studio' && pid === 'large_wall_mirror') {
      built.group.rotation.y = -0.35;
    }
    addContactShadow(built.group, 0.55, 0.55, 0.004, 0.55);
    root.add(built.group);
    builtProps.push({
      id: `prop_${idx + 1}`,
      label: `${pid.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}`,
      built,
      basePos,
    });
  });

  // 2.5D / 3D Hybrid Customizable Stickman Character
  const characterRig = new ScientistCardRig(project.character, rigVersion);
  const baseCharacterPos = new THREE.Vector3(
    theme === 'gym'
      ? -0.48
      : theme === 'gym_studio'
        ? 0.0
        : theme === 'city_street' || theme === 'ocean_deck' || theme === 'minimal_stage'
          ? -0.58
          : -0.46,
    0,
    theme === 'gym'
      ? 0.2
      : theme === 'gym_studio'
        ? -0.25
        : theme === 'city_street' || theme === 'ocean_deck' || theme === 'minimal_stage'
          ? -0.45
          : -1.04,
  );
  characterRig.group.position.copy(baseCharacterPos);
  root.add(characterRig.group);

  // Optional Secondary Story Actor Rig (for dual-character scenes such as stalker behind glass door)
  const secondaryRig = new ScientistCardRig(getCharacterPreset('gym_stalker'), rigVersion);
  secondaryRig.group.visible = false;
  root.add(secondaryRig.group);
  let lastSecondaryPresetId = 'gym_stalker';

  // Dummy petriUniforms placeholder to satisfy shared WorldHandles
  const petriUniforms = {
    uTime: { value: 0 },
    uMoldGrowth: { value: 0 },
    uZoneRadius: { value: 0 },
    uBacteriaGrowth: { value: 1 },
    uWavePulse: { value: 0 },
    uThermalMix: { value: 0.5 },
  };

  const editableObjects: Record<EditableObjectId, THREE.Object3D> = {
    scientist: characterRig.group,
    signLondon: signMesh,
    benchGroup: stageSurfaceGroup,
  };
  const editableLabels: Record<string, string> = {
    scientist: `${project.character.name} (2.5D Rig)`,
    signLondon: 'Stage Signboard',
    benchGroup:
      theme === 'city_street'
        ? 'Sidewalk'
        : theme === 'ocean_deck'
          ? 'Ship Deck'
          : theme === 'gym'
            ? 'Gym Turf & Power Rack'
            : 'Stage Bench / Base',
  };
  const baseTransforms: Record<
    EditableObjectId,
    { pos: THREE.Vector3; rotY: number; scale: number }
  > = {
    scientist: { pos: baseCharacterPos.clone(), rotY: 0, scale: 1 },
    signLondon: { pos: baseSignPos.clone(), rotY: 0, scale: 1 },
    benchGroup: { pos: new THREE.Vector3(0, 0, 0), rotY: 0, scale: 1 },
  };

  builtProps.forEach((p) => {
    editableObjects[p.id] = p.built.group;
    editableLabels[p.id] = p.label;
    baseTransforms[p.id] = { pos: p.basePos.clone(), rotY: 0, scale: 1 };
  });

  const editableIds = Object.keys(editableObjects);
  const _boxPool: THREE.Box3[] = [];
  const _targetColor = new THREE.Color();

  const sceneMap = new Map<number, StudioSceneBeat>();
  project.scenes.forEach((sc) => sceneMap.set(sc.id, sc));

  const getActiveBoxesForScene = (sceneId: number): THREE.Box3[] => {
    const boxes: THREE.Box3[] = [];
    let poolIdx = 0;
    const pushObj = (obj: THREE.Object3D) => {
      if (!obj.visible) return;
      let b = _boxPool[poolIdx];
      if (!b) {
        b = new THREE.Box3();
        _boxPool[poolIdx] = b;
      }
      b.setFromObject(obj);
      if (!b.isEmpty()) {
        boxes.push(b);
        poolIdx += 1;
      }
    };
    const scBeat = sceneMap.get(sceneId);
    if (scBeat?.cameraTarget === 'secondary' && secondaryRig.group.visible) {
      pushObj(secondaryRig.group);
      return boxes;
    }
    pushObj(characterRig.group);
    builtProps.forEach((p) => pushObj(p.built.group));
    return boxes;
  };

  const _focusHead = new THREE.Vector3();
  const _focusChest = new THREE.Vector3();
  const _focusProp = new THREE.Vector3();
  const _focusCtx: CameraFocusContext = {
    headPos: _focusHead,
    chestPos: _focusChest,
    propPos: _focusProp,
  };

  const getFocusContext = (sceneId: number): CameraFocusContext => {
    const scBeat = sceneMap.get(sceneId);
    const useSecondary = scBeat?.cameraTarget === 'secondary' && secondaryRig.group.visible;
    const activeRig = useSecondary ? secondaryRig : characterRig;
    const activeHeldProp = useSecondary ? scBeat?.secondaryActor?.heldProp : scBeat?.heldProp;
    activeRig.getHeadWorldPosition(_focusHead);
    activeRig.getChestWorldPosition(_focusChest);
    if ((activeHeldProp && activeHeldProp !== 'none') || builtProps.length === 0) {
      activeRig.getPropWorldPosition(_focusProp);
    } else {
      builtProps[0].built.group.updateWorldMatrix(true, false);
      builtProps[0].built.group.getWorldPosition(_focusProp);
    }
    return _focusCtx;
  };

  const updateAtTime = (
    t: number,
    sceneId: number,
    u: number,
    preset: LightPresetKey,
    cameraPos: THREE.Vector3,
    isSpeaking: boolean,
    overrides?: DirectorOverrides,
  ) => {
    const scBeat = sceneMap.get(sceneId);
    const effectivePreset = scBeat?.lightMood ? mapLightMoodToPresetKey(scBeat.lightMood) : preset;
    const lp = MODULAR_LIGHT_MOODS[effectivePreset] ?? MODULAR_LIGHT_MOODS.london_day;
    const lightOv = overrides ? getLightingOverride(overrides, sceneId) : undefined;
    const keyMul = lightOv?.keyIntensityMul ?? 1;
    const ambMul = lightOv?.ambientIntensityMul ?? 1;
    const shaftMul = lightOv?.shaftOpacityMul ?? 1;

    backdropUniforms.uTopColor.value.set(lp.top);
    backdropUniforms.uHorizonColor.value.set(lp.horizon);
    if (scene.fog instanceof THREE.Fog) {
      _targetColor.set(lp.fog);
      scene.fog.color.copy(_targetColor);
    }

    const azRad = THREE.MathUtils.degToRad(lightOv?.keyAzimuthDeg ?? 35);
    const elRad = THREE.MathUtils.degToRad(lightOv?.keyElevationDeg ?? 52);
    const lightDist = 9.0;
    keyLight.position.set(
      Math.sin(azRad) * Math.cos(elRad) * lightDist,
      Math.sin(elRad) * lightDist,
      Math.cos(azRad) * Math.cos(elRad) * lightDist,
    );
    keyLight.color.set(lp.keyColor);
    keyLight.intensity = lp.keyIntensity * keyMul;
    hemiLight.color.set(lp.hemiSky);
    hemiLight.groundColor.set(lp.hemiGround);
    hemiLight.intensity = lp.hemiIntensity * ambMul;
    rimLight.color.set(lp.rimColor);
    rimLight.intensity = lp.rimIntensity;

    if (corridorLight) {
      const isSuspense =
        effectivePreset === 'sep3_cool' ||
        effectivePreset === 'thermal_split' ||
        effectivePreset === 'hero_penicillin';
      corridorLight.color.set(effectivePreset === 'hero_penicillin' ? '#fb7185' : '#38bdf8');
      corridorLight.intensity = isSuspense ? 3.2 + Math.sin(t * 7.5) * 0.45 : 1.6;
    }

    const finalShaftOpacity = Math.max(0, Math.min(1, lp.shaftOpacity * shaftMul));
    shaftGroup.visible = finalShaftOpacity > 0.02;
    shaftMat.opacity = finalShaftOpacity;
    shaftMat.color.set(lp.shaftColor);

    if (oceanMesh) {
      oceanMesh.position.y = -0.45 + Math.sin(t * 1.6) * 0.06;
    }

    ambientAnimatedProps.forEach((ap) => {
      ap.update?.(t);
    });

    builtProps.forEach((p) => {
      p.built.update?.(t);
    });

    // Subtle organic motion on character per beat
    const pose = scBeat?.pose ?? 'inspect';
    const expr = scBeat?.expression ?? 'happy';
    const heldProp = scBeat?.heldProp ?? 'none';
    const primaryEase = THREE.MathUtils.smoothstep(u, 0, 1);
    const baseYaw =
      scBeat?.primaryEndYaw !== undefined
        ? THREE.MathUtils.lerp(scBeat.facingYaw ?? 0.22, scBeat.primaryEndYaw, primaryEase)
        : (scBeat?.facingYaw ?? 0.22);
    const walkPhase =
      pose === 'rush' || pose === 'cardio_run' || pose === 'flee_run'
        ? t * 8.6
        : pose === 'walk'
          ? t * 5.2
          : pose === 'lift' || pose === 'punch'
            ? t * 4.8
            : pose === 'bench_press' || pose === 'deadlift'
              ? t * 3.8
              : pose === 'stretch' || pose === 'yoga_bend' || pose === 'look_around'
                ? t * 2.4
                : pose === 'stack'
                  ? t * 2.8
                  : Math.sin(u * Math.PI) * 0.4;
    const squashY =
      expr === 'eureka' || expr === 'shocked' || expr === 'hyped'
        ? 1.04 - Math.exp(-u * 8) * 0.06
        : expr === 'strained'
          ? 0.96 + Math.abs(Math.sin(t * 5.0)) * 0.04
          : 1.0 + Math.abs(Math.sin(t * 2.4)) * 0.015;

    for (const id of editableIds) {
      const obj = editableObjects[id];
      const base = baseTransforms[id];
      const ov = overrides ? getObjectOverride(overrides, sceneId, id) : undefined;
      let beatShift = id === 'scientist' ? scBeat?.primaryPos : undefined;
      if (id === 'scientist' && scBeat?.primaryStartPos && scBeat?.primaryEndPos) {
        beatShift = [
          THREE.MathUtils.lerp(scBeat.primaryStartPos[0], scBeat.primaryEndPos[0], primaryEase),
          THREE.MathUtils.lerp(scBeat.primaryStartPos[1], scBeat.primaryEndPos[1], primaryEase),
          THREE.MathUtils.lerp(scBeat.primaryStartPos[2], scBeat.primaryEndPos[2], primaryEase),
        ];
      }
      obj.position.set(
        (beatShift ? beatShift[0] : base.pos.x) + (ov?.posDelta[0] ?? 0),
        (beatShift ? beatShift[1] : base.pos.y) + (ov?.posDelta[1] ?? 0),
        (beatShift ? beatShift[2] : base.pos.z) + (ov?.posDelta[2] ?? 0),
      );
      obj.rotation.y = base.rotY + (ov?.rotYDelta ?? 0);
      obj.scale.setScalar(base.scale * (ov?.scaleMul ?? 1));
    }
    characterRig.group.visible = scBeat?.primaryVisible ?? true;

    const blink = Math.sin(t * 2.15) > 0.965;
    const talkPulse = isSpeaking ? Math.sin(t * 16) * 0.5 + 0.5 : 0;
    const sciState: ScientistDrawState = {
      expression: expr,
      pose,
      blink,
      hat: Boolean(scBeat?.showHat ?? project.character.headgear !== 'none'),
      prop: heldProp,
      walkPhase,
      headTilt: Math.sin(t * 2.2) * 0.05,
      talkPulse,
      facingYaw: baseYaw + (scBeat?.primaryEndYaw !== undefined ? 0 : Math.sin(u * Math.PI) * 0.14),
      squashY,
      torsoLean: pose === 'rush' ? -0.1 : pose === 'inspect' ? -0.05 : 0,
      appearance: project.character,
      eyeLookX: pose === 'look_around' ? Math.sin(t * 4.8) : 0,
    };

    // Secondary Story Actor Choreography (e.g. suspicious person behind glass door)
    const sec = scBeat?.secondaryActor;
    if (sec) {
      secondaryRig.group.visible = true;
      if (sec.characterPresetId !== lastSecondaryPresetId) {
        secondaryRig.setAppearance(getCharacterPreset(sec.characterPresetId));
        lastSecondaryPresetId = sec.characterPresetId;
      }
      const secApp = getCharacterPreset(sec.characterPresetId);
      const moveStart = sec.moveStartAt ?? 0;
      const moveEnd = sec.moveEndAt ?? 1;
      const moveSpan = Math.max(0.001, moveEnd - moveStart);
      const moveT = THREE.MathUtils.clamp((u - moveStart) / moveSpan, 0, 1);
      const easeU = THREE.MathUtils.smoothstep(moveT, 0, 1);
      secondaryRig.group.position.set(
        THREE.MathUtils.lerp(sec.startPos[0], sec.endPos[0], easeU),
        THREE.MathUtils.lerp(sec.startPos[1], sec.endPos[1], easeU),
        THREE.MathUtils.lerp(sec.startPos[2], sec.endPos[2], easeU),
      );
      secondaryRig.group.scale.setScalar(sec.scale ?? 0.94);

      const switchAt = sec.poseSwitchAt ?? 1.1;
      const activeSecPose = u >= switchAt && sec.endPose ? sec.endPose : sec.pose;
      const secYaw = THREE.MathUtils.lerp(
        sec.facingYaw,
        sec.endFacingYaw ?? sec.facingYaw,
        easeU,
      );
      const secWalk =
        activeSecPose === 'flee_run' || activeSecPose === 'rush'
          ? t * 9.0
          : activeSecPose === 'walk'
            ? t * 5.2
            : activeSecPose === 'look_around'
              ? t * 3.2
              : activeSecPose === 'sneak_photo'
                ? t * 2.0
                : Math.sin(u * Math.PI) * 0.4;

      secondaryRig.update(
        {
          expression: sec.expression,
          pose: activeSecPose,
          blink: Math.sin(t * 2.4 + 1.1) > 0.965,
          hat: secApp.headgear !== 'none',
          prop: sec.heldProp ?? 'none',
          walkPhase: secWalk,
          headTilt:
            activeSecPose === 'look_around'
              ? Math.sin(t * 4.5) * 0.14
              : Math.sin(t * 2.0) * 0.04,
          talkPulse: 0,
          facingYaw: secYaw,
          squashY: activeSecPose === 'flee_run' ? 1.03 : 1.0,
          torsoLean: 0,
          appearance: secApp,
          eyeLookX: activeSecPose === 'look_around' ? Math.sin(t * 4.8) : 0,
        },
        cameraPos,
      );
    } else {
      secondaryRig.group.visible = false;
    }

    bgExtraRigs.forEach((ex) => {
      const et = t + ex.phaseOffset;
      const eWalk =
        ex.pose === 'cardio_run'
          ? et * 7.2
          : ex.pose === 'lift'
            ? et * 4.2
            : et * 2.2;
      ex.rig.update(
        {
          expression: ex.expression,
          pose: ex.pose,
          blink: Math.sin(et * 2.1) > 0.965,
          hat: false,
          prop: ex.heldProp,
          walkPhase: eWalk,
          headTilt: Math.sin(et * 1.9) * 0.04,
          talkPulse: 0,
          facingYaw: ex.facingYaw,
          squashY: 1.0 + Math.abs(Math.sin(et * 2.6)) * 0.015,
          torsoLean: 0,
          appearance: ex.appearance,
        },
        cameraPos,
      );
    });

    characterRig.update(sciState, cameraPos);
  };

  const syncBillboardsToCamera = (cameraPos: THREE.Vector3) => {
    characterRig.syncBillboardYaw(cameraPos);
    if (secondaryRig.group.visible) {
      secondaryRig.syncBillboardYaw(cameraPos);
    }
    bgExtraRigs.forEach((ex) => ex.rig.syncBillboardYaw(cameraPos));
  };

  const dispose = () => {
    characterRig.dispose();
    secondaryRig.dispose();
    bgExtraRigs.forEach((ex) => ex.rig.dispose());
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && !obj.geometry.userData?.isSharedResource) {
        obj.geometry.dispose();
      }
    });
    disposables.forEach((d) => {
      if (!(d as { userData?: { isSharedResource?: boolean } }).userData?.isSharedResource) {
        d.dispose();
      }
    });
  };

  return {
    root,
    scientist: characterRig,
    editableObjects,
    editableLabels,
    baseTransforms,
    getActiveBoxesForScene,
    getFocusContext,
    petriUniforms,
    backdropUniforms,
    keyLight,
    hemiLight,
    rimLight,
    updateAtTime,
    syncBillboardsToCamera,
    dispose,
  };
}
