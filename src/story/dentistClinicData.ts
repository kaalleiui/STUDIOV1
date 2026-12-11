import {
  createEmptyOverrides,
  DEFAULT_APP_PREFERENCES,
  getStickmanStylePresetConfig,
} from './directorStore';
import type { WordTiming } from './penicillinData';
import type { CharacterAppearance, ShortProject, StudioSceneBeat } from './studioTypes';

export const DENTIST_CLINIC_PROJECT_ID = 'dentist-clinic-scared';
export const DENTIST_CLINIC_DURATION = 37.6;

function estimateIndonesianSyllables(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!clean) return 1;
  const vowelGroups = clean.match(/[aeiou]+/g);
  return Math.max(1, vowelGroups ? vowelGroups.length : 1);
}

function buildWordTimingsFromScenes(scenes: StudioSceneBeat[]): WordTiming[] {
  const timings: WordTiming[] = [];
  for (const sc of scenes) {
    const tokens = sc.phrase.trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    const weights = tokens.map((tok) => {
      const base = estimateIndonesianSyllables(tok);
      const pauseBoost = /[.,!?—'"]$/.test(tok) ? 0.55 : 0;
      return base + pauseBoost;
    });
    const totalW = weights.reduce((a, b) => a + b, 0);
    const speakStart = sc.start + 0.04;
    const speakEnd = Math.max(speakStart + 0.14, sc.end - 0.04);
    const span = speakEnd - speakStart;
    let cursor = speakStart;
    for (let i = 0; i < tokens.length; i++) {
      const dur = (weights[i] / totalW) * span;
      const wStart = Number(cursor.toFixed(3));
      const wEnd = Number((i === tokens.length - 1 ? speakEnd : cursor + dur).toFixed(3));
      timings.push({ word: tokens[i], start: wStart, end: wEnd, sceneId: sc.id });
      cursor += dur;
    }
  }
  return timings;
}

/**
 * Procedural 24kHz mono 16-bit WAV foley track synced to all 19 fast-cut comedic beats
 * of "Pasien & Dokter Gigi".
 */
export function createDentistClinicFoleyWavBlob(
  durationSec = DENTIST_CLINIC_DURATION,
): Blob {
  const sampleRate = 24000;
  const numSamples = Math.max(sampleRate, Math.floor(durationSec * sampleRate));
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let noiseState = 884213;
  const nextNoise = () => {
    noiseState = (noiseState * 1664525 + 1013904223) >>> 0;
    return (noiseState / 0xffffffff) * 2 - 1;
  };

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    let sample = 0;

    // Very soft clinic air-conditioner room tone
    sample += nextNoise() * 0.004;

    // 1B & 1B+ (3.55s..6.75s): Rhythmic sniffling / comedic crying hiccups on Hard Cut & Punch-In
    if (t >= 3.55 && t < 6.75) {
      const dt = t - 3.55;
      const sobCycle = dt % 0.56;
      if (sobCycle < 0.16) {
        const env = Math.sin((sobCycle / 0.16) * Math.PI);
        const pitch = 395 + Math.sin(sobCycle * 28) * 55;
        sample += (Math.sin(2 * Math.PI * pitch * sobCycle) * 0.075 + nextNoise() * 0.025) * env;
      }
    }

    // 2A+ (9.5s): Crisp metallic clink as Doctor picks up syringe off stainless tray
    if (t >= 9.5 && t < 9.75) {
      const dt = t - 9.5;
      sample += Math.sin(2 * Math.PI * 2680 * dt) * Math.exp(-dt * 24) * 0.11;
    }

    // 2B (10.45s..12.6s): Rapid metallic syringe rattling & trembling shimmer
    if (t >= 10.45 && t < 12.6) {
      const dt = t - 10.45;
      const rattleGate = (dt * 12.0) % 1.0;
      if (rattleGate < 0.18) {
        const env = Math.exp(-rattleGate * 28) * Math.min(1, dt * 3.0);
        sample +=
          (Math.sin(2 * Math.PI * 2450 * dt) * 0.085 +
            Math.sin(2 * Math.PI * 3820 * dt) * 0.055) *
          env;
      }
    }

    // 2C (12.85s) & 2C+ (14.4s): Sharp metallic clatter onto tray + comedic swoon thump
    if (t >= 12.85 && t < 13.35) {
      const dt = t - 12.85;
      const env = Math.exp(-dt * 15);
      sample +=
        (Math.sin(2 * Math.PI * 1920 * dt) * 0.18 +
          Math.sin(2 * Math.PI * 3140 * dt) * 0.12 +
          nextNoise() * 0.08 * Math.exp(-dt * 35)) *
        env;
    }
    if (t >= 14.35 && t < 14.9) {
      const dt = t - 14.35;
      const freq = 260 * Math.pow(0.42, dt / 0.55);
      sample += Math.sin(2 * Math.PI * freq * dt) * Math.sin((dt / 0.55) * Math.PI) * 0.11;
    }

    // 3A+ (17.75s): Soft cushioned leather creak as Patient steps off chair
    if (t >= 17.75 && t < 18.2) {
      const dt = t - 17.75;
      sample += Math.sin(2 * Math.PI * (145 + dt * 45) * dt) * Math.sin((dt / 0.45) * Math.PI) * 0.06;
    }

    // 3B (20.1s): Crisp paper tissue pull rustle from plain box
    if (t >= 20.1 && t < 20.48) {
      const dt = t - 20.1;
      const env = Math.sin((dt / 0.38) * Math.PI);
      sample += nextNoise() * env * 0.095;
    }

    // 3B+ & 4B (21.95s, 22.45s, 30.25s): Gentle reassuring shoulder pats
    for (const patT of [21.95, 22.45, 30.25]) {
      const dt = t - patT;
      if (dt >= 0 && dt < 0.12) {
        sample += Math.sin(2 * Math.PI * 120 * dt) * Math.exp(-dt * 36) * 0.13;
      }
    }

    // 4A (26.95s): Relieved deep exhale
    if (t >= 26.95 && t < 27.6) {
      const dt = t - 26.95;
      const env = Math.sin((dt / 0.65) * Math.PI);
      sample += nextNoise() * env * 0.032;
    }

    // 4C+ (33.9s): Deadpan comedic freeze pluck as Dentist stares in utter shock!
    if (t >= 33.9 && t < 34.75) {
      const dt = t - 33.9;
      const env = Math.exp(-dt * 6.5);
      sample +=
        (Math.sin(2 * Math.PI * 246.94 * dt) * 0.16 +
          Math.sin(2 * Math.PI * 369.99 * dt) * 0.07) *
        env;
    }

    const clamped = Math.max(-0.92, Math.min(0.92, sample));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export const PATIENT_HERO_APPEARANCE: CharacterAppearance = {
  id: 'dentist_patient_hero',
  name: 'Pasien (Santai)',
  skinColor: '#f7dec8',
  hairColor: '#3a2c24',
  coatColor: '#5ea89b', // Plain casual sage-teal short-sleeve tee
  coatShadeColor: '#48887d',
  vestColor: '#3b4a5e', // Crisp slate-navy long chino trousers (zero skirt!)
  tieColor: '#8ecae6', // Matching light-blue collar/bib accent
  headgear: 'none',
  hatColor: '#5ea89b',
  hatBandColor: '#48887d',
  glasses: false,
  mustache: false,
  outfitStyle: 'casual_tee_pants', // Clean short-sleeve tee + long trousers
  hairStyle: 'short',
  footwearStyle: 'sneaker',
};

export const DENTIST_DOCTOR_APPEARANCE: CharacterAppearance = {
  id: 'dentist_doctor_scared',
  name: 'Dokter Gigi (Takut Jarum)',
  skinColor: '#fbe4d0',
  hairColor: '#252b38',
  coatColor: '#f8fafc', // Plain crisp white long-sleeve lab coat
  coatShadeColor: '#dce6f2',
  vestColor: '#1e293b', // Dark dress shirt underneath
  tieColor: '#7dd3fc', // Light-blue surgical mask accent
  headgear: 'none',
  hatColor: '#f8fafc',
  hatBandColor: '#7dd3fc',
  glasses: true, // Thin-frame glasses
  mustache: false,
  outfitStyle: 'coat', // Crisp white long-sleeve doctor lab coat + dark trousers
  hairStyle: 'short',
  footwearStyle: 'sleek_black',
};

export const DENTIST_CLINIC_SCENES: StudioSceneBeat[] = [
  {
    id: 1,
    title: '1A · Pasien Rebahan Rileks di Kursi Gigi',
    start: 0.0,
    end: 2.0,
    phrase: 'Pasien ini datang santai mau cabut gigi,',
    emphasisWords: ['Pasien', 'santai', 'cabut', 'gigi,'],
    cameraMove: 'Medium Three-Quarter Establishing Shot pada Pasien',
    mathFormula: 'dentist_s1a_patient_establish(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Bright Clean Dental Clinic',
    lightMood: 'morning_day',
  },
  {
    id: 2,
    title: '1A+ · Insert Kaki Santai Goyang-Goyang',
    start: 2.0,
    end: 3.5,
    phrase: 'duduk nyender tenang nunggu giliran...',
    emphasisWords: ['duduk', 'tenang', 'giliran...'],
    cameraMove: 'Low Angle Medium Insert Kaki & Kursi Gigi',
    mathFormula: 'dentist_s1a_feet_insert(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Clean Daylight Chair Angle',
    lightMood: 'morning_day',
  },
  {
    id: 3,
    title: '1B · Dokter Gemetar & Nangis Ketakutan (Hard Cut)',
    start: 3.5,
    end: 5.2,
    phrase: '...tapi yang gemetaran dan nangis duluan',
    emphasisWords: ['gemetaran', 'nangis', 'duluan'],
    cameraMove: 'Hard Cut -> Medium Three-Quarter Shot Dokter',
    mathFormula: 'dentist_s1b_doctor_cry_cut(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Hard-Cut Comedic Contrast',
    lightMood: 'morning_day',
  },
  {
    id: 4,
    title: '1B+ · Punch-In Ekspresi Dokter Ketakutan',
    start: 5.2,
    end: 6.8,
    phrase: 'malah dokternya sendiri!',
    emphasisWords: ['dokternya', 'sendiri!'],
    cameraMove: 'Instant 1.4x Punch-In Snap -> Tight MCU Wajah Dokter',
    mathFormula: 'dentist_s1b_doctor_punchin(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Comedy Reaction Punch-In',
    lightMood: 'morning_day',
  },
  {
    id: 5,
    title: '2A · Kontras Dua Sisi: Rileks vs Panik',
    start: 6.8,
    end: 8.8,
    phrase: 'Awalnya si pasien masih duduk santai sambil goyang kaki,',
    emphasisWords: ['pasien', 'santai', 'goyang', 'kaki,'],
    cameraMove: 'Wide Two-Shot Establishing (9:16 Safe Center)',
    mathFormula: 'dentist_s2a_twoshot_wide(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Warm Pastel Clinic Wide',
    lightMood: 'morning_day',
  },
  {
    id: 6,
    title: '2A+ · Insert Nampan Alat & Jarum Suntik',
    start: 8.8,
    end: 10.4,
    phrase: 'sampai tangan dokter nyentuh jarum suntik di nampan.',
    emphasisWords: ['jarum', 'suntik', 'nampan.'],
    cameraMove: 'Cut -> Overhead-Angled Insert Nampan Stainless',
    mathFormula: 'dentist_s2a_tray_insert(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Crisp Instrument Tray Highlight',
    lightMood: 'morning_day',
  },
  {
    id: 7,
    title: '2B · Tangan Dokter Gemetar Pegang Suntik',
    start: 10.4,
    end: 12.6,
    phrase: 'Begitu pegang alat suntik, tangannya langsung gemetar hebat...',
    emphasisWords: ['pegang', 'suntik,', 'gemetar', 'hebat...'],
    cameraMove: 'Medium Close-Up Seimbang Tangan, Suntik & Ekspresi Dokter',
    mathFormula: 'dentist_s2b_syringe_ms(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Balanced Syringe Shake Framing',
    lightMood: 'morning_day',
  },
  {
    id: 8,
    title: '2C · Suntik Terlepas Jatuh ke Nampan',
    start: 12.6,
    end: 14.3,
    phrase: 'suntiknya sampe jatoh kelontangan...',
    emphasisWords: ['jatoh', 'kelontangan...'],
    cameraMove: 'Side-Front Close Action Cut ke Nampan',
    mathFormula: 'dentist_s2c_drop_tray(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Sharp Tray Clatter Beat',
    lightMood: 'morning_day',
  },
  {
    id: 9,
    title: '2C+ · Dokter Merosot Hampir Pingsan',
    start: 14.3,
    end: 16.0,
    phrase: '...dan dokternya hampir pingsan!',
    emphasisWords: ['hampir', 'pingsan!'],
    cameraMove: 'Low-Angle MCU + Slow Push-In Dokter Merosot',
    mathFormula: 'dentist_s2c_faint_pushin(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Low-Angle Panic Swoon',
    lightMood: 'morning_day',
  },
  {
    id: 10,
    title: '3A · Pasien Bangkit Heran Menatap Dokter',
    start: 16.0,
    end: 17.6,
    phrase: 'Bukannya dirawat, si pasien malah kaget,',
    emphasisWords: ['Bukannya', 'malah', 'kaget,'],
    cameraMove: 'Reverse MCU Pasien Duduk Tegak Berkedip Heran',
    mathFormula: 'dentist_s3a_patient_blink(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Deadpan Reaction Reverse Cut',
    lightMood: 'morning_day',
  },
  {
    id: 11,
    title: '3A+ · Pasien Turun Rapi dari Kursi Gigi',
    start: 17.6,
    end: 19.3,
    phrase: 'langsung turun pelan dari kursi,',
    emphasisWords: ['turun', 'pelan', 'kursi,'],
    cameraMove: 'Medium Wide Two-Shot Pasien Turun & Menoleh',
    mathFormula: 'dentist_s3a_step_off(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Balanced Two-Shot Clinic',
    lightMood: 'morning_day',
  },
  {
    id: 12,
    title: '3B · Cabut Tisu dari Kotak di Kabinet',
    start: 19.3,
    end: 21.0,
    phrase: 'ngambilin tisu di kabinet belakang,',
    emphasisWords: ['ngambilin', 'tisu', 'kabinet'],
    cameraMove: 'Cabinet Three-Quarter Insert Tangan Cabut Tisu',
    mathFormula: 'dentist_s3b_cabinet_tissue(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Soft Daylight Cabinet Shot',
    lightMood: 'morning_day',
  },
  {
    id: 13,
    title: '3B+ · Jalan Mendekat & Elus Pundak Dokter',
    start: 21.0,
    end: 22.9,
    phrase: 'terus jalan nyamperin dan ngelus pundak dokternya.',
    emphasisWords: ['nyamperin', 'ngelus', 'pundak'],
    cameraMove: 'Smooth Tracking Pan Pasien Menuju Kursi Dokter',
    mathFormula: 'dentist_s3b_walk_pat_pan(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Warm Reassuring Tracking Pan',
    lightMood: 'morning_day',
  },
  {
    id: 14,
    title: '3C · Dokter Mengelap Air Mata dengan Tisu',
    start: 22.9,
    end: 24.9,
    phrase: "Sambil bilang, 'Sabar Dok, nggak usah takut...'",
    emphasisWords: ['Sabar', 'Dok,', 'takut...'],
    cameraMove: 'Doctor-Side MCU Mengelap Air Mata di Balik Kacamata',
    mathFormula: 'dentist_s3c_wipe_tears_mcu(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Soft Emotional Close-Up',
    lightMood: 'morning_day',
  },
  {
    id: 15,
    title: '3C+ · Latihan Tarik Napas Pelan Bersama',
    start: 24.9,
    end: 26.8,
    phrase: "'...tarik napas pelan-pelan dulu.'",
    emphasisWords: ['tarik', 'napas', 'pelan-pelan'],
    cameraMove: 'Medium Two-Shot Samping-Depan Gerakan Napas',
    mathFormula: 'dentist_s3c_breathe_twoshot(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Warm Reassuring Two-Shot',
    lightMood: 'morning_day',
  },
  {
    id: 16,
    title: '4A · Dokter Mulai Tenang & Tunjuk Suntik',
    start: 26.8,
    end: 28.8,
    phrase: "Pas dokternya tenang dan nanya, 'Jadi kita cabut sekarang?'",
    emphasisWords: ['tenang', 'cabut', 'sekarang?'],
    cameraMove: 'Cut -> Hopeful MCU Dokter Duduk Tegak Menunjuk Nampan',
    mathFormula: 'dentist_s4a_doctor_ask(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Hopeful Dentist MCU',
    lightMood: 'morning_day',
  },
  {
    id: 17,
    title: '4B · Pasien Jawab Santai & Tepuk Pundak',
    start: 28.8,
    end: 31.2,
    phrase: "si pasien cuma jawab, 'Nggak usah, Dok. Dokter istirahat aja...'",
    emphasisWords: ['Nggak', 'usah,', 'istirahat', 'aja...'],
    cameraMove: 'Shot-Reverse-Shot MCU Pasien Senyum Datar',
    mathFormula: 'dentist_s4b_patient_reply(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Deadpan Patient Reverse Shot',
    lightMood: 'morning_day',
  },
  {
    id: 18,
    title: '4C · Pamit Santai & Jalan Keluar Pintu Klinik',
    start: 31.2,
    end: 33.8,
    phrase: "'...biar saya cabut sendiri di rumah.'",
    emphasisWords: ['cabut', 'sendiri', 'rumah.'],
    cameraMove: 'Wide Two-Shot Pasien Melambai Santai Menuju Pintu Keluar',
    mathFormula: 'dentist_s4c_casual_exit(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Casual Stroll Punchline Wide',
    lightMood: 'morning_day',
  },
  {
    id: 19,
    title: '4C+ · Dokter Melongo Beku Membatu (Finale)',
    start: 33.8,
    end: DENTIST_CLINIC_DURATION,
    phrase: '...',
    emphasisWords: [],
    cameraMove: '1.45x Punch-In Snap -> Hold Dokter Melongo Membatu',
    mathFormula: 'dentist_s4c_frozen_punchin(u)',
    lightPreset: 'london_day',
    lightingLabel: 'Frozen Shock Punchline',
    lightMood: 'morning_day',
    sfxId: 'sfx_gasp_chime',
  },
];

export function buildDentistClinicProject(): ShortProject {
  const now = new Date().toISOString();
  const overrides = createEmptyOverrides();
  // Clean Plan B lineart + expressive 3D faces, ZERO floating comic emotes, ZERO on-screen text!
  overrides.stickmanStyle = {
    ...getStickmanStylePresetConfig('plan_b_wire'),
    preset: 'plan_b_wire',
    expressive3DFace: true,
    curvedLimbs: true,
    chunkyFootwearAndMittens: false,
    comicEmotes3D: false,
    comicEmoteOverride: 'none',
    steppedAnimation: false,
    steppedFps: 60,
  };

  return {
    id: DENTIST_CLINIC_PROJECT_ID,
    title: 'Pasien & Dokter Gigi (19 Cuts)',
    topic:
      'Pasien datang santai mau cabut gigi, tapi malah dokternya yang gemetar memegang jarum suntik dan menangis ketakutan hingga harus ditenangkan pasien.',
    folder: 'Comedy Clinic',
    language: 'Indonesian',
    createdAt: now,
    updatedAt: now,
    isBuiltIn: true,
    templateVersion: 3,
    noOnScreenText: true,
    stageTheme: 'dentist_clinic_scared',
    palette: {
      wall: '#b4cbd8',
      floor: '#b0c4d4',
      accent: '#4eaed9',
      skyTop: '#90c8e6',
      skyHorizon: '#cfe4f2',
    },
    signTitle: '',
    signSubtitle: '',
    propIds: [],
    character: PATIENT_HERO_APPEARANCE,
    voiceName: 'Charon',
    voiceStyle: 'cerita komedi deadpan Indonesia dengan ritme santai dan punchline kering',
    rigVersion: 'v2',
    bgmTrackId: 'bgm_warm_story',
    bgmVolume: 0.11,
    sfxVolume: 0.72,
    durationSec: DENTIST_CLINIC_DURATION,
    audioSource: {
      kind: 'blob',
      blob: createDentistClinicFoleyWavBlob(DENTIST_CLINIC_DURATION),
    },
    scenes: DENTIST_CLINIC_SCENES,
    wordTimings: buildWordTimingsFromScenes(DENTIST_CLINIC_SCENES),
    directorOverrides: overrides,
    appPreferences: {
      ...DEFAULT_APP_PREFERENCES,
      showSubtitles: false,
      bloomEnabled: false,
    },
  };
}
