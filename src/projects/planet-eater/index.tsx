import { useThree } from '@react-three/fiber';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SceneCanvas } from '../../shared/three/SceneCanvas';
import { bakeHeights } from '../../shared/three/worlds/bakeHeights';
import { MinerAudio } from './audio';
import { SIZES } from './game/config';
import { Game, minerWorld } from './game/game';
import { loadGame, type SaveGame, saveGame } from './game/save';
import { Controls } from './input';
import { MinerScene } from './scene/MinerScene';
import { useMinerStore } from './store';
import { Hud } from './ui/Hud';
import { ShipPanel } from './ui/ShipPanel';
import { Title } from './ui/Title';
import './miner.css';

const MOUSE_SENSITIVITY = 0.0022;

/** Request pointer lock; some embeds (iframes, previews) refuse it: fail quietly. */
function lockPointer(el: HTMLCanvasElement | null): void {
  if (!el) return;
  try {
    const res = el.requestPointerLock() as unknown;
    if (res instanceof Promise) res.catch(() => undefined);
  } catch {
    /* not allowed here: the "click to play" prompt stays up */
  }
}

/** Bakes the planet's heights on the GPU (needs the renderer), then starts the game. */
function Bootstrap({ save, onReady }: { save: SaveGame | null; onReady: (g: Game) => void }) {
  const gl = useThree((s) => s.gl);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // Let the "surveyingâ€¦" screen paint before the (blocking) bake.
    const id = window.setTimeout(() => {
      const { newGame } = useMinerStore.getState();
      const seed = save?.seed ?? newGame.seed;
      const size = save?.size ?? newGame.size;
      const base = bakeHeights(gl, minerWorld(seed), SIZES[size].baseIntervals);
      onReady(new Game(seed, size, base, save));
    }, 50);
    return () => {
      window.clearTimeout(id);
    };
  }, [gl, save, onReady]);
  return null;
}

export default function PlanetEater() {
  const phase = useMinerStore((s) => s.phase);
  const loadSave = useMinerStore((s) => s.loadSave);
  const [game, setGame] = useState<Game | null>(null);
  const [save, setSave] = useState<SaveGame | null | undefined>(undefined);
  const controls = useMemo(() => new Controls(), []);
  const audio = useMemo(() => new MinerAudio(), []);
  const wrap = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);
  useEffect(() => {
    gameRef.current = game;
    // Opt-in inspection hook: ?debug in the URL (used for testing without pointer lock).
    if (game && new URLSearchParams(window.location.search).has('debug')) {
      const w = window as unknown as { __planetEater?: Record<string, unknown> };
      w.__planetEater = Object.assign(w.__planetEater ?? {}, {
        game,
        store: useMinerStore,
        controls,
      });
    }
  }, [game, controls]);

  // Find an existing save; pick a random seed for "new planet".
  useEffect(() => {
    const s = useMinerStore.getState();
    s.setPhase('title');
    s.setNewGame({ seed: Math.floor(Math.random() * 1_000_000) });
    void loadGame().then(setSave);
  }, []);

  const persist = useCallback(async () => {
    const g = gameRef.current;
    if (!g) return;
    try {
      await saveGame(g.toSave());
    } catch {
      useMinerStore.getState().showToast('Save failed (storage blocked?)');
    }
  }, []);

  const canvas = () => wrap.current?.querySelector('canvas') ?? null;

  const start = (fromSave: boolean) => {
    audio.ensure();
    setGame(null);
    useMinerStore.getState().setLoadSave(fromSave);
    useMinerStore.getState().setLandingPicked(false);
    useMinerStore.getState().setPhase('loading');
  };

  const onReady = useCallback((g: Game) => {
    setGame(g);
    const s = useMinerStore.getState();
    s.setHud({ credits: g.economy.credits, eaten: g.eaten, tool: g.tool });
    s.setPhase('ship');
    void saveGame(g.toSave());
  }, []);

  const beamDown = () => {
    audio.ensure();
    // Pointer lock must be requested inside the click.
    lockPointer(canvas());
    useMinerStore.getState().setPhase('down');
  };

  const beamUp = useCallback(() => {
    document.exitPointerLock();
    controls.clear();
    useMinerStore.getState().setPhase('up');
    void persist();
  }, [controls, persist]);

  // ---- input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const s = useMinerStore.getState();
      const g = gameRef.current;
      if (s.phase !== 'surface' || !g) return;
      audio.ensure();
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code))
        e.preventDefault();
      controls.keyDown(e.code);
      if (e.code === 'Digit1' && g.selectTool('pickaxe')) s.setHud({ tool: 'pickaxe' });
      if (e.code === 'Digit2') {
        if (g.selectTool('drill')) s.setHud({ tool: 'drill' });
        else s.showToast('Buy a drill on the ship first');
      }
      if (e.code === 'KeyB' && !e.repeat) beamUp();
      if (e.code === 'KeyF' && !e.repeat) g.toggleLamp(s.hud.lamp);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      controls.keyUp(e.code);
    };
    const onMove = (e: MouseEvent) => {
      if (!useMinerStore.getState().locked) return;
      controls.lookDX += e.movementX * MOUSE_SENSITIVITY;
      controls.lookDY += e.movementY * MOUSE_SENSITIVITY;
    };
    const onDown = (e: MouseEvent) => {
      if (e.button === 0 && useMinerStore.getState().locked) controls.mouseDown = true;
    };
    const onUp = (e: MouseEvent) => {
      if (e.button === 0) controls.mouseDown = false;
    };
    const onLock = () => {
      const locked =
        document.pointerLockElement !== null && document.pointerLockElement === canvas();
      useMinerStore.getState().setLocked(locked);
      if (!locked) controls.clear();
    };
    const onHide = () => {
      if (document.hidden) void persist();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('blur', controls.clear.bind(controls));
    document.addEventListener('pointerlockchange', onLock);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      document.removeEventListener('pointerlockchange', onLock);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [audio, controls, beamUp, persist]);

  // Autosave every 30 s while playing; save + release everything on exit.
  useEffect(() => {
    const id = window.setInterval(() => {
      const p = useMinerStore.getState().phase;
      if (p === 'surface' || p === 'ship') void persist();
    }, 30_000);
    return () => {
      window.clearInterval(id);
      void persist();
      audio.dispose();
      if (document.pointerLockElement) document.exitPointerLock();
    };
  }, [audio, persist]);

  const onCanvasClick = () => {
    const s = useMinerStore.getState();
    if (s.phase === 'surface' && !s.locked) {
      audio.ensure();
      lockPointer(canvas());
    }
  };

  const playing = phase !== 'title';
  const bump = () => {
    useMinerStore.getState().bump();
    void persist();
  };

  return (
    <div className="miner" ref={wrap}>
      {playing && (
        <div className="miner__canvas" onClick={onCanvasClick}>
          <SceneCanvas
            frameloop="always"
            camera={{ fov: 70, near: 0.05, far: 5000, position: [0, 0, 2000] }}
          >
            {phase === 'loading' && !game && (
              <Bootstrap save={loadSave ? (save ?? null) : null} onReady={onReady} />
            )}
            {game && (
              <MinerScene
                key={`${String(game.seed)}-${game.size}`}
                game={game}
                controls={controls}
                audio={audio}
              />
            )}
          </SceneCanvas>
        </div>
      )}

      {phase === 'title' && (
        <Title
          save={save}
          onNew={() => {
            start(false);
          }}
          onContinue={() => {
            start(true);
          }}
        />
      )}

      {phase === 'loading' && (
        <div className="pe-overlay pe-loading" role="status">
          <p>Surveying planetâ€¦</p>
        </div>
      )}

      {(phase === 'down' || phase === 'up') && <div className="pe-flash" aria-hidden="true" />}

      {phase === 'ship' && game && (
        <ShipPanel
          game={game}
          onBeamDown={beamDown}
          onSaveQuit={() => {
            void persist().then(() => loadGame().then(setSave));
            setGame(null);
            useMinerStore.getState().setPhase('title');
          }}
          onSold={() => {
            audio.sell();
            bump();
          }}
          onBought={bump}
          onToggleMute={() => {
            const m = !useMinerStore.getState().muted;
            useMinerStore.getState().setMuted(m);
            audio.setMuted(m);
          }}
        />
      )}

      {phase === 'surface' && game && <Hud drillOwned={game.economy.upgrades.drill > 0} />}
    </div>
  );
}
