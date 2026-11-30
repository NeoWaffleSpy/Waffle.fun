import { Matrix4, Quaternion, Vector3 } from 'three';
import { EYE_HEIGHT, GRAVITY, JUMP_SPEED, SPRINT_SPEED, STEP_HEIGHT, WALK_SPEED } from './config';
import type { PlanetTerrain } from './terrain';

export interface MoveInput {
  forward: number; // -1..1
  right: number; // -1..1
  jump: boolean;
  sprint: boolean;
}

const tmp = new Vector3();
const tmp2 = new Vector3();
const basis = new Matrix4();

/**
 * First-person walker on a sphere. "Up" is always away from the planet centre;
 * the view keeps a tangent `forward` that's re-projected every frame so walking
 * all the way around the planet never flips or drifts.
 */
export class Player {
  /** Feet position (planet centre = origin). */
  readonly pos = new Vector3();
  readonly vel = new Vector3();
  /** Unit tangent the body faces. */
  readonly forward = new Vector3();
  pitch = 0;
  onGround = false;
  underwater = false;

  placeAt(dir: Vector3, terrain: PlanetTerrain): void {
    const d = dir.clone().normalize();
    const ground = terrain.radiusAt(d.x, d.y, d.z);
    this.pos.copy(d).multiplyScalar(ground + 0.05);
    this.vel.set(0, 0, 0);
    // Any tangent works as an initial heading.
    const ref = Math.abs(d.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
    this.forward
      .copy(ref)
      .sub(d.clone().multiplyScalar(ref.dot(d)))
      .normalize();
    this.pitch = -0.15;
  }

  get up(): Vector3 {
    return tmp.copy(this.pos).normalize();
  }

  look(dx: number, dy: number): void {
    const up = this.up.clone();
    this.forward.applyAxisAngle(up, -dx);
    this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - dy));
  }

  update(dt: number, input: MoveInput, terrain: PlanetTerrain, seaRadius: number | null): void {
    const up = this.up.clone();
    // Keep forward tangent (planet curvature rotates "up" as we move).
    this.forward.sub(tmp2.copy(up).multiplyScalar(this.forward.dot(up))).normalize();
    const right = new Vector3().crossVectors(this.forward, up).normalize();

    this.underwater = seaRadius !== null && this.pos.length() + EYE_HEIGHT * 0.6 < seaRadius;
    const speed = (input.sprint ? SPRINT_SPEED : WALK_SPEED) * (this.underwater ? 0.5 : 1);
    const wish = new Vector3()
      .addScaledVector(this.forward, input.forward)
      .addScaledVector(right, input.right);
    if (wish.lengthSq() > 1) wish.normalize();
    wish.multiplyScalar(speed);

    // Split velocity into radial + tangential; steer the tangential part.
    const radial = this.vel.dot(up);
    const tangential = this.vel.clone().addScaledVector(up, -radial);
    const control = this.onGround || this.underwater ? 12 : 2.5;
    tangential.lerp(wish, Math.min(1, control * dt));

    let vr = radial - GRAVITY * (this.underwater ? 0.25 : 1) * dt;
    if (input.jump && this.onGround) vr = JUMP_SPEED;
    if (input.jump && this.underwater) vr = Math.max(vr, 2.5);
    if (this.underwater) vr *= 1 - Math.min(1, 2 * dt); // water drag

    const before = this.pos.clone();
    const groundBefore = terrain.radiusAt(before.x, before.y, before.z);
    this.pos.addScaledVector(tangential, dt).addScaledVector(up, vr * dt);

    // Ground collision along the new radial line.
    const ground = terrain.radiusAt(this.pos.x, this.pos.y, this.pos.z);
    // Too-high ledge: refuse the horizontal step (jump or dig your way up).
    if (this.onGround && ground - groundBefore > STEP_HEIGHT) {
      const keepR = before.length() + vr * dt;
      this.pos.copy(before).normalize().multiplyScalar(keepR);
      tangential.set(0, 0, 0);
    }
    const r2 = this.pos.length();
    const g2 = terrain.radiusAt(this.pos.x, this.pos.y, this.pos.z);
    if (r2 <= g2) {
      this.pos.multiplyScalar(g2 / r2);
      if (vr < 0) vr = 0;
      this.onGround = true;
    } else {
      this.onGround = r2 - g2 < 0.05 && vr <= 0;
    }
    const newUp = tmp2.copy(this.pos).normalize();
    this.vel.copy(tangential).addScaledVector(newUp, vr);
  }

  eye(out: Vector3): Vector3 {
    return out.copy(this.pos).addScaledVector(this.up, EYE_HEIGHT);
  }

  /** View direction (forward pitched up/down around the right axis). */
  viewDir(out: Vector3): Vector3 {
    const up = this.up.clone();
    const right = new Vector3().crossVectors(this.forward, up).normalize();
    return out.copy(this.forward).applyAxisAngle(right, this.pitch).normalize();
  }

  /** Camera orientation: looking along viewDir with the local up. */
  orientation(out: Quaternion): Quaternion {
    const up = this.up.clone();
    const view = this.viewDir(new Vector3());
    const right = new Vector3().crossVectors(view, up).normalize();
    const camUp = new Vector3().crossVectors(right, view).normalize();
    basis.makeBasis(right, camUp, view.clone().negate());
    return out.setFromRotationMatrix(basis);
  }
}
