import * as THREE from 'three';
import type { LightPresetKey, SceneBeat } from '../story/penicillinData';
import type { CharacterAppearance, ShortProject } from '../story/studioTypes';
import {
  type CharacterAnimOverride,
  DEFAULT_CHARACTER_OVERRIDE,
  DEFAULT_STICKMAN_STYLE,
  DirectorOverrides,
  EditableObjectId,
  getCharacterOverride,
  getStickmanStylePresetConfig,
  StickmanStyleConfig,
} from '../story/directorStore';
import {
  applyDirectorLighting,
  applyDirectorObjectTransforms,
  resolveDirectorActorModel,
  resolveDirectorExpression,
  resolveDirectorPose,
  resolveKeyframedCharacterOverride,
} from './v2DirectorOverrideApplier';
import {
  type BangsPresetId,
  BODY_TYPE_PRESETS,
  type BodyTypePreset,
  type FaceTypeId,
  type VerletHairStyleId,
} from '../story/characterPresetCatalog';
import type { WorldHandles } from './worldBuilder';
import type { ClippingCollider } from './clippingDebugger';
import { ScientistCardRig, ScientistExpression, ScientistPose } from './toonCast';
import type { PetriShaderUniforms } from './shaders';
import { createToonGradient, updateOutlineBoilState } from './shaders';
import {
  buildDentalSyringeGroup,
  buildDentistClinicEnvironment,
  buildDynamicDentalBibRig,
  buildPulledDownMaskGroup,
  buildTeardropsGroup,
  buildTissueSheetGroup,
  type DentistDisposable,
} from './dentistClinicPropsBuilder';
import {
  DENTIST_DOCTOR_APPEARANCE,
  PATIENT_HERO_APPEARANCE,
} from '../story/dentistClinicData';

// ============================================================================
// ZERO-GC SCRATCH & MATH HELPERS
// ============================================================================
const _camPos = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _focusHead = new THREE.Vector3();
const _focusChest = new THREE.Vector3();
const _focusProp = new THREE.Vector3();

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoother(t: number): number {
  const c = clamp01(t);
  return c * c * c * (c * (c * 6 - 15) + 10);
}

function easeOut(t: number): number {
  const c = clamp01(t);
  return 1 - (1 - c) * (1 - c) * (1 - c);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

function computeBlink(t: number, offset = 0): boolean {
  const cyc = (t + offset) % 3.6;
  return cyc > 3.44 && cyc < 3.56;
}

// ============================================================================
// WORLD STAGE COORDINATES (MATCHING dentistClinicPropsBuilder.ts)
// ============================================================================
// Dental Chair at (-0.42, 0, -0.08), rotY = 0.22 -> world seat center is (-0.411, 0, -0.041)
const PATIENT_CHAIR_POS: [number, number, number] = [-0.411, 0, -0.041];
const PATIENT_CHAIR_YAW = 0.22;

// Doctor Rolling Stool at (1.02, 0, 0.12), compact seat top y = 0.375 (pelvis & shoes 100% clear!)
const DOCTOR_STOOL_POS: [number, number, number] = [1.02, 0, 0.12];

// Patient standing cleanly beside chair front-right after stepping off in 3A+ (clear of chair & tray!)
const PATIENT_STEP_OFF_POS: [number, number, number] = [0.22, 0, 0.56];

// Patient standing at medical cabinet plucking tissue from plain white box (box at 0.86, 0.905, -1.94)
const PATIENT_CABINET_POS: [number, number, number] = [0.86, 0, -1.36];

// Patient standing beside seated Dentist patting shoulder / breathing demo (clear of tray & stool!)
const PATIENT_COMFORT_POS: [number, number, number] = [0.64, 0, -0.38];

// Clinic Exit Door on right wall at (3.26, 0, -0.55)
const PATIENT_EXIT_TARGET_POS: [number, number, number] = [2.95, 0, -0.52];

// ============================================================================
// 19-CUT RICK-STYLE SHORTS CAMERA CHOREOGRAPHY (VARIED FRAMING & PUNCH-INS)
// ============================================================================
export function evaluateDentistClinicCamera(
  scene: SceneBeat,
  u: number,
  t: number,
): {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  rollDeg: number;
  hardSnap: boolean;
} {
  const c = clamp01(u);
  const eo = easeOut(c);
  const hardSnap = c < 0.03;

  // Gentle microscopic breath so static shots feel cinematic without distracting motion
  const microX = Math.sin(t * 0.7) * 0.007;
  const microY = Math.cos(t * 0.55) * 0.005;

  let fov = 42;
  const roll = 0;

  switch (scene.id) {
    case 1: {
      // 1A: Medium Three-Quarter Establishing Shot on reclined relaxed Patient in dental chair
      _camPos.set(0.02 + microX, 1.38 + microY, 1.96);
      _camTarget.set(-0.41, 1.06, -0.04);
      fov = 43;
      break;
    }
    case 2: {
      // 1A+: Low-Angle Medium Three-Quarter Insert framing relaxed swinging sneakered feet on chair
      _camPos.set(0.58 + microX * 0.6, 0.72 + microY * 0.5, 1.28);
      _camTarget.set(-0.34, 0.58, 0.22);
      fov = 40;
      break;
    }
    case 3: {
      // 1B: Hard Cut -> Medium Three-Quarter Shot on Dentist crying & trembling uncontrollably (feet grounded!)
      _camPos.set(0.30 + microX, 1.18 + microY, 2.04);
      _camTarget.set(1.02, 0.92, 0.12);
      fov = 43;
      break;
    }
    case 4: {
      // 1B+: Instant 1.4x Punch-In Snap -> Balanced MCU on Dentist's crying face & chin mask
      _camPos.set(0.54 + microX * 0.4, 1.16 + microY * 0.4, 1.56);
      _camTarget.set(1.02, 1.04, 0.12);
      fov = 41;
      break;
    }
    case 5: {
      // 2A: Wide Two-Shot (Static) framed cleanly for 9:16 vertical showing Patient + Dentist
      _camPos.set(0.28 + microX, 1.48 + microY, 3.92);
      _camTarget.set(0.24, 0.98, 0.02);
      fov = 52;
      break;
    }
    case 6: {
      // 2A+: Overhead-Angled Insert over stainless instrument tray as Doctor's hand reaches syringe
      _camPos.set(0.06 + microX * 0.4, 1.24 + microY * 0.4, 0.92);
      _camTarget.set(0.22, 0.80, 0.04);
      fov = 39;
      break;
    }
    case 7: {
      // 2B: Balanced Medium Close-Up on trembling syringe + Dentist
      _camPos.set(0.24 + microX * 0.5, 1.26 + microY * 0.5, 1.72);
      _camTarget.set(0.68, 1.00, 0.08);
      fov = 44;
      break;
    }
    case 8: {
      // 2C: Side-Front Close Action Cut as syringe drops & bounces on tray
      _camPos.set(0.02 + microX * 0.4, 1.16 + microY * 0.4, 1.12);
      _camTarget.set(0.36, 0.84, 0.04);
      fov = 40;
      break;
    }
    case 9: {
      // 2C+: Low-Angle MCU + Smooth Push-In on Dentist slumping limply & clutching temple
      _camPos.set(
        lerp(0.36, 0.50, eo),
        lerp(1.16, 1.12, eo),
        lerp(1.80, 1.56, eo),
      );
      _camTarget.set(1.02, lerp(0.98, 0.94, eo), 0.12);
      fov = lerp(42, 40, eo);
      break;
    }
    case 10: {
      // 3A: Reverse MCU on surprised Patient sitting bolt-upright & shocked toward Doctor
      _camPos.set(0.36 + microX * 0.6, 1.26 + microY * 0.5, 1.52);
      _camTarget.set(-0.41, 1.14, -0.02);
      fov = 42;
      break;
    }
    case 11: {
      // 3A+: Medium Two-Shot framing Patient stepping cleanly off chair onto floor & walking around tray
      _camPos.set(0.24 + microX, 1.44 + microY, 3.80);
      _camTarget.set(0.22, 0.96, 0.04);
      fov = 50;
      break;
    }
    case 12: {
      // 3B: Cabinet Three-Quarter Insert framing Patient plucking crisp white tissue sheet
      _camPos.set(0.26 + microX * 0.5, 1.38 + microY * 0.4, -0.02);
      _camTarget.set(0.86, 1.18, -1.46);
      fov = 43;
      break;
    }
    case 13: {
      // 3B+: Smooth Tracking Pan following Patient walking across clinic & patting Dentist's shoulder
      const panU = smoother(clamp01(c * 1.15));
      _camPos.set(
        lerp(0.28, 0.24, panU),
        lerp(1.42, 1.36, panU),
        lerp(0.65, 2.55, panU),
      );
      _camTarget.set(
        lerp(0.76, 0.72, panU),
        lerp(1.16, 1.10, panU),
        lerp(-1.12, -0.22, panU),
      );
      fov = 45;
      break;
    }
    case 14: {
      // 3C: Doctor-Side Three-Quarter MCU showing Dentist dabbing tears with white tissue
      _camPos.set(0.40 + microX * 0.5, 1.24 + microY * 0.5, 1.62);
      _camTarget.set(1.02, 1.06, 0.12);
      fov = 41;
      break;
    }
    case 15: {
      // 3C+: Medium Two-Shot Side-Front Angle framing Patient breathing demo + Dentist calming down
      _camPos.set(0.40 + microX, 1.38 + microY, 2.76);
      _camTarget.set(0.76, 1.08, -0.08);
      fov = 45;
      break;
    }
    case 16: {
      // 4A: Cut -> Hopeful MCU on Dentist straightening up & pointing toward tray
      _camPos.set(0.38 + microX, 1.22 + microY, 1.68);
      _camTarget.set(1.02, 1.04, 0.12);
      fov = 41;
      break;
    }
    case 17: {
      // 4B: Shot-Reverse-Shot MCU on Patient smirking & shaking head (sightline completely clear of Doctor!)
      _camPos.set(1.88 + microX, 1.44 + microY, 0.22);
      _camTarget.set(0.64, 1.16, -0.38);
      fov = 43;
      break;
    }
    case 18: {
      // 4C: Wide Tracking Two-Shot framing Patient's casual wave & relaxed stroll out through clinic exit door
      const walkTrack = smoother(clamp01((c - 0.28) / 0.70));
      _camPos.set(lerp(0.76, 1.95, walkTrack) + microX, 1.44 + microY, 3.45);
      _camTarget.set(lerp(0.86, 2.48, walkTrack), 1.08, -0.42);
      fov = 49;
      break;
    }
    case 19:
    default: {
      // 4C+: Snappy Punch-In & Slow Creep onto Dentist frozen STONE-STILL in utter slack-jawed shock!
      const creepU = smoother(c);
      _camPos.set(
        lerp(0.62, 0.68, creepU),
        1.20 + microY * 0.4,
        lerp(1.78, 1.56, creepU),
      );
      _camTarget.set(1.02, 1.06, 0.12);
      fov = lerp(42, 39, creepU);
      break;
    }
  }

  return {
    pos: _camPos,
    target: _camTarget,
    fov,
    rollDeg: roll,
    hardSnap,
  };
}


// ============================================================================
// ACTOR PROFILE STRUCT
// ============================================================================
interface DentistActorSpec {
  id: string;
  appearance: CharacterAppearance;
  bodyType: BodyTypePreset;
  faceType: FaceTypeId;
  hairStyle: VerletHairStyleId;
  hairBangs: BangsPresetId;
  hairSeed: number;
  hairRootColor: string;
  hairTipColor: string;
}

// ============================================================================
// MAIN DENTIST CLINIC WORLD BUILDER
// ============================================================================
export function buildDentistClinicWorld(
  scene: THREE.Scene,
  lowSpec: boolean,
  project?: ShortProject,
): WorldHandles {
  const disposables: DentistDisposable[] = [];
  const root = new THREE.Group();
  root.name = 'dentist_clinic_scared_root';
  scene.add(root);

  const toonGrad = createToonGradient([130, 200, 255]);
  disposables.push(toonGrad);

  // --------------------------------------------------------------------------
  // CONTRAST-BALANCED ARCHITECTURAL CLINIC LIGHTING (WHITE COAT POPS CLEANLY)
  // --------------------------------------------------------------------------
  const keyLight = new THREE.DirectionalLight('#fffaf2', 1.62);
  keyLight.position.set(2.4, 5.4, 3.8);
  if (!lowSpec) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -4.5;
    keyLight.shadow.camera.right = 4.5;
    keyLight.shadow.camera.top = 4.5;
    keyLight.shadow.camera.bottom = -4.5;
    keyLight.shadow.camera.near = 0.8;
    keyLight.shadow.camera.far = 18;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  root.add(keyLight);

  const hemiLight = new THREE.HemisphereLight('#dcecf7', '#8ba4b8', 0.82);
  root.add(hemiLight);

  const ambientLight = new THREE.AmbientLight('#ffffff', 0.28);
  root.add(ambientLight);

  const rimLight = new THREE.PointLight('#cfe8fa', 0.92, 14);
  rimLight.position.set(-2.2, 2.8, -1.6);
  root.add(rimLight);

  scene.background = new THREE.Color('#b8cedc');
  scene.fog = new THREE.Fog('#b8cedc', 12, 32);

  const backdropUniforms = {
    uTopColor: { value: new THREE.Color('#bae6fd') },
    uHorizonColor: { value: new THREE.Color('#f0f9ff') },
  };
  const petriUniforms: PetriShaderUniforms = {
    uTime: { value: 0 },
    uMoldGrowth: { value: 0 },
    uZoneRadius: { value: 0 },
    uBacteriaGrowth: { value: 0 },
    uWavePulse: { value: 0 },
    uThermalMix: { value: 0 },
  };

  // --------------------------------------------------------------------------
  // ENVIRONMENT & PROPS (ZERO ON-SCREEN TEXT)
  // --------------------------------------------------------------------------
  const env = buildDentistClinicEnvironment(lowSpec);
  root.add(env.root);

  // --------------------------------------------------------------------------
  // CAST PROFILES (SEAMLESS SKINNED BODY + WELDED SOLID SCULPTED HAIR)
  // --------------------------------------------------------------------------
  const standardBody =
    BODY_TYPE_PRESETS.find((b) => b.id === 'slim_hero') ?? BODY_TYPE_PRESETS[0];
  const leanDoctorBody =
    BODY_TYPE_PRESETS.find((b) => b.id === 'slim_hero') ?? BODY_TYPE_PRESETS[0];

  const patientSpec: DentistActorSpec = {
    id: 'scientist',
    appearance: PATIENT_HERO_APPEARANCE,
    bodyType: standardBody,
    faceType: 'deadpan_comedy',
    hairStyle: 'pixie',
    hairBangs: 'swept',
    hairSeed: 412,
    hairRootColor: '#2d211b',
    hairTipColor: '#4c382e',
  };

  const dentistSpec: DentistActorSpec = {
    id: 'sign',
    appearance: DENTIST_DOCTOR_APPEARANCE,
    bodyType: leanDoctorBody,
    faceType: 'classic_toon',
    hairStyle: 'pixie',
    hairBangs: 'deeppart',
    hairSeed: 739,
    hairRootColor: '#1d2432',
    hairTipColor: '#374257',
  };

  const patientRig = new ScientistCardRig(patientSpec.appearance, 'v2');
  patientRig.group.name = 'patient_hero';
  root.add(patientRig.group);

  const dentistRig = new ScientistCardRig(dentistSpec.appearance, 'v2');
  dentistRig.group.name = 'dentist_doctor';
  root.add(dentistRig.group);

  // --------------------------------------------------------------------------
  // CHARACTER PROPS & ACCESSORIES ATTACHED CLEANLY TO SOCKETS
  // --------------------------------------------------------------------------
  // 1. Patient: Real-time Dynamic Verlet Cloth Dental Bib pinned at chest collar + plucked Tissue Sheet
  const patientBibRig = buildDynamicDentalBibRig(disposables);
  patientRig.v2Rig.getTorsoSocket().add(patientBibRig.collarGroup);
  root.add(patientBibRig.clothGroup);

  const patientHandTissue = buildTissueSheetGroup(disposables);
  patientHandTissue.position.set(0, -0.04, 0.08);
  patientHandTissue.rotation.set(0.35, 0.12, -0.18);
  patientHandTissue.visible = false;
  patientRig.v2Rig.getRightHandSocket().add(patientHandTissue);

  // 2. Dentist: Pulled-down surgical mask hugging sculpted jaw cleanly + glistening teardrops
  //    + original plain black stickman hands + gleaming syringe + tissue sheet
  const doctorMask = buildPulledDownMaskGroup(disposables);
  doctorMask.position.set(0, 0, 0);
  dentistRig.v2Rig.getHeadSocket().add(doctorMask);

  const doctorTeardrops = buildTeardropsGroup(disposables);
  doctorTeardrops.group.visible = false;
  dentistRig.v2Rig.getHeadSocket().add(doctorTeardrops.group);

  // Syringe held in Dentist's original black right hand: needle (+Y) pointed OUTWARD/UP-FORWARD past fingertips!
  const handSyringe = buildDentalSyringeGroup(disposables);
  handSyringe.scale.setScalar(0.88);
  handSyringe.position.set(0.012, -0.025, 0.042);
  handSyringe.rotation.set(-Math.PI * 0.78, 0.18, -0.15);
  handSyringe.visible = false;
  dentistRig.v2Rig.getRightHandSocket().add(handSyringe);

  // Resting Syringe lying FLAT strictly inside stainless steel instrument tray rim
  const traySyringe = buildDentalSyringeGroup(disposables);
  traySyringe.scale.setScalar(0.76);
  traySyringe.position.set(0.045, 0.020, -0.004);
  traySyringe.rotation.set(Math.PI * 0.5, 0, 0.36);
  traySyringe.visible = true;
  env.instrumentTrayGroup.add(traySyringe);

  // Tissue sheet held in Dentist's left hand from 3C through 4C
  const doctorHandTissue = buildTissueSheetGroup(disposables);
  doctorHandTissue.position.set(0.0, -0.02, 0.075);
  doctorHandTissue.rotation.set(0.55, -0.2, 0.15);
  doctorHandTissue.visible = false;
  dentistRig.v2Rig.getLeftHandSocket().add(doctorHandTissue);

  // Enable clean shadow casting on characters
  const allRigs = [patientRig, dentistRig];
  if (!lowSpec) {
    for (const rig of allRigs) {
      rig.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
          if (mat && mat.side !== THREE.BackSide && !mat.transparent) {
            obj.castShadow = true;
          }
        }
      });
    }
  }

  // Enforce clean Plan B Lineart style + ZERO floating comic emotes
  const basePlanBStyle: StickmanStyleConfig = {
    ...DEFAULT_STICKMAN_STYLE,
    ...getStickmanStylePresetConfig('plan_b_wire'),
    preset: 'plan_b_wire',
    expressive3DFace: true,
    curvedLimbs: true,
    chunkyFootwearAndMittens: false,
    comicEmotes3D: false,
    comicEmoteOverride: 'none',
    steppedAnimation: false,
    steppedFps: 60,
    ...(project?.directorOverrides?.stickmanStyle ?? {}),
  };

  // Pre-allocated scratch override structs for zero-GC procedural joint choreography
  const _patientProcOv: CharacterAnimOverride = { ...DEFAULT_CHARACTER_OVERRIDE };
  const _doctorProcOv: CharacterAnimOverride = { ...DEFAULT_CHARACTER_OVERRIDE };

  function resetProcOverride(ov: CharacterAnimOverride) {
    ov.headYawDelta = 0;
    ov.headPitchDelta = 0;
    ov.headRollDelta = 0;
    ov.spinePitchDelta = 0;
    ov.armRaiseL = 0;
    ov.armRaiseR = 0;
    ov.lShoulderXDelta = 0;
    ov.lShoulderYDelta = 0;
    ov.lShoulderZDelta = 0;
    ov.lElbowXDelta = 0;
    ov.rShoulderXDelta = 0;
    ov.rShoulderYDelta = 0;
    ov.rShoulderZDelta = 0;
    ov.rElbowXDelta = 0;
    ov.ragdollEnabled = false;
  }

  // Editable objects exposed to Director Inspector
  const editableObjects: Record<EditableObjectId, THREE.Object3D> = {
    scientist: patientRig.group,
    sign: dentistRig.group,
    table: env.dentalUnitGroup,
    dish: env.instrumentTrayGroup,
    microscope: env.doctorStoolGroup,
    rack: env.cabinetGroup,
    penicillinVial: env.tissueBoxGroup,
    window: env.exitDoorPivot,
  };
  const editableLabels: Record<string, string> = {
    scientist: 'Pasien (Santai)',
    sign: 'Dokter Gigi (Takut Jarum)',
    table: 'Kursi Gigi (Dental Unit)',
    dish: 'Nampan Alat & Jarum Suntik',
    microscope: 'Kursi Putar Dokter',
    rack: 'Kabinet Medis',
    penicillinVial: 'Kotak Tisu Polos',
    window: 'Pintu Keluar Klinik',
  };
  const baseTransforms: Record<
    EditableObjectId,
    { pos: THREE.Vector3; rotX?: number; rotY: number; rotZ?: number; scale: number }
  > = {
    scientist: { pos: new THREE.Vector3(...PATIENT_CHAIR_POS), rotY: 0, scale: 1 },
    sign: { pos: new THREE.Vector3(...DOCTOR_STOOL_POS), rotY: 0, scale: 1 },
    table: { pos: new THREE.Vector3(-0.42, 0, -0.08), rotY: 0.22, scale: 1 },
    dish: { pos: new THREE.Vector3(0.56, 0.78, 0.22), rotY: 0, scale: 1 },
    microscope: { pos: new THREE.Vector3(1.02, 0, 0.12), rotY: 0, scale: 1 },
    rack: { pos: new THREE.Vector3(1.42, 0, -2.06), rotY: 0, scale: 1 },
    penicillinVial: { pos: new THREE.Vector3(-0.56, 0.905, 0.12), rotY: 0, scale: 1 },
    window: { pos: new THREE.Vector3(3.26, 0, -0.55), rotY: 0, scale: 1 },
  };

  // Helper to update a character rig cleanly with Seamless Body + Solid Sculpted Hair
  function updateClinicActor(
    rig: ScientistCardRig,
    spec: DentistActorSpec,
    opts: {
      pos: [number, number, number];
      yaw: number;
      pose: ScientistPose;
      expr: ScientistExpression;
      exprHint: string;
      walkPhase?: number;
      torsoLean?: number;
      headTilt?: number;
      squashY?: number;
      talkPulse?: number;
      eyeLookX?: number;
      eyeLookY?: number;
      frozen?: boolean;
      seedIdx: number;
      activeStyle: StickmanStyleConfig;
      t: number;
      dt: number;
      cameraPos: THREE.Vector3;
      procJointOv?: CharacterAnimOverride;
      dirCharOv?: CharacterAnimOverride;
    },
  ) {
    const ov = opts.dirCharOv;
    const resolvedPose = ov
      ? resolveDirectorPose(opts.pose, ov, opts.walkPhase ?? 0, opts.t)
      : { pose: opts.pose, walkPhase: opts.walkPhase ?? 0 };
    const resolvedExpr = ov
      ? resolveDirectorExpression(opts.expr, opts.exprHint, ov)
      : { expression: opts.expr, hint: opts.exprHint, forceTalking: false };
    const resolvedModel = ov
      ? resolveDirectorActorModel(
          spec.id,
          spec.appearance,
          spec.bodyType,
          spec.faceType,
          {
            style: spec.hairStyle,
            bangs: spec.hairBangs,
            seed: spec.hairSeed,
            rootColor: spec.hairRootColor,
            tipColor: spec.hairTipColor,
            scrunchieColor: '#1e293b',
            windStrength: 0.12,
            halftoneShadow: true,
          },
          ov,
        )
      : {
          appearance: spec.appearance,
          body: spec.bodyType,
          faceType: spec.faceType,
          verletHair: {
            style: spec.hairStyle,
            bangs: spec.hairBangs,
            seed: spec.hairSeed,
            rootColor: spec.hairRootColor,
            tipColor: spec.hairTipColor,
            scrunchieColor: '#1e293b',
            windStrength: 0.12,
            halftoneShadow: true,
          },
          verletCloth: undefined,
        };

    rig.group.visible = ov ? !ov.hidden : true;
    rig.group.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
    rig.group.rotation.set(0, 0, 0);

    const blink = opts.frozen ? false : computeBlink(opts.t, opts.seedIdx * 1.13);
    const talkPulse = resolvedExpr.forceTalking
      ? Math.abs(Math.sin(opts.t * 11))
      : (opts.talkPulse ?? 0);

    rig.update(
      {
        expression: resolvedExpr.expression,
        pose: resolvedPose.pose,
        blink,
        hat: false,
        prop: 'none',
        walkPhase: resolvedPose.walkPhase,
        headTilt: opts.headTilt ?? 0,
        talkPulse,
        facingYaw: opts.yaw,
        squashY: opts.squashY ?? 1,
        torsoLean: opts.torsoLean ?? 0,
        eyeLookX: opts.eyeLookX ?? 0,
        appearance: resolvedModel.appearance,
      },
      opts.cameraPos,
    );

    rig.applyStickmanStyle(
      opts.activeStyle,
      opts.t,
      opts.dt,
      resolvedExpr.hint,
      talkPulse > 0.2,
      blink,
      opts.seedIdx,
      {
        noBlush: true,
        naturalEyes: true,
        sharpSerious: resolvedModel.faceType === 'sharp_anime',
        wingedLashes: resolvedModel.faceType === 'feminine_lash',
        faceType: resolvedModel.faceType,
        bodyTypeOverride: resolvedModel.body,
        breathing: !opts.frozen,
        frozen: opts.frozen ?? false,
        smoothBlend: !opts.frozen,
        smoothRate: 14,
        eyeLookX: opts.eyeLookX ?? 0,
        eyeLookY: opts.eyeLookY ?? 0,
        verletHair: resolvedModel.verletHair,
        // Keep verletCloth undefined so SeamlessSkinnedBody renders zero-clipping outfits on chair & stool
        verletCloth: undefined,
        useSeamlessBody: true,
        useSolidHair: true,
      },
    );

    if (opts.procJointOv) {
      rig.applyDirectorJointOverrides(opts.procJointOv, opts.t, opts.activeStyle, resolvedModel.body);
    }
    if (ov) {
      rig.applyDirectorJointOverrides(ov, opts.t, opts.activeStyle, resolvedModel.body);
    }
    // Keep grounded walking/standing/stool shoes strictly flush above clinic floor y = 0 (zero floor sink!)
    if (
      resolvedPose.pose !== 'dental_chair_recline' &&
      resolvedPose.pose !== 'dental_chair_upright'
    ) {
      const soleY = rig.v2Rig.getFootSoleBottomY();
      if (soleY < 0.002) {
        rig.group.position.y += 0.002 - soleY;
      }
    }
  }

  let prevTime = 0;

  // ==========================================================================
  // 11-BEAT COMEDIC CHOREOGRAPHY LOOP
  // ==========================================================================
  function updateAtTime(
    t: number,
    sceneId: number,
    u: number,
    _preset: LightPresetKey,
    cameraPos: THREE.Vector3,
    _isSpeaking: boolean,
    overrides?: DirectorOverrides,
  ) {
    const rawDt = Math.abs(t - prevTime);
    const dt = rawDt > 0.0001 && rawDt < 0.25 ? rawDt : 1 / 60;
    prevTime = t;

    const c = clamp01(u);
    const e = smoother(c);

    // Subtle Plan B ink boil
    updateOutlineBoilState(t, 0.005);

    // Contrast-balanced clinic lighting defaults so white coat reads crisply
    keyLight.position.set(2.4, 5.4, 3.8);
    keyLight.color.set('#fffaf2');
    keyLight.intensity = 1.62;
    hemiLight.intensity = 0.82;
    ambientLight.intensity = 0.28;
    rimLight.intensity = 0.92;
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.near = 12;
      scene.fog.far = 32;
    }
    applyDirectorLighting(overrides, sceneId, {
      keyLight,
      hemiLight,
      rimLight,
      extraRimLights: [env.examLampLight],
      scene,
      baseFogNear: 12,
      baseFogFar: 32,
      keyDist: 7.0,
    });

    const activeStyle: StickmanStyleConfig = {
      ...basePlanBStyle,
      ...(overrides?.stickmanStyle ?? {}),
      comicEmotes3D: false,
      comicEmoteOverride: 'none',
    };

    const patientDirOv = overrides
      ? resolveKeyframedCharacterOverride(getCharacterOverride(overrides, sceneId, 'scientist'), c)
          .effective
      : undefined;
    const doctorDirOv = overrides
      ? resolveKeyframedCharacterOverride(getCharacterOverride(overrides, sceneId, 'sign'), c)
          .effective
      : undefined;

    resetProcOverride(_patientProcOv);
    resetProcOverride(_doctorProcOv);

    // Reset default prop states each frame
    traySyringe.visible = true;
    traySyringe.position.set(0.045, 0.020, -0.004);
    traySyringe.rotation.set(Math.PI * 0.5, 0, 0.36);
    handSyringe.visible = false;
    handSyringe.position.set(0.015, -0.032, 0.048);
    handSyringe.rotation.set(-Math.PI * 0.78, 0.18, -0.15);

    patientHandTissue.visible = false;
    doctorHandTissue.visible = false;
    patientBibRig.setVisible(true);

    env.tissueBoxPopupSheet.position.y = 0.092;
    env.tissueBoxPopupSheet.scale.set(1, 1, 1);
    env.exitDoorPivot.rotation.y = 0;

    // Tear visibility intensity (0 = hidden, 0..1 = flowing glistening tears!)
    let tearIntensity = 0;

    // Default Patient state (anatomically reclined comfortably in dental chair, ZERO leg clipping!)
    let pPos: [number, number, number] = [
      PATIENT_CHAIR_POS[0],
      PATIENT_CHAIR_POS[1],
      PATIENT_CHAIR_POS[2],
    ];
    let pYaw = PATIENT_CHAIR_YAW;
    let pPose: ScientistPose = 'dental_chair_recline';
    let pExpr: ScientistExpression = 'happy';
    let pExprHint = 'happy';
    let pWalkPhase = 0;
    let pTorsoLean = -0.42;
    let pHeadTilt = 0;
    let pTalkPulse = 0;
    let pEyeLookX = 0;
    let pEyeLookY = 0;
    let pFrozen = false;

    // Default Dentist state (seated on lowered rolling stool with BOTH shoes planted flat on floor!)
    let dPos: [number, number, number] = [
      DOCTOR_STOOL_POS[0],
      DOCTOR_STOOL_POS[1],
      DOCTOR_STOOL_POS[2],
    ];
    let dYaw = -1.24;
    let dPose: ScientistPose = 'dental_stool_sit';
    let dExpr: ScientistExpression = 'strained';
    let dExprHint = 'strained';
    let dWalkPhase = 0;
    let dTorsoLean = 0.08;
    let dHeadTilt = 0;
    let dTalkPulse = 0;
    let dEyeLookX = 0;
    let dEyeLookY = 0;
    let dFrozen = false;

    // ------------------------------------------------------------------------
    // PER-SCENE 19-CUT SCRIPTED CHOREOGRAPHY
    // ------------------------------------------------------------------------
    switch (sceneId) {
      case 1: {
        // 1A: Patient reclined comfortably in dental chair, wide cheerful smile & gentle hand wave on armrests
        pPose = 'dental_chair_recline';
        pExpr = 'happy';
        pExprHint = 'happy';
        pTorsoLean = -0.42;
        pWalkPhase = t * 1.4;
        pHeadTilt = Math.sin(t * 1.4) * 0.05;
        pEyeLookX = Math.sin(t * 0.9) * 0.18;
        _patientProcOv.rShoulderXDelta = -0.18 + Math.sin(t * 2.2) * 0.08;
        _patientProcOv.rShoulderZDelta = 0.14;
        _patientProcOv.rElbowXDelta = -0.22;

        dPose = 'dental_stool_slump';
        dExpr = 'strained';
        dExprHint = 'exhausted';
        dTorsoLean = 0.22;
        tearIntensity = 0.65;
        break;
      }

      case 2: {
        // 1A+: Low Insert highlighting carefree relaxed sneakered feet swinging smoothly ABOVE sloped legpad
        pPose = 'dental_chair_recline';
        pExpr = 'happy';
        pExprHint = 'happy';
        pTorsoLean = -0.42;
        pWalkPhase = t * 3.1;
        pHeadTilt = Math.sin(t * 1.9) * 0.06;

        dPose = 'dental_stool_slump';
        dExpr = 'strained';
        dExprHint = 'exhausted';
        tearIntensity = 0.85;
        break;
      }

      case 3: {
        // 1B: Hard Cut -> Dentist sitting on stool (feet grounded on floor!) crying loudly & trembling clear of glasses!
        const shiverX = Math.sin(t * 36) * 0.006;
        const shiverZ = Math.cos(t * 41) * 0.005;
        const sobPulse = Math.max(0, Math.sin(t * 9.5));

        dPos = [DOCTOR_STOOL_POS[0] + shiverX, 0, DOCTOR_STOOL_POS[2] + shiverZ];
        dYaw = -0.78;
        dPose = 'dental_stool_slump';
        dExpr = 'strained';
        dExprHint = 'strained';
        dTorsoLean = 0.24 + sobPulse * 0.07;
        dHeadTilt = Math.sin(t * 8.5) * 0.09;
        dTalkPulse = 0.35 + sobPulse * 0.45;
        tearIntensity = 1.0;

        // Trembling clasped/waving hands held clearly in front of chest & chin (never clipping glasses!)
        _doctorProcOv.lShoulderXDelta = -0.20 + Math.sin(t * 30) * 0.08;
        _doctorProcOv.lShoulderZDelta = -0.18;
        _doctorProcOv.lElbowXDelta = 0.14;
        _doctorProcOv.rShoulderXDelta = -0.22 + Math.cos(t * 33) * 0.08;
        _doctorProcOv.rShoulderZDelta = 0.18;
        _doctorProcOv.rElbowXDelta = 0.16;
        _doctorProcOv.headPitchDelta = 0.12 + sobPulse * 0.05;

        pPose = 'dental_chair_recline';
        pExpr = 'happy';
        pExprHint = 'happy';
        break;
      }

      case 4: {
        // 1B+: Snappy Punch-In reaction on crying Dentist's trembling face, chin mask & teardrops
        const shiverX = Math.sin(t * 42) * 0.008;
        const sobPulse = Math.max(0, Math.sin(t * 11));

        dPos = [DOCTOR_STOOL_POS[0] + shiverX, 0, DOCTOR_STOOL_POS[2]];
        dYaw = -0.62;
        dPose = 'dental_stool_slump';
        dExpr = 'strained';
        dExprHint = 'strained';
        dTorsoLean = 0.26 + sobPulse * 0.07;
        dHeadTilt = Math.sin(t * 10.5) * 0.10;
        dTalkPulse = 0.45 + sobPulse * 0.45;
        tearIntensity = 1.0;

        // Hands trembling outward near lower cheeks/chest, well clear of glasses & head
        _doctorProcOv.lShoulderXDelta = -0.26 + Math.sin(t * 32) * 0.08;
        _doctorProcOv.lShoulderZDelta = -0.24;
        _doctorProcOv.lElbowXDelta = 0.18;
        _doctorProcOv.rShoulderXDelta = -0.26 + Math.cos(t * 34) * 0.08;
        _doctorProcOv.rShoulderZDelta = 0.24;
        _doctorProcOv.rElbowXDelta = 0.18;
        break;
      }

      case 5: {
        // 2A: Wide Two-Shot contrasting relaxed Patient swinging feet vs anxious Dentist staring at tray
        pPose = 'dental_chair_recline';
        pExpr = 'happy';
        pExprHint = 'happy';
        pTorsoLean = -0.42;
        pWalkPhase = t * 2.8;
        pHeadTilt = Math.sin(t * 2.0) * 0.07;
        pEyeLookX = Math.sin(t * 1.1) * 0.25;

        dYaw = -1.36;
        dPose = 'dental_stool_sit';
        dExpr = 'thinking';
        dExprHint = 'exhausted';
        dTorsoLean = 0.14 + Math.sin(t * 14) * 0.02;
        dEyeLookX = -0.35;
        dEyeLookY = -0.35;
        tearIntensity = 0.25;
        // Nervous fidgeting hands above lap
        _doctorProcOv.lShoulderXDelta = -0.10;
        _doctorProcOv.lElbowXDelta = 0.15;
        _doctorProcOv.rShoulderXDelta = -0.10;
        _doctorProcOv.rElbowXDelta = 0.15;
        break;
      }

      case 6: {
        // 2A+: Prop Insert over Stainless Tray as Dentist's trembling blue glove hovers cleanly ABOVE syringe
        pPose = 'dental_chair_recline';
        pExpr = 'thinking';
        pExprHint = 'focused';
        pEyeLookX = 0.40;

        dYaw = -1.42;
        dPose = 'dental_stool_sit';
        dExpr = 'shocked';
        dExprHint = 'shocked';
        dTorsoLean = 0.18;
        dEyeLookX = -0.30;
        dEyeLookY = -0.45;
        tearIntensity = 0.45;

        // Extend right arm forward-outward cleanly OVER tray rim (positive negative-elbow offset straightens forearm!)
        const reach = smoother(clamp01(c * 1.15));
        _doctorProcOv.rShoulderXDelta = lerp(-0.14, -0.44, reach) + Math.sin(t * 28) * 0.03 * reach;
        _doctorProcOv.rShoulderYDelta = lerp(0.05, 0.24, reach);
        _doctorProcOv.rShoulderZDelta = 0.14;
        _doctorProcOv.rElbowXDelta = lerp(0.05, -0.36, reach);
        // Left arm braced back neatly beside chest
        _doctorProcOv.lShoulderXDelta = 0.08;
        _doctorProcOv.lShoulderZDelta = -0.14;
        _doctorProcOv.lElbowXDelta = -0.22;
        break;
      }

      case 7: {
        // 2B: Pulled-back Balanced MCU framing Dentist holding VIOLENTLY TREMBLING syringe cleanly FORWARD!
        traySyringe.visible = false;
        handSyringe.visible = true;

        const shakeAmp = lerp(0.45, 1.15, e);
        const fastVibX = (Math.sin(t * 48) * 0.6 + Math.sin(t * 73) * 0.4) * shakeAmp;
        const fastVibY = (Math.cos(t * 53) * 0.6 + Math.cos(t * 81) * 0.4) * shakeAmp;
        const fastVibZ = Math.sin(t * 61) * shakeAmp;

        dPos = [
          DOCTOR_STOOL_POS[0] - 0.03 + fastVibX * 0.005,
          0,
          DOCTOR_STOOL_POS[2] + fastVibY * 0.004,
        ];
        dYaw = -1.34;
        dPose = 'dental_stool_sit';
        dExpr = 'shocked';
        dExprHint = 'shocked';
        dTorsoLean = 0.16;
        tearIntensity = 0.85;

        // Right arm extends forward-up clear of tray; left arm reaches defensively toward wrist!
        _doctorProcOv.rShoulderXDelta = -0.52 + fastVibX * 0.08;
        _doctorProcOv.rShoulderYDelta = 0.22 + fastVibY * 0.05;
        _doctorProcOv.rShoulderZDelta = 0.06 + fastVibZ * 0.04;
        _doctorProcOv.rElbowXDelta = -0.16 + fastVibY * 0.06;
        _doctorProcOv.lShoulderXDelta = -0.30 - fastVibX * 0.04;
        _doctorProcOv.lShoulderYDelta = -0.18;
        _doctorProcOv.lShoulderZDelta = -0.12;
        _doctorProcOv.lElbowXDelta = -0.12;

        // Syringe oriented cleanly forward-outward with intense metallic rattle!
        handSyringe.position.set(
          0.015 + fastVibX * 0.010,
          -0.032 + fastVibY * 0.010,
          0.048 + fastVibZ * 0.006,
        );
        handSyringe.rotation.set(
          -Math.PI * 0.78 + fastVibY * 0.18,
          0.18 + fastVibX * 0.14,
          -0.15 + fastVibZ * 0.20,
        );
        break;
      }

      case 8: {
        // 2C: Syringe drops out of shaking hand & clatters cleanly flat INSIDE stainless tray!
        const dropped = c >= 0.18;
        if (!dropped) {
          traySyringe.visible = false;
          handSyringe.visible = true;
          const vib = Math.sin(t * 58) * 0.14;
          handSyringe.rotation.set(-Math.PI * 0.78 + vib, 0.18, -0.15 - vib);
        } else {
          traySyringe.visible = true;
          handSyringe.visible = false;
          const dropT = clamp01((c - 0.18) / 0.26);
          const bounceY = Math.abs(Math.sin(dropT * Math.PI * 2.5)) * (1 - dropT) * 0.045;
          traySyringe.position.set(0.045 + (1 - dropT) * 0.012, 0.020 + bounceY, -0.004);
          traySyringe.rotation.set(Math.PI * 0.5 + (1 - dropT) * 0.22, 0, 0.36 + (1 - dropT) * 0.18);
        }

        const recoil = smoother(clamp01((c - 0.18) / 0.65));
        dYaw = lerp(-1.30, -0.96, recoil);
        dPose = 'dental_stool_slump';
        dExpr = 'exhausted';
        dExprHint = 'strained';
        dTorsoLean = lerp(0.18, 0.28, recoil);
        tearIntensity = 0.95;

        // Recoil hands flare wide & back in dramatic surprise (never clipping face or tray!)
        _doctorProcOv.rShoulderXDelta = lerp(-0.52, -0.32, recoil);
        _doctorProcOv.rShoulderZDelta = lerp(0.06, 0.34, recoil);
        _doctorProcOv.rElbowXDelta = lerp(-0.16, 0.24, recoil);
        _doctorProcOv.lShoulderXDelta = lerp(-0.30, -0.25, recoil);
        _doctorProcOv.lShoulderZDelta = lerp(-0.12, -0.34, recoil);
        _doctorProcOv.lElbowXDelta = lerp(-0.12, 0.22, recoil);
        break;
      }

      case 9: {
        // 2C+: Low-Angle MCU + Slow Push-In — Dentist clutches temple outward & slumps limply with grounded feet!
        const slumpU = smoother(c);
        const shiver = Math.sin(t * 28) * 0.006 * (1 - slumpU * 0.4);
        dPos = [DOCTOR_STOOL_POS[0] + shiver, 0, DOCTOR_STOOL_POS[2]];
        dYaw = lerp(-0.96, -0.74, slumpU);
        dPose = 'dental_stool_slump';
        dExpr = 'exhausted';
        dExprHint = 'exhausted';
        dTorsoLean = lerp(0.28, 0.40, slumpU);
        dHeadTilt = lerp(0.05, 0.20, slumpU);
        dTalkPulse = Math.max(0, Math.sin(t * 7.5)) * 0.35;
        tearIntensity = 1.0;

        // Right hand held gently at outer temple; left hand braced over stomach — clear of glasses!
        _doctorProcOv.rShoulderXDelta = lerp(-0.32, -0.72, slumpU);
        _doctorProcOv.rShoulderZDelta = lerp(0.18, 0.28, slumpU);
        _doctorProcOv.rElbowXDelta = lerp(0.15, 0.26, slumpU);
        _doctorProcOv.lShoulderXDelta = lerp(-0.15, 0.08, slumpU);
        _doctorProcOv.lShoulderZDelta = -0.20;
        _doctorProcOv.lElbowXDelta = lerp(0.10, -0.22, slumpU);
        _doctorProcOv.headPitchDelta = lerp(0.10, 0.26, slumpU);
        break;
      }

      case 10: {
        // 3A: Reverse MCU — Shocked Patient sits bolt-upright ON TOP of cushion staring at weeping Dentist!
        const sitUp = smoother(clamp01(c * 1.45));
        pPos = [PATIENT_CHAIR_POS[0], PATIENT_CHAIR_POS[1], PATIENT_CHAIR_POS[2]];
        pYaw = lerp(PATIENT_CHAIR_YAW, 0.88, sitUp);
        pPose = 'dental_chair_upright';
        pExpr = 'shocked';
        pExprHint = 'shocked';
        pTorsoLean = lerp(-0.22, 0.06, sitUp);
        pEyeLookX = 0.48;
        pEyeLookY = -0.05;
        _patientProcOv.headYawDelta = 0.22 * sitUp;
        // Surprised hands raised slightly off armrests in "Wait, what?!" reaction
        _patientProcOv.lShoulderXDelta = -0.35 * sitUp;
        _patientProcOv.lShoulderZDelta = -0.18 * sitUp;
        _patientProcOv.lElbowXDelta = 0.25 * sitUp;
        _patientProcOv.rShoulderXDelta = -0.35 * sitUp;
        _patientProcOv.rShoulderZDelta = 0.18 * sitUp;
        _patientProcOv.rElbowXDelta = 0.25 * sitUp;

        dPos = [DOCTOR_STOOL_POS[0], 0, DOCTOR_STOOL_POS[2]];
        dYaw = -0.82;
        dPose = 'dental_stool_slump';
        dExpr = 'exhausted';
        dExprHint = 'strained';
        dTorsoLean = 0.36;
        tearIntensity = 0.95;
        break;
      }

      case 11: {
        // 3A+: Medium Two-Shot — Patient pivots on chair, steps cleanly beside chair onto floor & walks around tray!
        if (c < 0.18) {
          const pivotU = smoother(c / 0.18);
          pPos = [PATIENT_CHAIR_POS[0], PATIENT_CHAIR_POS[1], PATIENT_CHAIR_POS[2]];
          pYaw = lerp(0.88, 1.38, pivotU);
          pPose = 'dental_chair_upright';
          pExpr = 'strained';
          pExprHint = 'angry';
          pTorsoLean = lerp(0.06, 0.16, pivotU);
          pEyeLookX = 0.25;
        } else if (c < 0.24) {
          const hopU = smoother((c - 0.18) / 0.06);
          pPos = [
            lerp(0.06, PATIENT_STEP_OFF_POS[0], hopU),
            lerp(0.14, 0, hopU),
            lerp(0.42, PATIENT_STEP_OFF_POS[2], hopU),
          ];
          pYaw = lerp(1.38, 1.48, hopU);
          pPose = 'walk';
          pWalkPhase = hopU * Math.PI * 0.8;
          pExpr = 'strained';
          pExprHint = 'angry';
          pTorsoLean = 0.06;
        } else if (c < 0.56) {
          const stepU = smoother((c - 0.24) / 0.32);
          pPos = [
            lerp(PATIENT_STEP_OFF_POS[0], 0.54, stepU),
            0,
            lerp(PATIENT_STEP_OFF_POS[2], 0.50, stepU),
          ];
          pYaw = lerp(1.48, 2.25, stepU);
          pPose = 'walk';
          pWalkPhase = (0.8 + stepU * 1.8) * Math.PI;
          pExpr = 'strained';
          pExprHint = 'angry';
          pTorsoLean = 0.04;
          pEyeLookX = 0.32;
        } else {
          // Walk cleanly past open corridor toward cabinet (clear of BOTH Tray & Doctor!)
          const legU = smoother((c - 0.56) / 0.44);
          pPos = [lerp(0.54, 0.58, legU), 0, lerp(0.50, -0.45, legU)];
          pYaw = lerp(2.25, 3.04, legU);
          pPose = 'walk';
          pWalkPhase = (2.6 + legU * 2.4) * Math.PI;
          pExpr = 'focused';
          pExprHint = 'focused';
          pTorsoLean = 0.05;
        }

        dPos = [DOCTOR_STOOL_POS[0], 0, DOCTOR_STOOL_POS[2]];
        dYaw = -0.82;
        dPose = 'dental_stool_slump';
        dExpr = 'exhausted';
        dExprHint = 'strained';
        dTorsoLean = 0.36 + Math.sin(t * 6.5) * 0.04;
        tearIntensity = 0.95;
        _doctorProcOv.lShoulderXDelta = -0.24;
        _doctorProcOv.lShoulderZDelta = -0.16;
        _doctorProcOv.lElbowXDelta = 0.16;
        _doctorProcOv.rShoulderXDelta = -0.24;
        _doctorProcOv.rShoulderZDelta = 0.16;
        _doctorProcOv.rElbowXDelta = 0.16;
        break;
      }

      case 12: {
        // 3B: Cabinet Insert — Patient reaches forward cleanly & plucks crisp white tissue sheet upward
        const grabU = smoother(c);
        pPos = [PATIENT_CABINET_POS[0], PATIENT_CABINET_POS[1], PATIENT_CABINET_POS[2]];
        pYaw = Math.PI;
        pPose = 'inspect';
        pExpr = 'focused';
        pExprHint = 'focused';
        pTorsoLean = 0.12 * Math.sin(grabU * Math.PI);
        pEyeLookY = -0.28;

        // Clean forward reach & pull-up gesture
        _patientProcOv.rShoulderXDelta = lerp(-0.35, -1.22, Math.sin(grabU * Math.PI * 0.85));
        _patientProcOv.rElbowXDelta = lerp(0.35, 0.18, Math.sin(grabU * Math.PI));

        if (c >= 0.42) {
          patientHandTissue.visible = true;
          const popU = clamp01((c - 0.42) / 0.24);
          env.tissueBoxPopupSheet.position.y = 0.072 + popU * 0.022;
          env.tissueBoxPopupSheet.scale.setScalar(0.7 + popU * 0.3);
        }

        dPose = 'dental_stool_slump';
        dExpr = 'exhausted';
        dExprHint = 'strained';
        tearIntensity = 0.95;
        break;
      }

      case 13: {
        // 3B+: Smooth Tracking Pan — Patient walks cleanly beside stool & gently pats crying Dentist's shoulder!
        if (c < 0.56) {
          const walkU = smoother(c / 0.56);
          pPos = [
            lerp(PATIENT_CABINET_POS[0], PATIENT_COMFORT_POS[0], walkU),
            0,
            lerp(PATIENT_CABINET_POS[2], PATIENT_COMFORT_POS[2], walkU),
          ];
          pYaw = lerp(-0.18, 0.52, smoother(clamp01((walkU - 0.45) / 0.55)));
          pPose = 'walk';
          pWalkPhase = walkU * Math.PI * 4.0;
          pExpr = 'exhausted';
          pExprHint = 'exhausted';
          pTorsoLean = 0.05;
          patientHandTissue.visible = true;
          _patientProcOv.rShoulderXDelta = -0.58;
          _patientProcOv.rElbowXDelta = 0.68;
        } else {
          const patU = (c - 0.56) / 0.44;
          const patTap = Math.sin(patU * Math.PI * 4.0) * 0.16;
          pPos = [PATIENT_COMFORT_POS[0], PATIENT_COMFORT_POS[1], PATIENT_COMFORT_POS[2]];
          pYaw = 0.52;
          pPose = 'pat_shoulder';
          pExpr = 'happy';
          pExprHint = 'happy';
          pTorsoLean = 0.10;
          pEyeLookX = 0.14;
          patientHandTissue.visible = true;

          // Extended comforting shoulder pat + right hand offering tissue cleanly forward
          _patientProcOv.lShoulderXDelta = -0.98 + patTap;
          _patientProcOv.lShoulderYDelta = -0.14;
          _patientProcOv.lElbowXDelta = 0.32 - patTap * 0.5;
          _patientProcOv.rShoulderXDelta = -0.88;
          _patientProcOv.rElbowXDelta = 0.38;
        }

        const lookUp = smoother(clamp01((c - 0.48) / 0.42));
        dPos = [DOCTOR_STOOL_POS[0], 0, DOCTOR_STOOL_POS[2]];
        dYaw = lerp(-0.85, -1.14, lookUp);
        dPose = 'dental_stool_slump';
        dExpr = 'strained';
        dExprHint = 'strained';
        dTorsoLean = lerp(0.36, 0.18, lookUp);
        tearIntensity = lerp(0.95, 0.78, lookUp);
        break;
      }

      case 14: {
        // 3C: Doctor-Side MCU — Dentist holds white tissue in outer left glove & dabs under eye (clear of glasses!)
        pPos = [PATIENT_COMFORT_POS[0], PATIENT_COMFORT_POS[1], PATIENT_COMFORT_POS[2]];
        pYaw = 0.56;
        pPose = 'chat_talk';
        pExpr = 'happy';
        pExprHint = 'happy';
        pTalkPulse = 0.35 + Math.abs(Math.sin(t * 9.2)) * 0.45;
        pEyeLookX = 0.18;

        doctorHandTissue.visible = true;
        const dabPulse = Math.sin(t * 6.8) * 0.10;
        dPos = [DOCTOR_STOOL_POS[0], 0, DOCTOR_STOOL_POS[2]];
        dYaw = -1.14;
        dPose = 'dental_stool_sit';
        dExpr = 'strained';
        dExprHint = 'exhausted';
        dTorsoLean = lerp(0.16, 0.08, e);
        tearIntensity = lerp(0.75, 0.25, e);

        // Left hand gently dabs cheek with tissue OUTSIDE glasses boundary; right hand calm on lap
        _doctorProcOv.lShoulderXDelta = -0.62 + dabPulse * 0.8;
        _doctorProcOv.lShoulderZDelta = -0.22;
        _doctorProcOv.lElbowXDelta = 0.22 + dabPulse * 0.4;
        _doctorProcOv.rShoulderXDelta = 0.10;
        _doctorProcOv.rElbowXDelta = -0.24;
        break;
      }

      case 15: {
        // 3C+: Side-Front Two-Shot — Patient calmly guides deep slow breathing while Dentist exhales!
        const breathCycle = Math.sin(c * Math.PI * 2.0 - Math.PI * 0.5);
        const inhale01 = breathCycle * 0.5 + 0.5;

        pPos = [PATIENT_COMFORT_POS[0], PATIENT_COMFORT_POS[1], PATIENT_COMFORT_POS[2]];
        pYaw = 0.56;
        pPose = inhale01 > 0.5 ? 'deep_inhale' : 'exhale_relief';
        pExpr = inhale01 > 0.5 ? 'eureka' : 'happy';
        pExprHint = inhale01 > 0.5 ? 'eureka' : 'happy';
        pTorsoLean = lerp(0.05, -0.06, inhale01);
        pHeadTilt = Math.sin(t * 1.8) * 0.05;
        pTalkPulse = 0.35 + Math.abs(Math.sin(t * 8.8)) * 0.45;

        // Wide expressive two-arm breathing cue
        _patientProcOv.lShoulderXDelta = lerp(-0.35, -1.05, inhale01);
        _patientProcOv.lShoulderZDelta = lerp(-0.12, -0.28, inhale01);
        _patientProcOv.lElbowXDelta = lerp(0.55, 0.28, inhale01);
        _patientProcOv.rShoulderXDelta = lerp(-0.35, -1.05, inhale01);
        _patientProcOv.rShoulderZDelta = lerp(0.12, 0.28, inhale01);
        _patientProcOv.rElbowXDelta = lerp(0.55, 0.28, inhale01);

        doctorHandTissue.visible = true;
        dPos = [DOCTOR_STOOL_POS[0], 0, DOCTOR_STOOL_POS[2]];
        dYaw = -1.16;
        dPose = 'dental_stool_sit';
        dExpr = 'focused';
        dExprHint = 'neutral';
        dTorsoLean = 0.06 - inhale01 * 0.07;
        tearIntensity = lerp(0.22, 0.0, e);

        _doctorProcOv.lShoulderXDelta = -0.18;
        _doctorProcOv.lShoulderZDelta = -0.14;
        _doctorProcOv.lElbowXDelta = 0.14;
        _doctorProcOv.rShoulderXDelta = 0.08 - inhale01 * 0.18;
        _doctorProcOv.rElbowXDelta = -0.18;
        break;
      }

      case 16: {
        // 4A: Hopeful MCU — Dentist straightens up cleanly & gestures politely toward syringe on tray!
        doctorHandTissue.visible = true;
        const perkU = smoother(clamp01(c / 0.42));
        const pointU = smoother(clamp01((c - 0.22) / 0.45));

        dPos = [DOCTOR_STOOL_POS[0], 0, DOCTOR_STOOL_POS[2]];
        dYaw = -1.18;
        dPose = 'dental_stool_sit';
        dExpr = 'happy';
        dExprHint = 'happy';
        dTorsoLean = lerp(0.06, -0.02, perkU);
        dHeadTilt = lerp(0.04, -0.06, perkU);
        dTalkPulse = c > 0.20 ? 0.38 + Math.abs(Math.sin(t * 10.4)) * 0.52 : 0;
        tearIntensity = 0;

        _doctorProcOv.lShoulderXDelta = lerp(-0.18, 0.06, perkU);
        _doctorProcOv.lElbowXDelta = lerp(0.14, -0.22, perkU);
        // Extended polite palm gesture pointing toward tray
        _doctorProcOv.rShoulderXDelta = lerp(-0.10, -0.62, pointU);
        _doctorProcOv.rShoulderYDelta = lerp(0, 0.24, pointU);
        _doctorProcOv.rShoulderZDelta = 0.14;
        _doctorProcOv.rElbowXDelta = lerp(0.10, -0.44, pointU);

        pPos = [PATIENT_COMFORT_POS[0], PATIENT_COMFORT_POS[1], PATIENT_COMFORT_POS[2]];
        pYaw = 0.56;
        pPose = 'chat_listen';
        pExpr = 'thinking';
        pExprHint = 'neutral';
        pTorsoLean = 0.02;
        break;
      }

      case 17: {
        // 4B: Shot-Reverse-Shot MCU — Patient smirks deadpan, waves hand dismissively & shakes head!
        doctorHandTissue.visible = true;
        pPos = [PATIENT_COMFORT_POS[0], PATIENT_COMFORT_POS[1], PATIENT_COMFORT_POS[2]];
        pYaw = 0.58;
        pPose = c > 0.56 ? 'pat_shoulder' : 'chat_talk';
        pExpr = 'proud';
        pExprHint = 'smirk';
        pTorsoLean = 0.04;
        pTalkPulse = 0.38 + Math.abs(Math.sin(t * 9.8)) * 0.5;
        pEyeLookX = 0.18;

        const shakeWave = Math.sin(c * Math.PI * 3.5) * 0.24 * (1 - clamp01((c - 0.65) / 0.35));
        _patientProcOv.headYawDelta = shakeWave;
        _patientProcOv.headRollDelta = -shakeWave * 0.25;

        const patU = clamp01((c - 0.52) / 0.48);
        const patTap = Math.sin(patU * Math.PI * 3.0) * 0.16 * (patU > 0 ? 1 : 0);
        // Right hand gives casual "no thanks" wave-off first, then left hand gives final reassuring shoulder pat!
        _patientProcOv.lShoulderXDelta = lerp(-0.20, -0.96, smoother(clamp01(patU * 2.2))) + patTap;
        _patientProcOv.lElbowXDelta = lerp(0.35, 0.32, smoother(clamp01(patU * 2.2))) - patTap * 0.4;
        _patientProcOv.rShoulderXDelta = -0.82;
        _patientProcOv.rShoulderZDelta = 0.26 + Math.sin(t * 8.5) * 0.18;
        _patientProcOv.rElbowXDelta = 0.45;

        dPos = [DOCTOR_STOOL_POS[0], 0, DOCTOR_STOOL_POS[2]];
        dYaw = -1.18;
        dPose = 'dental_stool_sit';
        dExpr = 'thinking';
        dExprHint = 'neutral';
        break;
      }

      case 18: {
        // 4C: Casual Wave & Relaxed Stroll Behind Doctor Out Door — "...biar saya cabut sendiri di rumah."
        doctorHandTissue.visible = true;

        if (c < 0.28) {
          const waveU = c / 0.28;
          pPos = [PATIENT_COMFORT_POS[0], PATIENT_COMFORT_POS[1], PATIENT_COMFORT_POS[2]];
          pYaw = lerp(0.58, 0.92, smoother(waveU));
          pPose = 'wave_casual';
          pExpr = 'proud';
          pExprHint = 'smirk';
          pTalkPulse = 0.42 + Math.abs(Math.sin(t * 10.5)) * 0.48;
          _patientProcOv.rShoulderXDelta = -1.45;
          _patientProcOv.rShoulderZDelta = 0.24 + Math.sin(t * 11) * 0.22;
          _patientProcOv.rElbowXDelta = 0.38;
        } else {
          const walkU = smoother(clamp01((c - 0.28) / 0.70));
          pPos = [
            lerp(PATIENT_COMFORT_POS[0], PATIENT_EXIT_TARGET_POS[0], walkU),
            0,
            lerp(PATIENT_COMFORT_POS[2], PATIENT_EXIT_TARGET_POS[2], walkU),
          ];
          pYaw = lerp(0.92, 1.66, smoother(clamp01((c - 0.28) / 0.18)));
          pPose = 'smug_stroll';
          pWalkPhase = (c - 0.28) * 14.5;
          pExpr = 'happy';
          pExprHint = 'smirk';
          pTorsoLean = 0.02;
          if (c < 0.50) {
            _patientProcOv.rShoulderXDelta = -1.28;
            _patientProcOv.rShoulderZDelta = 0.22 + Math.sin(t * 10) * 0.18;
            _patientProcOv.rElbowXDelta = 0.35;
          }
          const doorOpenU = smoother(clamp01((c - 0.35) / 0.40));
          env.exitDoorPivot.rotation.y = -1.22 * doorOpenU;
        }

        // Dentist beginning to freeze in disbelief
        const shockHit = smoother(clamp01((c - 0.22) / 0.26));
        dPos = [DOCTOR_STOOL_POS[0], 0, DOCTOR_STOOL_POS[2]];
        dYaw = lerp(-1.12, -0.36, shockHit);
        dPose = 'dental_stool_sit';
        dExpr = shockHit > 0.35 ? 'shocked' : 'thinking';
        dExprHint = shockHit > 0.35 ? 'shocked' : 'focused';
        dTorsoLean = lerp(0.02, -0.08, shockHit);

        _doctorProcOv.lShoulderXDelta = lerp(-0.10, -0.34, shockHit);
        _doctorProcOv.lShoulderZDelta = -0.16;
        _doctorProcOv.lElbowXDelta = lerp(-0.10, 0.22, shockHit);
        break;
      }

      case 19:
      default: {
        // 4C+: Dramatic Freeze Finale — Patient gone out open door; Dentist STONE-STILL in utter shock!
        doctorHandTissue.visible = true;
        env.exitDoorPivot.rotation.y = -1.22;

        pPos = [PATIENT_EXIT_TARGET_POS[0], 0, PATIENT_EXIT_TARGET_POS[2]];
        pYaw = 1.66;
        pPose = 'inspect';
        pExpr = 'happy';
        pExprHint = 'smirk';
        pFrozen = true;

        dPos = [DOCTOR_STOOL_POS[0], 0, DOCTOR_STOOL_POS[2]];
        dYaw = -0.32;
        dPose = 'dental_stool_sit';
        dExpr = 'shocked';
        dExprHint = 'shocked';
        dTorsoLean = -0.09;
        dHeadTilt = 0.02;
        dEyeLookX = 0.0;
        dFrozen = true;

        _doctorProcOv.lShoulderXDelta = -0.34;
        _doctorProcOv.lShoulderZDelta = -0.18;
        _doctorProcOv.lElbowXDelta = 0.20;
        _doctorProcOv.rShoulderXDelta = -0.18;
        _doctorProcOv.rShoulderZDelta = 0.20;
        _doctorProcOv.rElbowXDelta = 0.14;
        break;
      }
    }

    // Animate glistening teardrops streaming down Dentist's cheeks (zero allocations)
    if (tearIntensity > 0.02) {
      doctorTeardrops.group.visible = true;
      for (let i = 0; i < doctorTeardrops.drops.length; i++) {
        const drop = doctorTeardrops.drops[i];
        const side = i % 2 === 0 ? -1 : 1;
        const phase = (t * 2.1 + i * 0.27) % 1.0;
        drop.visible = true;
        drop.position.set(
          side * (0.068 + Math.sin(phase * Math.PI) * 0.012),
          -0.015 - phase * 0.145,
          0.205 - phase * 0.014,
        );
        const dropScale = Math.sin(phase * Math.PI) * (0.65 + 0.45 * tearIntensity);
        drop.scale.setScalar(Math.max(0.01, dropScale));
      }
    } else {
      doctorTeardrops.group.visible = false;
    }

    // Update both Seamless-Body + Solid-Sculpted-Hair rigs!
    updateClinicActor(patientRig, patientSpec, {
      pos: pPos,
      yaw: pYaw,
      pose: pPose,
      expr: pExpr,
      exprHint: pExprHint,
      walkPhase: pWalkPhase,
      torsoLean: pTorsoLean,
      headTilt: pHeadTilt,
      talkPulse: pTalkPulse,
      eyeLookX: pEyeLookX,
      eyeLookY: pEyeLookY,
      frozen: pFrozen,
      seedIdx: 1,
      activeStyle,
      t,
      dt,
      cameraPos,
      procJointOv: _patientProcOv,
      dirCharOv: patientDirOv,
    });

    updateClinicActor(dentistRig, dentistSpec, {
      pos: dPos,
      yaw: dYaw,
      pose: dPose,
      expr: dExpr,
      exprHint: dExprHint,
      walkPhase: dWalkPhase,
      torsoLean: dTorsoLean,
      headTilt: dHeadTilt,
      talkPulse: dTalkPulse,
      eyeLookX: dEyeLookX,
      eyeLookY: dEyeLookY,
      frozen: dFrozen,
      seedIdx: 2,
      activeStyle,
      t,
      dt,
      cameraPos,
      procJointOv: _doctorProcOv,
      dirCharOv: doctorDirOv,
    });

    // Apply Director object transform overrides cleanly & swivel stool with Doctor!
    baseTransforms.scientist.pos.copy(patientRig.group.position);
    baseTransforms.sign.pos.copy(dentistRig.group.position);
    baseTransforms.microscope.rotY = dYaw + Math.PI * 0.5;
    applyDirectorObjectTransforms(editableObjects, baseTransforms, overrides, sceneId, u);

    // Step Patient's Verlet Cloth Dental Bib after final world transforms!
    patientRig.group.updateMatrixWorld(true);
    patientBibRig.setVisible(patientRig.group.visible);
    patientBibRig.update(patientRig.v2Rig.getTorsoSocket().matrixWorld, dt, pFrozen);
  }

  const colliders: ClippingCollider[] = [
    {
      id: 'patient_hero',
      label: 'Pasien',
      kind: 'character',
      object: patientRig.group,
      editableId: 'scientist',
      floorY: 0,
    },
    {
      id: 'dentist_doctor',
      label: 'Dokter Gigi',
      kind: 'character',
      object: dentistRig.group,
      editableId: 'sign',
      floorY: 0,
    },
    {
      id: 'dental_unit',
      label: 'Kursi Gigi',
      kind: 'equipment',
      object: env.dentalUnitGroup,
      editableId: 'table',
      floorY: 0,
      blocksCamera: false,
    },
    {
      id: 'doctor_stool',
      label: 'Kursi Putar Dokter',
      kind: 'equipment',
      object: env.doctorStoolGroup,
      editableId: 'microscope',
      floorY: 0,
      blocksCamera: false,
    },
    {
      id: 'instrument_tray',
      label: 'Nampan Alat & Suntik',
      kind: 'prop',
      object: env.instrumentTrayGroup,
      editableId: 'dish',
      floorY: 0,
      blocksCamera: false,
    },
    {
      id: 'medical_cabinet',
      label: 'Kabinet Medis',
      kind: 'equipment',
      object: env.cabinetGroup,
      editableId: 'rack',
      floorY: 0,
    },
  ];

  return {
    root,
    scientist: patientRig,
    editableObjects,
    editableLabels,
    baseTransforms,
    colliders,
    getMotionDebugSnapshots: () => [
      patientRig.getMotionDebugSnapshot('scientist'),
      dentistRig.getMotionDebugSnapshot('sign'),
    ],
    getActiveBoxesForScene: () => [],
    getFocusContext: (sceneId: number) => {
      if (sceneId === 2) {
        // 1A+ low-angle feet insert on dental chair legrest
        _focusProp.set(-0.34, 0.56, 0.24);
        _focusHead.copy(_focusProp);
        _focusChest.copy(_focusProp);
        return {
          headPos: _focusHead,
          chestPos: _focusChest,
          propPos: _focusProp,
          subjectColliderId: 'patient_hero',
          subjectLabel: 'Kaki Pasien',
          subjectEditableId: 'scientist',
          isPropInsert: true,
        };
      }
      if (sceneId === 6 || sceneId === 7 || sceneId === 8) {
        // 2A+ / 2B / 2C focus on gleaming syringe & stainless tray area!
        _focusProp.copy(env.traySyringeRestPos);
        _focusProp.y += 0.14;
        _focusHead.copy(_focusProp);
        _focusChest.copy(_focusProp);
        return {
          headPos: _focusHead,
          chestPos: _focusChest,
          propPos: _focusProp,
          subjectColliderId: 'instrument_tray',
          subjectLabel: 'Jarum Suntik & Nampan',
          subjectEditableId: 'dish',
          isPropInsert: true,
        };
      }
      const isDoctorFocus =
        sceneId === 3 ||
        sceneId === 4 ||
        sceneId === 9 ||
        sceneId === 14 ||
        sceneId === 16 ||
        sceneId === 19;
      const targetRig = isDoctorFocus ? dentistRig : patientRig;
      targetRig.getHeadWorldPosition(_focusHead);
      targetRig.getChestWorldPosition(_focusChest);
      _focusProp.copy(_focusChest);
      return {
        headPos: _focusHead,
        chestPos: _focusChest,
        propPos: _focusProp,
        subjectColliderId: isDoctorFocus ? 'dentist_doctor' : 'patient_hero',
        subjectLabel: isDoctorFocus ? 'Dokter Gigi' : 'Pasien',
        subjectEditableId: isDoctorFocus ? 'sign' : 'scientist',
        isPropInsert: false,
      };
    },
    floorY: 0,
    petriUniforms,
    backdropUniforms,
    keyLight,
    hemiLight,
    rimLight,
    updateAtTime,
    dispose: () => {
      updateOutlineBoilState(0, 0);
      for (const rig of allRigs) rig.dispose();
      for (const d of disposables) d.dispose();
      for (const d of env.disposables) d.dispose();
      scene.remove(root);
    },
  };
}
