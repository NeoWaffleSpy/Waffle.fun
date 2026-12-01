/** Planet sizes offered at the start of a game. */
export type PlanetSize = 'small' | 'medium' | 'large';

export interface SizeSpec {
  label: string;
  /** Sea-level radius in metres. */
  radius: number;
  /** Base-height grid intervals per cube face (vertex-centred, n + 1 samples). */
  baseIntervals: number;
  blurb: string;
}

export const SIZES: Record<PlanetSize, SizeSpec> = {
  small: { label: 'Small', radius: 250, baseIntervals: 512, blurb: '250 m radius · a quick meal' },
  medium: { label: 'Medium', radius: 500, baseIntervals: 768, blurb: '500 m radius' },
  large: { label: 'Large', radius: 1000, baseIntervals: 1024, blurb: '1 km radius · a long feast' },
};

/** Terrain relief: surface radius = R · (1 + h · RELIEF), same as Planet Forge. */
export const RELIEF = 0.08;

/**
 * The core: a sphere of this fraction of the radius that no tool can dig into.
 * Only the endgame machine (later phase) destroys it, finishing the planet.
 */
export const CORE_FRACTION = 0.2;

/** Resolution of player edits (metres per sample). */
export const EDIT_CELL = 0.25;

/** Samples per edit tile side. */
export const TILE = 64;

/** Surface chunk span on the ground (metres, approximate). */
export const CHUNK_SPAN = 24;

export const GRAVITY = 9.8;
export const EYE_HEIGHT = 1.7;
export const WALK_SPEED = 5;
export const SPRINT_SPEED = 9;
export const JUMP_SPEED = 5.2;
/** Max ledge the player can step up without jumping. */
export const STEP_HEIGHT = 0.6;
/** Tool reach from the eye. */
export const REACH = 4;
