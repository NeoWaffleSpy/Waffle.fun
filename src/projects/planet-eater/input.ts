import type { MoveInput } from './game/player';

/** Keyboard + mouse state for first-person play (pointer lock for mouse look). */
export class Controls {
  private keys = new Set<string>();
  mouseDown = false;
  /** Set on mouse press, cleared once consumed (pickaxe swings per click/hold). */
  lookDX = 0;
  lookDY = 0;

  keyDown(code: string): void {
    this.keys.add(code);
  }
  keyUp(code: string): void {
    this.keys.delete(code);
  }
  clear(): void {
    this.keys.clear();
    this.mouseDown = false;
    this.lookDX = 0;
    this.lookDY = 0;
  }

  move(): MoveInput {
    const k = this.keys;
    return {
      forward:
        (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0),
      right:
        (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) -
        (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0),
      jump: k.has('Space'),
      sprint: k.has('ShiftLeft') || k.has('ShiftRight'),
    };
  }

  takeLook(): [number, number] {
    const d: [number, number] = [this.lookDX, this.lookDY];
    this.lookDX = 0;
    this.lookDY = 0;
    return d;
  }
}
