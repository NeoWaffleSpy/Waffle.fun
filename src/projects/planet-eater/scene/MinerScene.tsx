import { OrbitControls } from '@react-three/drei';
import { type ThreeEvent, useFrame } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import type { Group } from 'three';
import { PlanetBody } from '../../../shared/three/worlds/PlanetBody';
import type { MinerAudio } from '../audio';
import type { Game } from '../game/game';
import type { Controls } from '../input';
import { useMinerStore } from '../store';
import { MinerController } from './controller';

interface Props {
  game: Game;
  controls: Controls;
  audio: MinerAudio;
}

/**
 * Thin React shell around MinerController (which owns the three.js objects and
 * the per-frame logic). React only provides the shared PlanetBody halo/clouds,
 * and the orbit controls (the sky is a procedural shader in the controller). Remount with a new `key` per game.
 */
export function MinerScene({ game, controls, audio }: Props) {
  const phase = useMinerStore((s) => s.phase);
  const [ctl] = useState(() => new MinerController(game, controls, audio));
  const atmo = useRef<Group>(null);
  const R = game.terrain.radius;

  // ?debug: expose the controller next to the game (e.g. to jump to night).
  useEffect(() => {
    if (!new URLSearchParams(window.location.search).has('debug')) return;
    const w = window as unknown as { __planetEater?: Record<string, unknown> };
    w.__planetEater = Object.assign(w.__planetEater ?? {}, { ctl });
  }, [ctl]);

  useEffect(
    () => () => {
      ctl.dispose();
    },
    [ctl],
  );

  useFrame((state, dt) => {
    ctl.frame(state, dt, { atmo: atmo.current });
  });

  const onOrbitClick = (e: ThreeEvent<MouseEvent>) => {
    if (useMinerStore.getState().phase !== 'ship' || e.delta > 6) return;
    e.stopPropagation();
    ctl.pickLanding(e.point);
  };

  return (
    <>
      <ambientLight intensity={0.5} />
      <primitive object={ctl.root} />
      <primitive object={ctl.orbit} onClick={onOrbitClick} />
      <group ref={atmo} scale={R}>
        <PlanetBody
          world={game.world}
          showSurface={false}
          detail={48}
          sunDirection={ctl.sunDir}
          spin={0.01}
        />
      </group>
      <OrbitControls
        enabled={phase === 'ship'}
        enablePan={false}
        enableDamping
        minDistance={R * 1.4}
        maxDistance={R * 7}
        target={[0, 0, 0]}
      />
    </>
  );
}
