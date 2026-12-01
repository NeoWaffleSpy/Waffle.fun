import type { RootState } from '@react-three/fiber';
import {
  AdditiveBlending,
  BoxGeometry,
  type BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  PointLight,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  Quaternion,
  type ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { MinerAudio } from '../audio';
import { REACH } from '../game/config';
import { cargoValue } from '../game/economy';
import type { Game } from '../game/game';
import type { SurfaceSample } from '../game/terrain';
import type { Controls } from '../input';
import { type Phase, useMinerStore } from '../store';
import { ChunkManager, viewDistance } from './chunks';
import { createGroundMaterial } from './groundMaterial';
import { buildPatch } from './patch';
import { createSkyMaterial } from './skyMaterial';

const BEAM_SECONDS = 1.8;
const DAY_SECONDS = 480;
/** Not pitch black: the starry sky justifies a little light. */
const NIGHT_HORIZON = new Color('#0b1022');
const SUNSET = new Color('#ff8a4a');
const ease = (t: number) => t * t * (3 - 2 * t);

/** Scene objects owned by React components (the shared PlanetBody halo). */
export interface ReactParts {
  atmo: Object3D | null;
}

/** The headlamp lights up automatically when it gets dark (F toggles it). */
const LAMP_ON_BELOW_DAY = 0.4;

/**
 * All of Planet Eater's 3D state and per-frame logic, outside React:
 * - ship: orbit view of the planet (coarse whole-planet mesh + clouds/halo),
 *   click to pick a landing site;
 * - down / up: beam transitions (the renderer swap happens behind a flash);
 * - surface: first-person walking, mining, LOD chunks, sky + fog.
 *
 * Owning the three.js objects in a class keeps per-frame mutation out of React
 * render scope (and the React Compiler rules happy).
 */
export class MinerController {
  readonly root = new Group();
  /** Whole-planet orbit mesh. Mounted separately by React (it needs a click handler). */
  readonly orbit = new Group();
  readonly sunDir = new Vector3(1, 0.35, 0.4).normalize();

  private readonly game: Game;
  private readonly controls: Controls;
  private readonly audio: MinerAudio;
  private readonly R: number;
  private readonly ground: ShaderMaterial;
  private readonly skyMat: ShaderMaterial;
  private readonly skyMesh: Mesh;
  private readonly chunks: ChunkManager;
  private readonly orbitMeshes: Mesh[];
  private readonly marker: Mesh;
  private readonly beam: Mesh;
  private readonly light = new DirectionalLight('#fff4e0', 2.2);
  /** Lights the viewmodel tools; the ground's lamp is in its own shader. */
  private readonly lampLight = new PointLight('#ffeecc', 0, 6, 2);
  private lamp = 0;
  private skyTime = 0;
  private lastLimitToast = 0;
  private readonly tools: { root: Group; pick: Group; drill: Group; bit: Mesh };
  private readonly disposables: { dispose: () => void }[] = [];

  private lastPhase: Phase = 'loading';
  private readonly trans = { start: 0, from: new Vector3(), to: new Vector3(), swapped: false };
  private orbitDirty = true;
  /** Time of day as the sun's angle (public so ?debug can jump to night). */
  sunAngle = 0.7;
  private swing = 0;
  private hudTimer = 0;
  private reachTimer = 0;
  private canReach = false;
  private readonly sky = new Color();
  private readonly eye = new Vector3();
  private readonly view = new Vector3();
  private readonly q = new Quaternion();
  private readonly sample: SurfaceSample = { radius: 0, h: 0, dug: 0 };

  constructor(game: Game, controls: Controls, audio: MinerAudio) {
    this.game = game;
    this.controls = controls;
    this.audio = audio;
    const R = (this.R = game.terrain.radius);

    this.ground = createGroundMaterial(game.world, R, game.terrain.veinOffset, this.sunDir);
    this.disposables.push(this.ground);
    this.chunks = new ChunkManager(game.terrain, this.ground);
    this.root.add(this.chunks.group);

    this.orbitMeshes = Array.from({ length: 6 }, () => new Mesh(undefined, this.ground));
    this.orbit.add(...this.orbitMeshes);

    this.skyMat = createSkyMaterial(this.sunDir);
    this.skyMesh = new Mesh(new SphereGeometry(1, 48, 24), this.skyMat);
    this.skyMesh.frustumCulled = false;
    this.skyMesh.renderOrder = -1;
    this.root.add(this.skyMesh);
    this.disposables.push(this.skyMat, this.skyMesh.geometry);

    const markerMat = new MeshBasicMaterial({ color: '#7fffd4', toneMapped: false });
    this.marker = new Mesh(new ConeGeometry(0.5, 1.4, 4), markerMat);
    this.marker.visible = false;
    const beamMat = new MeshBasicMaterial({
      color: '#8ff6ff',
      transparent: true,
      opacity: 0.5,
      blending: AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.beam = new Mesh(new CylinderGeometry(R * 0.012, R * 0.02, 10, 16, 1, true), beamMat);
    this.beam.visible = false;
    this.root.add(this.marker, this.beam, this.light, this.light.target, this.lampLight);
    this.disposables.push(markerMat, beamMat, this.marker.geometry, this.beam.geometry);

    this.tools = this.makeTools();
    this.root.add(this.tools.root);
  }

  /** Procedural viewmodel tools (no assets), drawn on top of the world. */
  private makeTools() {
    const metal = new MeshStandardMaterial({ color: '#b9c0c8', metalness: 0.6, roughness: 0.35 });
    const wood = new MeshStandardMaterial({ color: '#8a5a32', roughness: 0.8 });
    const paint = new MeshStandardMaterial({ color: '#e0a030', roughness: 0.5 });
    for (const m of [metal, wood, paint]) {
      m.depthTest = false;
      m.depthWrite = false;
      this.disposables.push(m);
    }
    const geo = <T extends BufferGeometry>(g: T): T => {
      this.disposables.push(g);
      return g;
    };
    const pick = new Group();
    const head = new Mesh(geo(new BoxGeometry(0.42, 0.05, 0.06)), metal);
    head.position.y = 0.36;
    pick.add(new Mesh(geo(new CylinderGeometry(0.025, 0.03, 0.75, 8)), wood), head);
    const drill = new Group();
    const bit = new Mesh(geo(new ConeGeometry(0.055, 0.3, 10)), metal);
    bit.rotation.x = -Math.PI / 2;
    bit.position.z = -0.36;
    const grip = new Mesh(geo(new BoxGeometry(0.06, 0.2, 0.08)), wood);
    grip.position.set(0, -0.15, 0.1);
    drill.add(new Mesh(geo(new BoxGeometry(0.14, 0.14, 0.42)), paint), bit, grip);
    const root = new Group();
    root.add(pick, drill);
    root.visible = false;
    root.scale.setScalar(0.55);
    root.traverse((o) => {
      o.renderOrder = 999;
      o.frustumCulled = false;
    });
    return { root, pick, drill, bit };
  }

  /** Orbit view click: choose where to beam down. */
  pickLanding(point: Vector3): void {
    const d = point.clone().normalize();
    this.game.setLanding([d.x, d.y, d.z]);
    useMinerStore.getState().setLandingPicked(true);
  }

  private rebuildOrbit(): void {
    const res = this.R <= 250 ? 96 : 128;
    this.orbitMeshes.forEach((m, f) => {
      m.geometry.dispose();
      m.geometry = buildPatch(this.game.terrain, f, 0, 0, 1, res, this.R * 0.01);
    });
    this.orbitDirty = false;
  }

  private orbitPose(dir: Vector3, out: Vector3): Vector3 {
    // Offset sideways a bit so the landing site isn't dead centre.
    const side = new Vector3(0, 1, 0).cross(dir);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    return out
      .copy(dir)
      .multiplyScalar(this.R * 3)
      .addScaledVector(side.normalize(), this.R * 0.6);
  }

  private setSurfaceMode(st: RootState, parts: ReactParts, surface: boolean): void {
    const cam = st.camera;
    this.chunks.group.visible = surface;
    this.tools.root.visible = surface;
    this.orbit.visible = !surface;
    if (parts.atmo) parts.atmo.visible = !surface;
    cam.near = surface ? 0.05 : this.R * 0.01;
    cam.far = surface ? Math.max(4000, this.R * 8) : this.R * 60;
    cam.updateProjectionMatrix();
    if (!surface) this.ground.uniforms.uFogDensity!.value = 0;
    st.scene.background = null;
  }

  private enterPhase(st: RootState, parts: ReactParts, p: Phase): void {
    const t = this.trans;
    const game = this.game;
    if (p === 'ship') {
      if (this.orbitDirty) this.rebuildOrbit();
      this.setSurfaceMode(st, parts, false);
    } else if (p === 'down') {
      game.player.placeAt(game.landingDir(), game.terrain);
      this.chunks.preload(game.player.eye(this.eye));
      t.from.copy(st.camera.position);
      t.to.copy(this.eye);
      t.start = performance.now();
      t.swapped = false;
      this.audio.beam(false);
    } else if (p === 'up') {
      const dir = game.player.pos.clone().normalize();
      game.setLanding([dir.x, dir.y, dir.z]);
      if (this.orbitDirty) this.rebuildOrbit();
      t.from.copy(st.camera.position);
      this.orbitPose(dir, t.to);
      t.start = performance.now();
      t.swapped = false;
      this.audio.beam(true);
      this.audio.setDrilling(false);
    } else if (p === 'surface') {
      this.setSurfaceMode(st, parts, true);
    }
  }

  frame(st: RootState, rawDt: number, parts: ReactParts): void {
    const dt = Math.min(rawDt, 0.1);
    const cam = st.camera;
    const s = useMinerStore.getState();
    const game = this.game;
    const player = game.player;
    const R = this.R;
    if (s.phase !== this.lastPhase) {
      this.lastPhase = s.phase;
      this.enterPhase(st, parts, s.phase);
    }

    // ---- sun: the planet turns, so the sun circles it
    this.sunAngle += (dt * Math.PI * 2) / DAY_SECONDS;
    this.sunDir.set(Math.cos(this.sunAngle), 0.3, Math.sin(this.sunAngle)).normalize();

    // ---- beam transitions
    const beaming = s.phase === 'down' || s.phase === 'up';
    if (beaming) {
      const tr = this.trans;
      const t = Math.min(1, (performance.now() - tr.start) / 1000 / BEAM_SECONDS);
      const e = ease(t);
      const fromR = tr.from.length();
      const toR = tr.to.length();
      const dir = tr.from.clone().normalize().lerp(tr.to.clone().normalize(), e).normalize();
      // Fast near orbit, slow near the ground.
      const k = s.phase === 'down' ? 1 - (1 - e) ** 3 : e ** 3;
      cam.position.copy(dir).multiplyScalar(fromR + (toR - fromR) * k);
      if (!tr.swapped && t >= 0.5) {
        tr.swapped = true;
        this.setSurfaceMode(st, parts, s.phase === 'down');
      }
      if (s.phase === 'down' && t >= 0.5) {
        cam.quaternion.slerp(player.orientation(this.q), Math.min(1, (t - 0.5) * 4));
      } else {
        cam.lookAt(0, 0, 0);
      }
      const land = s.phase === 'down' ? tr.to : tr.from;
      this.beam.visible = true;
      this.beam.position
        .copy(land)
        .normalize()
        .multiplyScalar(land.length() + R * 0.6);
      this.beam.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), land.clone().normalize());
      this.beam.scale.set(1, (R * 1.2) / 10, 1);
      if (t >= 1) {
        this.beam.visible = false;
        s.setPhase(s.phase === 'down' ? 'surface' : 'ship');
      }
    } else {
      this.beam.visible = false;
    }

    // ---- surface: walk, look, mine
    if (s.phase === 'surface') {
      const [lx, ly] = this.controls.takeLook();
      if (s.locked) player.look(lx, ly);
      const move = s.locked
        ? this.controls.move()
        : { forward: 0, right: 0, jump: false, sprint: false };
      player.update(dt, move, game.terrain);
      cam.position.copy(player.eye(this.eye));
      cam.quaternion.copy(player.orientation(this.q));

      const using = s.locked && this.controls.mouseDown;
      const res = game.useTool(dt, using);
      if (res?.hitFloor && res.volume < 0.01 && performance.now() - this.lastLimitToast > 2000) {
        this.lastLimitToast = performance.now();
        s.showToast(
          this.atCore() ? 'The core is too hard to mine' : 'Too deep for this tool: upgrade it',
        );
      }
      if (res && res.volume > 0) {
        this.chunks.markDirty(res.dirty);
        this.orbitDirty = true;
        if (game.tool === 'pickaxe') {
          this.swing = 1;
          this.audio.pick(Math.min(1, res.value / 20));
        }
        if (res.value >= 1) s.showToast(`+$${String(res.value)}`);
      }
      this.audio.setDrilling(game.tool === 'drill' && using && this.canReach);
    }

    // ---- ground view: chunks, sky, fog, headlamp
    const onGround =
      s.phase === 'surface' || (beaming && this.trans.swapped === (s.phase === 'down'));
    this.skyTime += dt;
    const sky = this.skyMat.uniforms;
    sky.uTime!.value = this.skyTime;
    this.skyMesh.position.copy(cam.position);
    let day = 0;
    if (onGround) {
      this.chunks.update(cam.position, 4);
      const up = this.view.copy(cam.position).normalize();
      const sunH = up.dot(this.sunDir);
      day = Math.min(1, Math.max(0, (sunH + 0.12) / 0.37));
      const atmo = new Color(game.world.colors.atmosphere);
      const horizon = atmo.clone().lerp(new Color('#ffffff'), 0.4);
      (sky.uUp!.value as Vector3).copy(up);
      (sky.uZenith!.value as Color).copy(atmo).multiplyScalar(0.62);
      (sky.uHorizon!.value as Color).copy(horizon);
      sky.uDay!.value = day * day * (3 - 2 * day);
      sky.uTwilight!.value = Math.exp(-((sunH * 5) ** 2));
      // Fog = the sky's horizon colour, so distant ground melts into the sky.
      this.sky.copy(NIGHT_HORIZON).lerp(horizon, day * 0.9);
      this.sky.lerp(SUNSET, Math.exp(-((sunH * 6) ** 2)) * 0.35);
      (this.ground.uniforms.uFogColor!.value as Color).copy(this.sky);
      this.ground.uniforms.uFogDensity!.value = 2.2 / viewDistance(R, cam.position.length());
    } else {
      // In orbit: always the starry night (plus the sun disc).
      sky.uDay!.value = 0;
      sky.uTwilight!.value = 0;
    }

    const wantLamp =
      s.phase === 'surface' &&
      (game.lampMode === 'auto' ? day < LAMP_ON_BELOW_DAY : game.lampMode === 'on');
    this.lamp += ((wantLamp ? 1 : 0) - this.lamp) * Math.min(1, dt * 8);
    const g = this.ground.uniforms;
    g.uLamp!.value = this.lamp;
    (g.uLampPos!.value as Vector3).copy(cam.position);
    cam.getWorldDirection(g.uLampDir!.value as Vector3);
    this.lampLight.position.copy(cam.position);
    this.lampLight.intensity = this.lamp * 2.2;

    // Sunlight on the tools fades at night.
    this.light.intensity = 0.25 + 2 * day;
    this.light.position.copy(cam.position).addScaledVector(this.sunDir, 10);
    this.light.target.position.copy(cam.position);

    // Landing marker in orbit view.
    const showMarker = s.phase === 'ship' && game.landing !== null;
    this.marker.visible = showMarker;
    if (showMarker && game.landing) {
      const d = new Vector3(...game.landing);
      const r = game.terrain.radiusAt(d.x, d.y, d.z);
      this.marker.position.copy(d).multiplyScalar(r + R * 0.04);
      this.marker.quaternion.setFromUnitVectors(new Vector3(0, -1, 0), d);
      this.marker.scale.setScalar(R * 0.05);
    }

    // ---- viewmodel tool
    const tools = this.tools;
    if (tools.root.visible) {
      tools.pick.visible = game.tool === 'pickaxe';
      tools.drill.visible = game.tool === 'drill';
      this.swing = Math.max(0, this.swing - dt * 4);
      tools.root.position.copy(cam.position);
      tools.root.quaternion.copy(cam.quaternion);
      tools.root.translateX(0.26).translateY(-0.24).translateZ(-0.5);
      tools.pick.rotation.set(-0.5 - Math.sin(this.swing * Math.PI) * 1.1, 0.3, 0.2);
      if (game.tool === 'drill' && this.controls.mouseDown && s.locked) {
        tools.bit.rotation.y += dt * 40;
        tools.drill.position.set((Math.random() - 0.5) * 0.006, (Math.random() - 0.5) * 0.006, 0);
      }
    }

    // ---- HUD (throttled)
    if (s.phase === 'surface') {
      this.reachTimer += dt;
      if (this.reachTimer > 0.1) {
        this.reachTimer = 0;
        const eye = player.eye(this.eye);
        const v = player.viewDir(this.view);
        this.canReach =
          game.terrain.raycast([eye.x, eye.y, eye.z], [v.x, v.y, v.z], REACH) !== null;
      }
      this.hudTimer += dt;
      if (this.hudTimer > 0.15) {
        this.hudTimer = 0;
        const p = player.pos;
        const len = p.length();
        game.terrain.sampleDir([p.x / len, p.y / len, p.z / len], this.sample);
        s.setHud({
          credits: game.economy.credits,
          cargoValue: cargoValue(game.economy),
          tool: game.tool,
          eaten: game.eaten,
          depth: this.sample.dug,
          lamp: this.lamp > 0.5,
          canReach: this.canReach,
        });
      }
    }
  }

  /** Is the player's view ray ending at the core (vs a tool depth limit)? */
  private atCore(): boolean {
    const t = this.game.terrain;
    const p = this.game.player.pos;
    return p.length() < t.coreRadius + 6;
  }

  dispose(): void {
    this.chunks.dispose();
    for (const m of this.orbitMeshes) m.geometry.dispose();
    for (const d of this.disposables) d.dispose();
  }
}
