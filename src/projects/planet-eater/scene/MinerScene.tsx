import { OrbitControls } from '@react-three/drei';
import { type ThreeEvent, useFrame } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import type { Group, PointsMaterial } from 'three';
import { PlanetBody } from '../../../shared/three/worlds/PlanetBody';
import { Starfield } from '../../../shared/three/worlds/Starfield';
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
 * the star field and the orbit controls. Remount with a new `key` per game.
 */
export function MinerScene({ game, controls, audio }: Props) {
  const phase = useMinerStore((s) => s.phase);
  const [ctl] = useState(() => new MinerController(game, controls, audio));
  const atmo = useRef<Group>(null);
  const stars = useRef<Group>(null);
  const starMat = useRef<PointsMaterial>(null);
  const R = game.terrain.radius;

  useEffect(
    () => () => {
      ctl.dispose();
    },
    [ctl],
  );

  useFrame((state, dt) => {
    ctl.frame(state, dt, { atmo: atmo.current, stars: stars.current, starMat: starMat.current });
  });

  const onOrbitClick = (e: ThreeEvent<MouseEvent>) => {
    if (useMinerStore.getState().phase !== 'ship' || e.delta > 6) return;
    e.stopPropagation();
    ctl.pickLanding(e.point);
  };

  return (
    <>
      <ambientLight intensity={0.5} />
      <group ref={stars}>
        <Starfield
          seed={game.seed}
          count={2500}
          radius={Math.max(3000, R * 12)}
          size={Math.max(6, R * 0.02)}
          materialRef={starMat}
        />
      </group>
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
