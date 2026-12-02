import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  Quality,
} from 'mediabunny';
import { evaluateCameraForProject, getBeatAtTime } from '../three/cameraMath';
import { buildPenicillinWorld } from '../three/worldBuilder';
import { buildModularWorld } from '../three/modularWorldBuilder';
import { updateOutlineViewportResolution } from '../three/shaders';
import { WordTiming } from '../story/penicillinData';
import {
  DEFAULT_SUBTITLE_PREFERENCES,
  DirectorOverrides,
  SubtitlePreferences,
} from '../story/directorStore';
import { ActiveSubtitleCue, getActiveSubtitleCue, SubtitleToken } from '../story/subtitleUtils';
import { ShortProject } from '../story/studioTypes';
import { scheduleOfflineAudioTrack } from '../audio/sfxStingers';

export type ExportResolution = '720p' | '1080p';

export interface ExportMp4Options {
  project: ShortProject;
  resolution: ExportResolution;
  fps?: number;
  showSubtitles: boolean;
  bloomEnabled: boolean;
  bloomStrength: number;
  includeAudio: boolean;
  directorOverrides: DirectorOverrides;
  signal?: AbortSignal;
  onProgress?: (progress: {
    phase: 'audio' | 'rendering' | 'finalizing';
    ratio: number;
    label: string;
  }) => void;
}

export interface ExportMp4Result {
  blob: Blob;
  filename: string;
  mimeType: string;
  durationSec: number;
  width: number;
  height: number;
  codecLabel: string;
}

const _lookMat = new THREE.Matrix4();
const _targetQuat = new THREE.Quaternion();
const _rollQuat = new THREE.Quaternion();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _upVec = new THREE.Vector3(0, 1, 0);

function slugifyFilename(input: string): string {
  const slug = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'studio-short';
}

function findWordAtTime(timings: WordTiming[], t: number): WordTiming | null {
  for (let i = 0; i < timings.length; i++) {
    const w = timings[i];
    if (t >= w.start && t < w.end) return w;
  }
  return null;
}

async function renderMixedAudioBuffer(project: ShortProject): Promise<AudioBuffer> {
  const durationSec = project.durationSec;
  const sampleRate = 48000;
  const totalSamples = Math.ceil(durationSec * sampleRate);
  const offline = new OfflineAudioContext(2, totalSamples, sampleRate);

  const comp = offline.createDynamicsCompressor();
  comp.threshold.value = -9;
  comp.knee.value = 12;
  comp.ratio.value = 4;
  comp.attack.value = 0.005;
  comp.release.value = 0.2;
  comp.connect(offline.destination);

  let arrayBuf: ArrayBuffer;
  if (project.audioSource.kind === 'blob') {
    arrayBuf = await project.audioSource.blob.arrayBuffer();
  } else {
    const response = await fetch(project.audioSource.url);
    if (!response.ok) {
      throw new Error(`Failed to load voiceover audio (${response.status})`);
    }
    arrayBuf = await response.arrayBuffer();
  }

  const decoded = await offline.decodeAudioData(arrayBuf);
  const voiceSrc = offline.createBufferSource();
  voiceSrc.buffer = decoded;
  voiceSrc.connect(comp);
  voiceSrc.start(0);

  scheduleOfflineAudioTrack(
    offline,
    project.scenes,
    project.bgmTrackId ?? 'none',
    project.bgmVolume ?? 0.28,
    project.sfxVolume ?? 0.78,
    project.stageTheme === 'penicillin_lab',
    durationSec,
    comp,
  );

  return offline.startRendering();
}

function drawCompositeOverlays(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  t: number,
  flashOpacity: number,
  activeCue: ActiveSubtitleCue | null,
  showSubtitles: boolean,
  subStyle: SubtitlePreferences,
) {
  const scrimH = height * 0.22;
  const grad = ctx.createLinearGradient(0, height - scrimH, 0, height);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.45)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, height - scrimH, width, scrimH);

  if (flashOpacity > 0.01) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, flashOpacity);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (showSubtitles && activeCue && activeCue.tokens.length > 0) {
    const elapsed = Math.max(0, t - activeCue.start);
    let popScale = 1;
    let offsetY = 0;
    let alpha = 1;
    if (subStyle.popAnimation) {
      if (elapsed < 0.066) {
        const p = elapsed / 0.066;
        popScale = 0.86 + (1.06 - 0.86) * p;
        offsetY = (4 - 5 * p) * (height / 680);
        alpha = 0.75 + 0.25 * p;
      } else if (elapsed < 0.11) {
        const p = (elapsed - 0.066) / 0.044;
        popScale = 1.06 + (1.0 - 1.06) * p;
        offsetY = (-1 + 1 * p) * (height / 680);
      }
    }

    const modeFactor =
      subStyle.displayMode === 'sentence'
        ? 0.036
        : subStyle.displayMode === 'phrase_4'
          ? 0.041
          : subStyle.displayMode === 'phrase_2'
            ? 0.045
            : activeCue.hasEmphasis
              ? 0.056
              : 0.049;
    const fontPx = Math.round(height * modeFactor * subStyle.fontScale);
    const lineHeight = fontPx * 1.15;
    const strokePx = Math.round((subStyle.outlineWidth / 7) * fontPx * 0.24);

    ctx.save();
    ctx.font = `800 ${fontPx}px "Bricolage Grotesque", "Plus Jakarta Sans", system-ui, sans-serif`;

    // Wrap tokens cleanly within 86% of canvas width
    const maxLineW = width * 0.86;
    const spaceW = ctx.measureText(' ').width * 1.1;
    const lines: { tokens: SubtitleToken[]; width: number }[] = [];
    let curTokens: SubtitleToken[] = [];
    let curW = 0;

    for (const tk of activeCue.tokens) {
      const tw = ctx.measureText(tk.text).width;
      const added = curTokens.length === 0 ? tw : spaceW + tw;
      if (curTokens.length > 0 && curW + added > maxLineW) {
        lines.push({ tokens: curTokens, width: curW });
        curTokens = [tk];
        curW = tw;
      } else {
        curTokens.push(tk);
        curW += added;
      }
    }
    if (curTokens.length > 0) {
      lines.push({ tokens: curTokens, width: curW });
    }

    const blockW = Math.max(...lines.map((l) => l.width), 0);
    const blockH = lines.length * lineHeight;
    const centerX = width * 0.5;
    const bottomAnchorY = height * (1 - subStyle.bottomPct / 100);
    const centerY = bottomAnchorY - blockH * 0.45 + offsetY;

    ctx.globalAlpha = alpha;
    ctx.translate(centerX, centerY);
    ctx.scale(popScale, popScale);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;

    if (subStyle.backdropOpacity > 0.01) {
      const padX = fontPx * 0.42;
      const padY = fontPx * 0.24;
      const rx = -blockW * 0.5 - padX;
      const ry = -blockH * 0.5 - padY;
      const rw = blockW + padX * 2;
      const rh = blockH + padY * 2;
      const rad = Math.min(height * 0.016, rh * 0.35);
      ctx.fillStyle = `rgba(9, 9, 11, ${subStyle.backdropOpacity})`;
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rh, rad);
      ctx.fill();
    }

    lines.forEach((line, lIdx) => {
      const y = -blockH * 0.5 + (lIdx + 0.5) * lineHeight;
      let cursorX = -line.width * 0.5;
      line.tokens.forEach((tk, tIdx) => {
        if (tIdx > 0) cursorX += spaceW;
        const tw = ctx.measureText(tk.text).width;

        if (strokePx > 0) {
          ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
          ctx.shadowBlur = Math.round(height * 0.014);
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = Math.round(height * 0.006);
          ctx.strokeStyle = subStyle.outlineColor;
          ctx.lineWidth = strokePx;
          ctx.strokeText(tk.text, cursorX, y);
        }

        ctx.shadowBlur = strokePx > 0 ? 0 : Math.round(height * 0.01);
        ctx.shadowOffsetY = Math.round(height * 0.004);
        ctx.shadowColor = strokePx > 0 ? subStyle.outlineColor : 'rgba(0,0,0,0.75)';
        ctx.fillStyle = tk.emphasis ? subStyle.emphasisColor : subStyle.textColor;
        ctx.fillText(tk.text, cursorX, y);

        cursorX += tw;
      });
    });

    ctx.restore();
  }
}

export async function exportShortAsMp4(options: ExportMp4Options): Promise<ExportMp4Result> {
  const {
    project,
    resolution,
    fps = 30,
    showSubtitles,
    bloomEnabled,
    bloomStrength,
    includeAudio,
    directorOverrides,
    signal,
    onProgress,
  } = options;

  const totalDuration = project.durationSec;
  const width = resolution === '1080p' ? 1080 : 720;
  const height = resolution === '1080p' ? 1920 : 1280;
  const dt = 1 / fps;
  const totalFrames = Math.ceil(totalDuration * fps);

  if (typeof document !== 'undefined' && 'fonts' in document) {
    await document.fonts.ready;
  }
  if (signal?.aborted) {
    throw new DOMException('Export cancelled', 'AbortError');
  }

  let audioBuffer: AudioBuffer | null = null;
  if (includeAudio) {
    onProgress?.({
      phase: 'audio',
      ratio: 0.04,
      label: 'Mixing voiceover, dramatic BGM & SFX...',
    });
    audioBuffer = await renderMixedAudioBuffer(project);
  }

  if (signal?.aborted) {
    throw new DOMException('Export cancelled', 'AbortError');
  }

  const bitrate = resolution === '1080p' ? 8_000_000 : 4_800_000;
  const videoQuality = new Quality({ bitrate });

  const videoCodec = await getFirstEncodableVideoCodec(['avc', 'vp9', 'av1'], {
    width,
    height,
    quality: videoQuality,
  });

  if (!videoCodec) {
    throw new Error(
      'WebCodecs video encoding is not supported in this browser. Please use Chrome, Edge, or Safari.',
    );
  }

  const audioCodec = audioBuffer
    ? await getFirstEncodableAudioCodec(['aac', 'opus'], {
        numberOfChannels: 2,
        sampleRate: audioBuffer.sampleRate,
        quality: QUALITY_HIGH,
      })
    : null;

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    preserveDrawingBuffer: true,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#adc9e3', 7.5, 25);

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTexture;
  scene.environmentIntensity = 0.24;
  pmremGenerator.dispose();

  const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 60);
  updateOutlineViewportResolution(width, height);
  const world =
    project.stageTheme === 'penicillin_lab'
      ? buildPenicillinWorld(scene, false, project.rigVersion ?? 'v2', project.propIds)
      : buildModularWorld(scene, false, project);

  let composer: EffectComposer | null = null;
  let bloomPass: UnrealBloomPass | null = null;
  if (bloomEnabled) {
    composer = new EffectComposer(renderer);
    composer.setSize(width, height);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.floor(width / 2), Math.floor(height / 2)),
      0.46,
      0.52,
      0.92,
    );
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  }

  renderer.compile(scene, camera);

  const compCanvas = document.createElement('canvas');
  compCanvas.width = width;
  compCanvas.height = height;
  const compCtx = compCanvas.getContext('2d');
  if (!compCtx) {
    world.dispose();
    envTexture.dispose();
    composer?.dispose();
    renderer.dispose();
    throw new Error('Could not initialize 2D composite canvas for export.');
  }

  const target = new BufferTarget();
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target,
  });

  const videoSource = new CanvasSource(compCanvas, {
    codec: videoCodec,
    quality: videoQuality,
    keyFrameInterval: 1,
  });
  output.addVideoTrack(videoSource, { frameRate: fps });

  let audioSource: AudioBufferSource | null = null;
  if (audioBuffer && audioCodec) {
    audioSource = new AudioBufferSource({
      codec: audioCodec,
      quality: QUALITY_HIGH,
    });
    output.addAudioTrack(audioSource);
  }

  const dampedPos = new THREE.Vector3();
  const dampedTarget = new THREE.Vector3();
  let dampedFov = 44;
  let dampedRoll = 0;
  let initializedCam = false;
  let lastSceneId = -1;
  let lastPunchSnapKey = '';
  const lastBeatId = project.scenes[project.scenes.length - 1]?.id ?? -1;

  try {
    await output.start();

    const audioTask =
      audioSource && audioBuffer
        ? audioSource.add(audioBuffer).then(() => {
            audioSource?.close();
          })
        : Promise.resolve();

    const videoTask = (async () => {
      for (let i = 0; i < totalFrames; i++) {
        if (signal?.aborted) {
          throw new DOMException('Export cancelled', 'AbortError');
        }

        const t = Math.min(totalDuration, i * dt);
        const frameDur = i === totalFrames - 1 ? Math.max(dt, totalDuration - t + dt) : dt;
        const baseScene = getBeatAtTime(project.scenes, t);
        const u = Math.max(
          0,
          Math.min(1, (t - baseScene.start) / Math.max(0.01, baseScene.end - baseScene.start)),
        );
        const activeWord = findWordAtTime(project.wordTimings, t);

        world.updateAtTime(
          t,
          baseScene.id,
          u,
          baseScene.lightPreset,
          camera.position,
          Boolean(activeWord),
          directorOverrides,
          baseScene.visualStage,
        );

        const activeBoxes = world.getActiveBoxesForScene(baseScene.id, baseScene.visualStage);
        const focusCtx = world.getFocusContext?.(baseScene.id, baseScene.visualStage);
        const camEval = evaluateCameraForProject(
          project,
          t,
          directorOverrides,
          activeBoxes,
          focusCtx,
        );

        const isCut = camEval.scene.id !== lastSceneId;
        const punchSnapped = Boolean(
          camEval.punchSnapKey && camEval.punchSnapKey !== lastPunchSnapKey,
        );
        if (!initializedCam || isCut || camEval.hardSnap || punchSnapped) {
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

        world.syncBillboardsToCamera?.(camera.position);

        if (composer && bloomEnabled) {
          if (bloomPass) {
            bloomPass.strength =
              camEval.scene.id === lastBeatId ? Math.min(2.0, bloomStrength * 1.3) : bloomStrength;
          }
          composer.render();
        } else {
          renderer.render(scene, camera);
        }

        compCtx.clearRect(0, 0, width, height);
        compCtx.drawImage(renderer.domElement, 0, 0, width, height);

        const sinceSceneStart = t - baseScene.start;
        const flashOpacity =
          baseScene.flashOnEnter && sinceSceneStart >= 0 && sinceSceneStart < 0.2
            ? Math.max(0, 1 - sinceSceneStart / 0.2) * 0.85
            : 0;

        const subStyle = project.appPreferences.subtitleStyle ?? DEFAULT_SUBTITLE_PREFERENCES;
        const activeCue = showSubtitles
          ? getActiveSubtitleCue(
              project.scenes,
              project.wordTimings,
              t,
              subStyle.displayMode,
              subStyle.caseMode,
              false,
            )
          : null;

        drawCompositeOverlays(
          compCtx,
          width,
          height,
          t,
          flashOpacity,
          activeCue,
          showSubtitles,
          subStyle,
        );

        await videoSource.add(t, frameDur);

        if (i % 6 === 0 || i === totalFrames - 1) {
          const ratio = 0.08 + ((i + 1) / totalFrames) * 0.86;
          onProgress?.({
            phase: 'rendering',
            ratio,
            label: `Rendering frame ${i + 1} / ${totalFrames} (${baseScene.title})`,
          });
          await new Promise((r) => setTimeout(r, 0));
        }
      }
      videoSource.close();
    })();

    await Promise.all([audioTask, videoTask]);

    if (signal?.aborted) {
      throw new DOMException('Export cancelled', 'AbortError');
    }

    onProgress?.({
      phase: 'finalizing',
      ratio: 0.96,
      label: 'Finalizing fast-start MP4 container...',
    });

    await output.finalize();

    const buffer = target.buffer;
    if (!buffer) {
      throw new Error('MP4 muxer did not produce output bytes.');
    }

    const mimeType = 'video/mp4';
    const blob = new Blob([buffer], { type: mimeType });
    const codecLabel = audioCodec ? `${videoCodec.toUpperCase()} + ${audioCodec.toUpperCase()}` : videoCodec.toUpperCase();

    return {
      blob,
      filename: `${slugifyFilename(project.title)}-9x16-${resolution}.mp4`,
      mimeType,
      durationSec: totalDuration,
      width,
      height,
      codecLabel,
    };
  } catch (err) {
    if (output.state === 'started' || output.state === 'pending') {
      await output.cancel().catch(() => {});
    }
    throw err;
  } finally {
    world.dispose();
    envTexture.dispose();
    composer?.dispose();
    renderer.dispose();
  }
}
