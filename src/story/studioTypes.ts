import { LightPresetKey, SceneBeat, WordTiming } from './penicillinData';
import { AppPreferences, DirectorOverrides } from './directorStore';
import { ScientistExpression, ScientistPose } from '../three/toonCast';

export type StageThemeId =
  | 'penicillin_lab'
  | 'science_lab'
  | 'cozy_desk'
  | 'city_street'
  | 'ocean_deck'
  | 'gym'
  | 'gym_studio'
  | 'minimal_stage';

export type PropAssetId =
  | 'microscope'
  | 'petri_dish'
  | 'dish_stack'
  | 'penicillin_vial'
  | 'laptop'
  | 'coffee_mug'
  | 'chalkboard'
  | 'spyglass'
  | 'ship_wheel'
  | 'streetlamp'
  | 'holo_cube'
  | 'dumbbell_rack'
  | 'treadmill'
  | 'punching_bag'
  | 'gym_mat'
  | 'weight_bench'
  | 'kettlebell_weights'
  | 'elliptical'
  | 'lat_pulldown'
  | 'pec_deck'
  | 'barbell_stand'
  | 'large_wall_mirror'
  | 'glass_door'
  | 'phone_tripod'
  | 'yoga_mat_flat'
  | 'gym_bag_bottle'
  | 'studio_bench'
  | 'cctv_camera';

export type CameraPresetId =
  | 'dutch_sweep'
  | 'orbital_glide'
  | 'dolly_zoom'
  | 'crane_rise'
  | 'pendulum_arc'
  | 'reaction_closeup'
  | 'hero_low_angle'
  | 'jump_punch_in'
  | 'whip_pan_fast'
  | 'tight_over_shoulder'
  | 'top_down_insert';

export type HeadgearStyle =
  | 'none'
  | 'boater'
  | 'detective'
  | 'bandana'
  | 'chef'
  | 'visor'
  | 'cap';

export type HeldPropId =
  | 'none'
  | 'magnifier'
  | 'suitcase'
  | 'mug'
  | 'penicillin'
  | 'laptop'
  | 'spyglass'
  | 'microphone'
  | 'flashlight'
  | 'dumbbell'
  | 'barbell'
  | 'smartphone';

export type ModularLightMood =
  | 'morning_day'
  | 'golden_hour'
  | 'cool_mystery'
  | 'cyber_glow'
  | 'sunset_drama'
  | 'spotlight_hero';

export type VoiceName = 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr';

export type BgmPresetId =
  | 'none'
  | 'bgm_dark_tension'
  | 'bgm_creepy_stalker'
  | 'bgm_epic_drama'
  | 'bgm_gym_hype'
  | 'bgm_warm_story';

export type SfxPresetId =
  | 'none'
  | 'sfx_boom_hit'
  | 'sfx_riser_tension'
  | 'sfx_heartbeat_thump'
  | 'sfx_sting_violin'
  | 'sfx_camera_shutter'
  | 'sfx_footsteps_tense'
  | 'sfx_whoosh_dark'
  | 'sfx_gasp_chime';

export interface CharacterAppearance {
  id: string;
  name: string;
  skinColor: string;
  hairColor: string;
  coatColor: string;
  coatShadeColor: string;
  vestColor: string;
  tieColor: string;
  headgear: HeadgearStyle;
  hatColor: string;
  hatBandColor: string;
  glasses: boolean;
  mustache: boolean;
  outfitStyle?: 'coat' | 'gym_crop' | 'gym_tank' | 'hoodie';
  hairStyle?: 'short' | 'ponytail' | 'bald';
}

export interface StagePalette {
  wall: string;
  floor: string;
  accent: string;
  skyTop: string;
  skyHorizon: string;
}

export interface SecondaryActorCue {
  characterPresetId: string;
  startPos: [number, number, number];
  endPos: [number, number, number];
  moveStartAt?: number;
  moveEndAt?: number;
  pose: ScientistPose;
  endPose?: ScientistPose;
  poseSwitchAt?: number;
  expression: ScientistExpression;
  heldProp?: HeldPropId;
  facingYaw: number;
  endFacingYaw?: number;
  scale?: number;
}

export interface StudioSceneBeat extends SceneBeat {
  emphasisWords?: string[];
  cameraPreset?: CameraPresetId;
  lightMood?: ModularLightMood;
  expression?: ScientistExpression;
  pose?: ScientistPose;
  heldProp?: HeldPropId;
  facingYaw?: number;
  primaryEndYaw?: number;
  showHat?: boolean;
  primaryPos?: [number, number, number];
  primaryStartPos?: [number, number, number];
  primaryEndPos?: [number, number, number];
  primaryVisible?: boolean;
  secondaryActor?: SecondaryActorCue;
  cameraTarget?: 'primary' | 'secondary';
  sfxId?: SfxPresetId;
  impactSfxId?: SfxPresetId;
}

export type AudioSourceSpec =
  | { kind: 'url'; url: string }
  | { kind: 'blob'; blob: Blob };

export interface ShortProject {
  id: string;
  title: string;
  topic: string;
  folder?: string;
  language: string;
  createdAt: string;
  updatedAt: string;
  isBuiltIn?: boolean;
  thumbnailDataUrl?: string;
  stageTheme: StageThemeId;
  palette: StagePalette;
  signTitle: string;
  signSubtitle: string;
  propIds: PropAssetId[];
  character: CharacterAppearance;
  voiceName: VoiceName;
  voiceStyle?: string;
  rigVersion?: 'v1' | 'v2';
  bgmTrackId?: BgmPresetId;
  bgmVolume?: number;
  sfxVolume?: number;
  durationSec: number;
  audioSource: AudioSourceSpec;
  scenes: StudioSceneBeat[];
  wordTimings: WordTiming[];
  directorOverrides: DirectorOverrides;
  appPreferences: AppPreferences;
}

export type AssetCategory = 'stages' | 'props' | 'characters' | 'animations' | 'cameras' | 'audio';

export interface AssetCatalogEntry {
  id: string;
  category: AssetCategory;
  name: string;
  subtitle: string;
  description: string;
  meta: string;
  stageThemeId?: StageThemeId;
  propId?: PropAssetId;
  characterPreset?: CharacterAppearance;
  cameraPresetId?: CameraPresetId;
  animationSet?: {
    characterPresetId: string;
    pose: ScientistPose;
    expression: ScientistExpression;
    heldProp: HeldPropId;
  };
  audioAsset?: {
    kind: 'bgm' | 'sfx';
    bgmId?: BgmPresetId;
    sfxId?: SfxPresetId;
    bpm?: number;
    mood: string;
    durationPreviewSec: number;
  };
  formula?: string;
}

export function mapLightMoodToPresetKey(mood?: ModularLightMood): LightPresetKey {
  switch (mood) {
    case 'golden_hour':
      return 'vacation_golden';
    case 'cool_mystery':
      return 'sep3_cool';
    case 'cyber_glow':
      return 'macro_dish';
    case 'sunset_drama':
      return 'thermal_split';
    case 'spotlight_hero':
      return 'hero_penicillin';
    case 'morning_day':
    default:
      return 'london_day';
  }
}
