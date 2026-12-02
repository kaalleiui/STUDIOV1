import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createToonGradient, updateOutlineViewportResolution } from '../three/shaders';
import { buildPropMesh } from '../three/modularProps';
import { ScientistCardRig, ScientistExpression, ScientistPose } from '../three/toonCast';
import { buildPenicillinWorld } from '../three/worldBuilder';
import { buildModularWorld } from '../three/modularWorldBuilder';
import { buildPenicillinBuiltinProject, getCharacterPreset, STAGE_PALETTES } from '../story/assetCatalog';
import { AssetCatalogEntry, CameraPresetId, ShortProject, StageThemeId } from '../story/studioTypes';
import { evaluateCameraForProject } from '../three/cameraMath';

interface AssetPreviewCanvasProps {
  asset: AssetCatalogEntry;
  characterPose?: ScientistPose;
  characterExpression?: ScientistExpression;
  autoSpin?: boolean;
  audioAnalyser?: AnalyserNode | null;
  isAudioPlaying?: boolean;
}

function makePreviewProjectForStage(theme: StageThemeId): ShortProject {
  const base = buildPenicillinBuiltinProject();
  return {
    ...base,
    id: `preview-${theme}`,
    stageTheme: theme,
    palette: STAGE_PALETTES[theme],
    character:
      theme === 'gym'
        ? getCharacterPreset('gym_coach')
        : theme === 'gym_studio'
          ? getCharacterPreset('gym_girl_mc')
          : base.character,
    signTitle:
      theme === 'gym'
        ? 'IRON STUDIO'
        : theme === 'gym_studio'
          ? 'STUDIO YOGA'
          : theme.replace('_', ' ').toUpperCase(),
    signSubtitle:
      theme === 'gym'
        ? 'FITNESS GYM WORLD'
        : theme === 'gym_studio'
          ? 'QUIET STUDIO ROOM'
          : 'MODULAR 3D STAGE',
    propIds:
      theme === 'gym'
        ? ['treadmill', 'weight_bench', 'dumbbell_rack']
        : theme === 'gym_studio'
          ? ['yoga_mat_flat', 'phone_tripod', 'large_wall_mirror']
          : theme === 'cozy_desk'
            ? ['laptop', 'coffee_mug', 'chalkboard']
            : theme === 'city_street'
              ? ['streetlamp', 'laptop']
              : theme === 'ocean_deck'
                ? ['ship_wheel', 'spyglass']
                : theme === 'minimal_stage'
                  ? ['holo_cube']
                  : ['microscope', 'petri_dish', 'dish_stack'],
  };
}

export const AssetPreviewCanvas: React.FC<AssetPreviewCanvasProps> = ({
  asset,
  characterPose = 'inspect',
  characterExpression = 'auto' as unknown as ScientistExpression,
  autoSpin = true,
  audioAnalyser = null,
  isAudioPlaying = false,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const poseRef = useRef(characterPose);
  const exprRef = useRef<ScientistExpression | undefined>(
    (characterExpression as string) === 'auto' ? undefined : characterExpression,
  );
  const autoSpinRef = useRef(autoSpin);
  const analyserRef = useRef<AnalyserNode | null>(audioAnalyser);
  const audioPlayingRef = useRef<boolean>(isAudioPlaying);

  useEffect(() => {
    poseRef.current = characterPose;
  }, [characterPose]);

  useEffect(() => {
    exprRef.current =
      (characterExpression as string) === 'auto' ? undefined : characterExpression;
  }, [characterExpression]);

  useEffect(() => {
    autoSpinRef.current = autoSpin;
  }, [autoSpin]);

  useEffect(() => {
    analyserRef.current = audioAnalyser;
  }, [audioAnalyser]);

  useEffect(() => {
    audioPlayingRef.current = isAudioPlaying;
  }, [isAudioPlaying]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = Math.max(260, container.clientWidth);
    const height = Math.max(240, container.clientHeight);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0f131d');

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 60);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;

    const hemi = new THREE.HemisphereLight(0xbbe0ff, 0x262238, 0.85);
    const key = new THREE.DirectionalLight(0xfff0d4, 2.2);
    key.position.set(3, 5, 4);
    const rim = new THREE.PointLight(0x34d399, 2.5, 10);
    rim.position.set(-2.5, 2.2, -2);
    scene.add(hemi, key, rim);

    const toonGrad = createToonGradient([115, 190, 255]);
    updateOutlineViewportResolution(width, height);
    const disposables: { dispose: () => void }[] = [toonGrad];
    let onFrame: (t: number) => void = () => {};

    if (asset.category === 'stages' && asset.stageThemeId) {
      scene.fog = new THREE.Fog('#141c2e', 8, 28);
      const previewProj = makePreviewProjectForStage(asset.stageThemeId);
      const world =
        asset.stageThemeId === 'penicillin_lab'
          ? buildPenicillinWorld(scene, true)
          : buildModularWorld(scene, true, previewProj);
      const stageRadius = asset.stageThemeId === 'gym' ? 5.1 : 3.8;
      camera.position.set(stageRadius * 0.65, asset.stageThemeId === 'gym' ? 2.55 : 2.1, stageRadius);
      controls.target.set(0, 1.25, asset.stageThemeId === 'gym' ? -0.9 : -0.4);
      controls.update();
      disposables.push(world);
      onFrame = (t) => {
        if (autoSpinRef.current) {
          const ang = t * 0.35;
          camera.position.set(
            Math.sin(ang) * stageRadius,
            asset.stageThemeId === 'gym' ? 2.5 : 2.1,
            Math.cos(ang) * stageRadius,
          );
          camera.lookAt(0, 1.25, asset.stageThemeId === 'gym' ? -0.9 : -0.35);
        }
        world.updateAtTime(t % 6, 1, (t % 6) / 6, 'london_day', camera.position, false);
      };
    } else if (asset.category === 'props' && asset.propId) {
      const plinth = new THREE.Mesh(
        new THREE.CylinderGeometry(0.68, 0.76, 0.1, 28),
        new THREE.MeshToonMaterial({ color: '#1e293b', gradientMap: toonGrad }),
      );
      plinth.position.y = -0.05;
      scene.add(plinth);
      disposables.push(plinth.geometry, plinth.material);

      const built = buildPropMesh(asset.propId, toonGrad);
      scene.add(built.group);
      disposables.push(...built.disposables);

      // Center camera on prop bounding box
      const box = new THREE.Box3().setFromObject(built.group);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const dist = Math.max(1.25, Math.max(size.x, size.y, size.z) * 2.15);
      camera.position.set(dist * 0.72, center.y + dist * 0.45, dist * 0.85);
      controls.target.copy(center);
      controls.update();

      onFrame = (t) => {
        built.update?.(t);
        if (autoSpinRef.current) {
          built.group.rotation.y = t * 0.65;
        }
      };
    } else if (
      (asset.category === 'characters' && asset.characterPreset) ||
      (asset.category === 'animations' && asset.animationSet)
    ) {
      const charPreset =
        asset.category === 'animations' && asset.animationSet
          ? getCharacterPreset(asset.animationSet.characterPresetId)
          : asset.characterPreset!;

      const floor = new THREE.Mesh(
        new THREE.CylinderGeometry(0.95, 1.05, 0.08, 32),
        new THREE.MeshToonMaterial({ color: '#404754', gradientMap: toonGrad }),
      );
      floor.position.y = -0.04;
      scene.add(floor);
      disposables.push(floor.geometry, floor.material);

      const rig = new ScientistCardRig(charPreset);
      scene.add(rig.group);
      disposables.push(rig);

      const initPose =
        asset.category === 'animations' && asset.animationSet
          ? asset.animationSet.pose
          : poseRef.current;
      if (initPose === 'bench_press' || initPose === 'deadlift') {
        camera.position.set(1.85, 1.32, 2.35);
        controls.target.set(0, 0.85, -0.18);
      } else {
        camera.position.set(0, 1.25, 2.85);
        controls.target.set(0, 1.08, 0);
      }
      controls.update();

      onFrame = (t) => {
        const pose =
          asset.category === 'animations' && asset.animationSet
            ? asset.animationSet.pose
            : poseRef.current;
        const autoExpr: ScientistExpression =
          pose === 'drop_jaw' || pose === 'phone_check'
            ? 'shocked'
            : pose === 'point_up'
              ? 'eureka'
              : pose === 'present'
                ? 'proud'
                : pose === 'scratch' || pose === 'look_around'
                  ? 'thinking'
                  : pose === 'lift' || pose === 'bench_press' || pose === 'deadlift'
                    ? 'strained'
                    : pose === 'punch'
                      ? 'hyped'
                      : pose === 'yoga_bend' || pose === 'sneak_photo'
                        ? 'focused'
                        : 'happy';
        const expression: ScientistExpression =
          asset.category === 'animations' && asset.animationSet
            ? asset.animationSet.expression
            : exprRef.current ?? autoExpr;

        const prop =
          asset.category === 'animations' && asset.animationSet
            ? asset.animationSet.heldProp
            : pose === 'phone_check' || pose === 'sneak_photo'
              ? 'smartphone'
              : pose === 'bench_press' || pose === 'deadlift'
                ? 'barbell'
                : pose === 'inspect'
                  ? charPreset.id.startsWith('gym_')
                    ? 'dumbbell'
                    : 'magnifier'
                  : pose === 'lift'
                    ? 'dumbbell'
                    : pose === 'present'
                      ? charPreset.id.startsWith('gym_')
                        ? 'dumbbell'
                        : 'penicillin'
                      : 'none';

        const walkPhase =
          pose === 'rush' || pose === 'cardio_run' || pose === 'flee_run'
            ? t * 8.4
            : pose === 'walk'
              ? t * 5.2
              : pose === 'lift' || pose === 'punch'
                ? t * 4.8
                : pose === 'bench_press' || pose === 'deadlift'
                  ? t * 3.8
                  : pose === 'stretch' || pose === 'yoga_bend' || pose === 'look_around'
                    ? t * 2.4
                    : 0;

        rig.update(
          {
            expression,
            pose,
            blink: Math.sin(t * 2.2) > 0.96,
            hat: charPreset.headgear !== 'none',
            prop,
            walkPhase,
            headTilt: Math.sin(t * 2) * 0.05,
            talkPulse: Math.sin(t * 10) * 0.5 + 0.5,
            facingYaw: autoSpinRef.current ? t * 0.85 : 0.25,
            squashY:
              expression === 'strained'
                ? 0.97 + Math.abs(Math.sin(t * 5)) * 0.04
                : 1,
            torsoLean: 0,
            appearance: charPreset,
            eyeLookX: pose === 'look_around' ? Math.sin(t * 4.8) : 0,
          },
          camera.position,
        );
      };
    } else if (asset.category === 'cameras' && asset.cameraPresetId) {
      const floor = new THREE.Mesh(
        new THREE.GridHelper(6, 12, '#334155', '#1e293b').geometry,
        new THREE.LineBasicMaterial({ color: '#334155' }),
      );
      scene.add(floor);
      const subject = new THREE.Mesh(
        new THREE.BoxGeometry(0.65, 1.35, 0.45),
        new THREE.MeshToonMaterial({ color: '#10b981', gradientMap: toonGrad }),
      );
      subject.position.y = 0.675;
      scene.add(subject);

      const camViz = new THREE.Mesh(
        new THREE.ConeGeometry(0.24, 0.48, 4),
        new THREE.MeshBasicMaterial({ color: '#f59e0b', wireframe: true }),
      );
      camViz.rotation.x = Math.PI / 2;
      scene.add(camViz);

      disposables.push(subject.geometry, subject.material, camViz.geometry, camViz.material);
      camera.position.set(3.2, 2.8, 4.4);
      controls.target.set(0, 1.0, 0);
      controls.update();

      const mockProject = {
        stageTheme: 'minimal_stage',
        scenes: [
          {
            id: 1,
            title: asset.name,
            start: 0,
            end: 4,
            phrase: '',
            cameraMove: asset.name,
            mathFormula: asset.formula ?? '',
            lightPreset: 'london_day' as const,
            lightingLabel: '',
            cameraPreset: asset.cameraPresetId as CameraPresetId,
          },
        ],
      };
      onFrame = (t) => {
        const ev = evaluateCameraForProject(mockProject, t % 4);
        camViz.position.copy(ev.pos);
        camViz.lookAt(ev.target);
        camViz.rotateX(Math.PI / 2);
      };
    } else if (asset.category === 'audio' && asset.audioAsset) {
      const isSfx = asset.audioAsset.kind === 'sfx';
      const isWarm =
        asset.audioAsset.bgmId === 'bgm_warm_story' || asset.audioAsset.sfxId === 'sfx_gasp_chime';
      const primaryHex = isSfx ? '#f59e0b' : isWarm ? '#10b981' : '#f43f5e';
      const accentHex = isSfx ? '#fb7185' : isWarm ? '#38bdf8' : '#a855f7';

      const floor = new THREE.Mesh(
        new THREE.CylinderGeometry(1.75, 1.85, 0.08, 40),
        new THREE.MeshToonMaterial({ color: '#151924', gradientMap: toonGrad }),
      );
      floor.position.y = -0.04;
      scene.add(floor);
      disposables.push(floor.geometry, floor.material);

      const ringGeo = new THREE.TorusGeometry(1.42, 0.025, 10, 64);
      const ringMat = new THREE.MeshBasicMaterial({ color: primaryHex });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.02;
      scene.add(ring);
      disposables.push(ringGeo, ringMat);

      const coreGeo = new THREE.IcosahedronGeometry(0.34, 1);
      const coreMat = new THREE.MeshToonMaterial({
        color: accentHex,
        emissive: primaryHex,
        emissiveIntensity: 0.45,
        gradientMap: toonGrad,
      });
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.position.y = 0.9;
      scene.add(core);
      disposables.push(coreGeo, coreMat);

      const barCount = 24;
      const barGeo = new THREE.BoxGeometry(0.11, 1, 0.11);
      const barMat = new THREE.MeshToonMaterial({
        color: primaryHex,
        emissive: primaryHex,
        emissiveIntensity: 0.25,
        gradientMap: toonGrad,
      });
      disposables.push(barGeo, barMat);

      const bars: THREE.Mesh[] = [];
      const radius = 1.15;
      for (let i = 0; i < barCount; i++) {
        const ang = (i / barCount) * Math.PI * 2;
        const bar = new THREE.Mesh(barGeo, barMat);
        bar.position.set(Math.cos(ang) * radius, 0.18, Math.sin(ang) * radius);
        bar.rotation.y = -ang;
        scene.add(bar);
        bars.push(bar);
      }

      camera.position.set(0, 1.95, 3.35);
      controls.target.set(0, 0.72, 0);
      controls.update();

      const freqData = new Uint8Array(64);
      onFrame = (t) => {
        const analyser = analyserRef.current;
        const activePlay = audioPlayingRef.current && Boolean(analyser);
        if (activePlay && analyser) {
          analyser.getByteFrequencyData(freqData);
        }

        let avgEnergy = 0;
        for (let i = 0; i < barCount; i++) {
          let level: number;
          if (activePlay) {
            const bin = freqData[Math.min(freqData.length - 1, Math.floor((i / barCount) * 44))] ?? 0;
            level = 0.16 + (bin / 255) * 1.45;
          } else {
            // Subtle calm waveform preview when idle
            const phase = t * (isSfx ? 4.2 : 2.6) + i * 0.48;
            level = 0.18 + Math.max(0, Math.sin(phase) * 0.5 + 0.5) * 0.34;
          }
          avgEnergy += level;
          const b = bars[i];
          b.scale.y = level;
          b.position.y = level * 0.5;
        }
        avgEnergy /= barCount;

        core.rotation.y = t * 0.9;
        core.rotation.x = Math.sin(t * 0.7) * 0.3;
        const pulseScale = 0.85 + avgEnergy * 0.45;
        core.scale.setScalar(pulseScale);
        ring.scale.setScalar(0.95 + avgEnergy * 0.16);

        if (autoSpinRef.current) {
          const ang = t * 0.42;
          camera.position.set(Math.sin(ang) * 3.35, 1.95, Math.cos(ang) * 3.35);
          camera.lookAt(0, 0.72, 0);
        }
      };
    }

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = Math.max(260, container.clientWidth);
      const h = Math.max(240, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      updateOutlineViewportResolution(w, h);
    });
    ro.observe(container);

    let rafId = 0;
    const t0 = performance.now();
    let disposed = false;

    const loop = () => {
      if (disposed) return;
      const elapsed = (performance.now() - t0) / 1000;
      onFrame(elapsed);
      controls.update();
      renderer.render(scene, camera);
      rafId = requestAnimationFrame(loop);
    };
    loop();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.dispose();
      disposables.forEach((d) => {
        if (!(d as { userData?: { isSharedResource?: boolean } }).userData?.isSharedResource) {
          d.dispose();
        }
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [asset]);

  return <div ref={mountRef} className="h-full w-full" />;
};
