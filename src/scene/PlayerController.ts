import type RAPIER_NS from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { soundEngine } from '../audio/soundEngine';
import {
  buildingWallHits,
  HouseBlueprint,
  probeWindowOrWallVault,
  sampleBuildingFloorY,
  sampleCeilingY
} from './BuildingSystem';

export type HumanStance = 'stand' | 'crouch' | 'prone';

export const STANCE_EYE_HEIGHT: Record<HumanStance, number> = {
  stand: 1.75,
  crouch: 1.05,
  prone: 0.45
};

export const STANCE_MOVE_SPEED: Record<HumanStance, number> = {
  stand: 5.1,
  crouch: 3.1,
  prone: 1.75
};

/**
 * Realistic Human Indoor/Outdoor Movement Controller:
 * - Smooth Stand (1.75m) / Crouch (1.05m) / Prone (0.45m) transitions with upward ceiling clearance check.
 * - Dual forward/downward raycast Window & Wall Vaulting (Space).
 * - Q/E upper-body leaning around corners & doorframes.
 * - Shift sprinting with surface-aware footstep audio scaling (quiet crouch vs loud sprint).
 * - Left Alt 360° Free-Look support.
 * - Rapier3D KinematicCharacterController integration with enableAutostep(0.45, 0.25) for smooth stairs!
 */
export class PlayerController {
  public stance: HumanStance = 'stand';
  public eyeHeight = STANCE_EYE_HEIGHT.stand;
  public footY = 0;
  public groundY = 0;
  public velY = 0;
  public grounded = true;
  public jumpCooldown = 0;
  public lean = 0; // -1 left, +1 right
  public leanSmooth = 0;
  public freeLookYaw = 0;
  public vaulting = false;
  public characterController: RAPIER_NS.KinematicCharacterController | null = null;

  private vaultT = 0;
  private vaultStart = new THREE.Vector3();
  private vaultEnd = new THREE.Vector3();
  private stepAccum = 0;

  /** Attach Rapier3D KinematicCharacterController configured for smooth stair climbing & ground snap. */
  public attachRapier(world: RAPIER_NS.World) {
    try {
      const cc = world.createCharacterController(0.04);
      cc.enableAutostep(0.45, 0.25, true);
      cc.enableSnapToGround(0.5);
      cc.setSlideEnabled(true);
      this.characterController = cc;
    } catch {
      this.characterController = null;
    }
  }

  /** Attempt to switch stance while enforcing upward ceiling clearance before standing up! */
  public requestStance(next: HumanStance, houses: HouseBlueprint[], x: number, z: number): HumanStance {
    if (next === 'stand') {
      const ceil = sampleCeilingY(houses, x, z, this.footY);
      if (ceil - this.footY < STANCE_EYE_HEIGHT.stand + 0.08) {
        if (ceil - this.footY >= STANCE_EYE_HEIGHT.crouch + 0.08) {
          this.stance = 'crouch';
        }
        return this.stance;
      }
    } else if (next === 'crouch' && this.stance === 'prone') {
      const ceil = sampleCeilingY(houses, x, z, this.footY);
      if (ceil - this.footY < STANCE_EYE_HEIGHT.crouch + 0.08) {
        return 'prone';
      }
    }
    this.stance = next;
    return this.stance;
  }

  /** Start a smooth window/wall vault arc using dual forward/downward probe! */
  public tryVault(houses: HouseBlueprint[], x: number, z: number, fx: number, fz: number): boolean {
    if (this.vaulting || this.stance === 'prone') return false;
    const hit = probeWindowOrWallVault(houses, x, this.footY, z, fx, fz);
    if (!hit) return false;
    this.vaulting = true;
    this.vaultT = 0;
    this.vaultStart.set(x, this.footY, z);
    this.vaultEnd.set(hit.targetX, hit.targetY, hit.targetZ);
    soundEngine.click(520, 0.07);
    return true;
  }

  /** Reset player firmly onto the ground / active floor height (never floating in midair!). */
  public snapToGround(houses: HouseBlueprint[], x: number, z: number) {
    this.vaulting = false;
    this.velY = 0;
    this.jumpCooldown = 0;
    this.footY = sampleBuildingFloorY(houses, x, z, 0.5);
    this.groundY = this.footY;
    this.grounded = true;
  }

  /** Perform a single grounded jump impulse (never allows holding Space to fly!). */
  public triggerJump(): boolean {
    if (!this.grounded || this.vaulting || this.jumpCooldown > 0 || this.stance === 'prone') return false;
    this.velY = 5.4;
    this.grounded = false;
    this.jumpCooldown = 0.24;
    return true;
  }

  /** Step vertical physics, smooth stance eye height, leaning, vault arc & footstep audio. */
  public step(
    dt: number,
    houses: HouseBlueprint[],
    pos: { x: number; z: number },
    horizSpeed: number,
    sprinting: boolean,
    leanInput: -1 | 0 | 1,
    freeLookActive: boolean,
    inAirParachute = false,
    minFloorY = 0
  ): { x: number; footY: number; z: number; eyeHeight: number; leanOffset: number; leanRoll: number } {
    this.jumpCooldown = Math.max(0, this.jumpCooldown - dt);
    // Active window/wall vault arc interpolation
    if (this.vaulting) {
      this.vaultT = Math.min(1, this.vaultT + dt * 2.6);
      const t = this.vaultT;
      pos.x = THREE.MathUtils.lerp(this.vaultStart.x, this.vaultEnd.x, t);
      pos.z = THREE.MathUtils.lerp(this.vaultStart.z, this.vaultEnd.z, t);
      this.footY = THREE.MathUtils.lerp(this.vaultStart.y, this.vaultEnd.y, t) + Math.sin(t * Math.PI) * 1.12;
      this.grounded = false;
      if (this.vaultT >= 1) {
        this.vaulting = false;
        this.footY = Math.max(minFloorY, sampleBuildingFloorY(houses, pos.x, pos.z, this.footY));
        this.groundY = this.footY;
        this.grounded = true;
        this.jumpCooldown = 0.2;
      }
    } else if (!inAirParachute) {
      // Ground / Stair / Balcony / Rooftop snapping + crisp gravity
      const floorH = Math.max(minFloorY, sampleBuildingFloorY(houses, pos.x, pos.z, this.footY));
      this.groundY = floorH;
      if (this.footY > floorH + 0.08 || this.velY > 0) {
        this.velY = Math.max(-22, this.velY - 17.5 * dt);
        this.footY += this.velY * dt;
        this.grounded = false;
        if (this.footY <= floorH) {
          this.footY = floorH;
          this.velY = 0;
          this.grounded = true;
          this.jumpCooldown = 0.16;
        }
      } else {
        this.footY = THREE.MathUtils.lerp(this.footY, floorH, 1 - Math.exp(-22 * dt));
        this.velY = 0;
        this.grounded = true;
      }
    }

    // Smooth stance eye-height transition
    const targetEye = STANCE_EYE_HEIGHT[this.stance];
    this.eyeHeight = THREE.MathUtils.lerp(this.eyeHeight, targetEye, 1 - Math.exp(-12 * dt));

    // Upper-body corner leaning & Free-Look return
    this.lean = leanInput;
    this.leanSmooth = THREE.MathUtils.lerp(this.leanSmooth, this.lean, 1 - Math.exp(-14 * dt));
    if (!freeLookActive) {
      this.freeLookYaw = THREE.MathUtils.lerp(this.freeLookYaw, 0, 1 - Math.exp(-12 * dt));
    }

    // Surface-aware footstep volume scaling (quiet crouch indoor vs loud sprinting!)
    if (!inAirParachute && horizSpeed > 0.65 && !this.vaulting) {
      const cadence = sprinting ? 0.30 : this.stance === 'crouch' ? 0.56 : this.stance === 'prone' ? 0.72 : 0.43;
      this.stepAccum += dt;
      if (this.stepAccum >= cadence) {
        this.stepAccum = 0;
        const indoor = sampleCeilingY(houses, pos.x, pos.z, this.footY) < 900;
        const freq = indoor ? (sprinting ? 210 : 165) : 140;
        const volScale = this.stance === 'crouch' ? 0.025 : this.stance === 'prone' ? 0.015 : sprinting ? 0.085 : 0.05;
        soundEngine.click(freq, volScale);
      }
    } else {
      this.stepAccum = 0;
    }

    return {
      x: pos.x,
      footY: this.footY,
      z: pos.z,
      eyeHeight: this.eyeHeight,
      leanOffset: this.leanSmooth * 0.42,
      leanRoll: this.leanSmooth * 0.12
    };
  }

  /** Helper confirming whether horizontal move `(nx, nz)` is blocked by house walls or closed doors. */
  public hitsSolid(houses: HouseBlueprint[], nx: number, nz: number): boolean {
    return buildingWallHits(houses, nx, this.footY, nz, this.eyeHeight * 0.92, 0.36);
  }
}
