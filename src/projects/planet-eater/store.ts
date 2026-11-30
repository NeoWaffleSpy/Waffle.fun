import { create } from 'zustand';
import type { PlanetSize } from './game/config';
import type { ToolId } from './game/economy';

/** title → loading → ship ⇄ (down → surface → up) */
export type Phase = 'title' | 'loading' | 'ship' | 'down' | 'surface' | 'up';

export interface Hud {
  credits: number;
  cargoValue: number;
  tool: ToolId;
  eaten: number;
  /** Metres below the original surface at the player's feet. */
  depth: number;
  /** Headlamp currently lit. */
  lamp: boolean;
  canReach: boolean;
}

export interface Toast {
  id: number;
  text: string;
}

interface MinerState {
  phase: Phase;
  newGame: { size: PlanetSize; seed: number };
  loadSave: boolean;
  locked: boolean;
  muted: boolean;
  hud: Hud;
  /** Recent "+$" pop-ups; each removes itself after TOAST_MS. */
  toasts: Toast[];
  /** Bumped whenever economy changes so the ship panel re-reads it. */
  version: number;
  landingPicked: boolean;
  setPhase: (p: Phase) => void;
  setNewGame: (g: Partial<{ size: PlanetSize; seed: number }>) => void;
  setLoadSave: (v: boolean) => void;
  setLocked: (v: boolean) => void;
  setMuted: (v: boolean) => void;
  setHud: (h: Partial<Hud>) => void;
  showToast: (text: string) => void;
  bump: () => void;
  setLandingPicked: (v: boolean) => void;
}

let toastId = 0;
const TOAST_MS = 900;

export const useMinerStore = create<MinerState>()((set) => ({
  phase: 'title',
  newGame: { size: 'small', seed: 1 },
  loadSave: false,
  locked: false,
  muted: false,
  hud: {
    credits: 0,
    cargoValue: 0,
    tool: 'pickaxe',
    eaten: 0,
    depth: 0,
    lamp: false,
    canReach: false,
  },
  toasts: [],
  version: 0,
  landingPicked: false,
  setPhase: (phase) => {
    set({ phase });
  },
  setNewGame: (g) => {
    set((s) => ({ newGame: { ...s.newGame, ...g } }));
  },
  setLoadSave: (loadSave) => {
    set({ loadSave });
  },
  setLocked: (locked) => {
    set({ locked });
  },
  setMuted: (muted) => {
    set({ muted });
  },
  setHud: (h) => {
    set((s) => ({ hud: { ...s.hud, ...h } }));
  },
  showToast: (text) => {
    const toast = { id: ++toastId, text };
    set((s) => ({ toasts: [...s.toasts.slice(-3), toast] }));
    window.setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== toast.id) }));
    }, TOAST_MS);
  },
  bump: () => {
    set((s) => ({ version: s.version + 1 }));
  },
  setLandingPicked: (landingPicked) => {
    set({ landingPicked });
  },
}));
