export const MATCH_SECONDS: number;
export interface Gun { name: string; kind: 'pistol' | 'smg' | 'rifle' | 'shotgun' | 'sniper'; ammo: string; dmg: number; mag: number; rate: number; auto: boolean; reload: number; range: number; spread: number; kick: number; pellets: number }
export const GUNS: Record<string, Gun>;
export const ITEMS: Record<string, { name: string; n: number; w: number; gear?: 'vest' | 'helm' | 'bag'; level?: number }>;
export const LEVELS: Record<string, { name: string }>;
export const SIZES: Record<string, number>;
export const CAPACITY: number[];
export function nameOf(k: string): string;
export class Field { n: number; cell: number; ox: number; oz: number; cx: number; cz: number; half: number; towers: [number, number][]; solid(x: number, z: number): boolean; clear(ax: number, az: number, bx: number, bz: number): boolean; open(x: number, z: number): [number, number] }
export function readField(json: unknown): Field;
export interface Combatant { id: string; name: string; team: number; dirty?: boolean }
export class Match {
  constructor(o: { field: Field; size?: string; level?: string; total?: number; seed?: number });
  out: Record<string, unknown>[]; over: boolean; time: number; players: Map<string, Combatant>;
  add(name: string, o?: { id?: string; team?: number; bot?: boolean }): Combatant;
  start(): void; tick(dt: number): void; input(p: Combatant, m: Record<string, unknown>): void; hello(p: Combatant): Record<string, unknown>; pack(p: Combatant): Record<string, unknown>; view(p: Combatant): Record<string, unknown>; quit(p: Combatant): void;
  static pick(out: Record<string, unknown>[], p: Combatant): Record<string, unknown>[];
}
