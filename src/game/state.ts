/**
 * Shared game state: Chits, items, equipped gauntlet parts, special weapons,
 * story flags, and save/load. Every system reads and writes progress through
 * the one `game` instance exported here, so the shop, the city, the ruins and
 * the HUD all agree.
 *
 * Items are counted by string id. One-off things (gauntlet parts, special
 * upgrades, keys) are items with a count of 1: `give(id)` marks one owned and
 * `has(id)` checks it. What an id means (name, stats, price) lives in the
 * catalogues, such as weapons/catalogue.ts, not here.
 */

export type FlagValue = boolean | number | string;

export interface SaveData {
  version: 1;
  chits: number;
  items: Record<string, number>;
  /** Gauntlet part ids in slot order; length is at most PART_SLOTS. */
  parts: string[];
  /** Special weapon id → upgrade levels per stat (unlocked if present). */
  specials: Record<string, Record<string, number>>;
  equippedSpecial: string | null;
  flags: Record<string, FlagValue>;
}

export type ChangeKind = 'chits' | 'items' | 'parts' | 'specials' | 'flags' | 'load';
export type Listener = (kind: ChangeKind, id?: string) => void;

export const PART_SLOTS = 3;
const SAVE_KEY = 'lodestar-salvage.save.v1';

function fresh(): SaveData {
  return { version: 1, chits: 0, items: {}, parts: [], specials: {}, equippedSpecial: null, flags: {} };
}

export class GameState {
  private data: SaveData = fresh();
  private listeners = new Set<Listener>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  /** Set false (e.g. in tests or the title screen) to stop autosave. */
  autosave = true;

  // --- Change events -----------------------------------------------------
  /** Called after any change. Returns a function that unsubscribes. */
  subscribe(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed(kind: ChangeKind, id?: string) {
    for (const fn of this.listeners) fn(kind, id);
    if (this.autosave && kind !== 'load') this.queueSave();
  }

  // --- Chits ---------------------------------------------------------------
  get chits() {
    return this.data.chits;
  }

  addChits(n: number) {
    if (n <= 0) return;
    this.data.chits += Math.floor(n);
    this.changed('chits');
  }

  /** Takes the Chits and returns true, or returns false and takes nothing. */
  spendChits(n: number) {
    if (n < 0 || this.data.chits < n) return false;
    this.data.chits -= Math.floor(n);
    this.changed('chits');
    return true;
  }

  // --- Items ---------------------------------------------------------------
  count(id: string) {
    return this.data.items[id] ?? 0;
  }

  has(id: string) {
    return this.count(id) > 0;
  }

  give(id: string, n = 1) {
    if (n <= 0) return;
    this.data.items[id] = this.count(id) + n;
    this.changed('items', id);
  }

  /** Removes n and returns true, or returns false and removes nothing. */
  take(id: string, n = 1) {
    const have = this.count(id);
    if (n <= 0 || have < n) return false;
    if (have === n) delete this.data.items[id];
    else this.data.items[id] = have - n;
    // An equipped part that is sold or refined comes off the gauntlet.
    if (!this.has(id) && this.data.parts.includes(id)) this.data.parts = this.data.parts.filter((p) => p !== id);
    this.changed('items', id);
    return true;
  }

  /** Every item id held, with its count. */
  inventory(): [string, number][] {
    return Object.entries(this.data.items);
  }

  // --- Gauntlet parts --------------------------------------------------------
  get parts(): readonly string[] {
    return this.data.parts;
  }

  /** Equip an owned part into a free slot; false if not owned, already on, or slots full. */
  equipPart(id: string) {
    if (!this.has(id) || this.data.parts.includes(id) || this.data.parts.length >= PART_SLOTS) return false;
    this.data.parts = [...this.data.parts, id];
    this.changed('parts', id);
    return true;
  }

  unequipPart(id: string) {
    if (!this.data.parts.includes(id)) return false;
    this.data.parts = this.data.parts.filter((p) => p !== id);
    this.changed('parts', id);
    return true;
  }

  // --- Special weapons -------------------------------------------------------
  hasSpecial(id: string) {
    return id in this.data.specials;
  }

  /** Special ids unlocked, in the order found. */
  get specials() {
    return Object.keys(this.data.specials);
  }

  get equippedSpecial() {
    return this.data.equippedSpecial;
  }

  unlockSpecial(id: string) {
    if (this.hasSpecial(id)) return;
    this.data.specials[id] = {};
    this.data.equippedSpecial ??= id;
    this.changed('specials', id);
  }

  equipSpecial(id: string | null) {
    if (id !== null && !this.hasSpecial(id)) return false;
    this.data.equippedSpecial = id;
    this.changed('specials', id ?? undefined);
    return true;
  }

  /** Upgrade level of one stat of a special (0 when not upgraded). */
  specialLevel(id: string, stat: string) {
    return this.data.specials[id]?.[stat] ?? 0;
  }

  setSpecialLevel(id: string, stat: string, level: number) {
    if (!this.hasSpecial(id)) return false;
    this.data.specials[id][stat] = Math.max(0, Math.floor(level));
    this.changed('specials', id);
    return true;
  }

  // --- Flags -----------------------------------------------------------------
  /** Story and world flags, such as 'chest.ruin.seekers' or 'door.sewer.east'. */
  flag(name: string): FlagValue | undefined {
    return this.data.flags[name];
  }

  setFlag(name: string, value: FlagValue = true) {
    if (this.data.flags[name] === value) return;
    this.data.flags[name] = value;
    this.changed('flags', name);
  }

  // --- Save / load -----------------------------------------------------------
  snapshot(): SaveData {
    return structuredClone(this.data);
  }

  restore(data: SaveData) {
    const d = fresh();
    if (data && data.version === 1) {
      d.chits = Number(data.chits) || 0;
      d.items = { ...(data.items ?? {}) };
      d.parts = (data.parts ?? []).filter((p) => (d.items[p] ?? 0) > 0).slice(0, PART_SLOTS);
      d.specials = structuredClone(data.specials ?? {});
      d.equippedSpecial = data.equippedSpecial && data.equippedSpecial in d.specials ? data.equippedSpecial : null;
      d.flags = { ...(data.flags ?? {}) };
    }
    this.data = d;
    this.changed('load');
  }

  hasSave() {
    try {
      return localStorage.getItem(SAVE_KEY) !== null;
    } catch {
      return false;
    }
  }

  save() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch {
      // Private mode or storage full: progress just isn't kept.
    }
  }

  /** Loads the saved game; returns false (and keeps current state) if none. */
  load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      this.restore(JSON.parse(raw) as SaveData);
      return true;
    } catch {
      return false;
    }
  }

  /** Start over: clears the save and the state. */
  reset() {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      /* ignore */
    }
    this.restore(fresh());
  }

  private queueSave() {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => this.save(), 500);
  }
}

/** The one game state everything shares. */
export const game = new GameState();

// Debug handle in the browser console.
(globalThis as { lodestar?: GameState }).lodestar = game;
