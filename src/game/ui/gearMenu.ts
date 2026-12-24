import type { InputState } from '../../engine/input';
import { sfx } from '../../engine/audio';
import { game, PART_SLOTS } from '../state';
import {
  GAUGE_LABEL,
  GAUGE_MAX,
  GAUGES,
  PARTS,
  SPECIAL_MAX_LEVEL,
  SPECIAL_STAT_LABEL,
  SPECIAL_STATS,
  gaugesFor,
  getPart,
  getSpecial,
  shotStats,
  type GaugeSet,
} from '../weapons/catalogue';

type Row = { kind: 'part'; id: string } | { kind: 'special'; id: string };

/**
 * Pause screen for the arc gauntlet: equip up to three parts and pick a
 * special weapon. Gauges preview the change before you commit to it.
 * Keyboard (W/S or arrows, Enter/Space), gamepad (D-pad, A) and mouse all work.
 */
export class GearMenu {
  readonly el: HTMLDivElement;
  private rows: Row[] = [];
  private cursor = 0;
  open = false;

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.id = 'gear';
    this.el.hidden = true;
    parent.appendChild(this.el);
    game.subscribe(() => {
      if (this.open) this.render();
    });
  }

  toggle() {
    this.open ? this.close() : this.show();
  }

  show() {
    this.open = true;
    this.el.hidden = false;
    if (document.pointerLockElement) document.exitPointerLock();
    sfx.talk();
    this.render();
  }

  close() {
    this.open = false;
    this.el.hidden = true;
  }

  /** Call once per frame while open. */
  update(input: InputState) {
    if (input.menu) {
      this.close();
      return;
    }
    if (!this.rows.length) return;
    if (input.up) this.move(-1);
    if (input.down) this.move(1);
    if (input.confirm || input.firePressed) this.activate(this.rows[this.cursor]);
  }

  private move(d: number) {
    this.cursor = (this.cursor + d + this.rows.length) % this.rows.length;
    sfx.talk();
    this.render();
  }

  private activate(row: Row) {
    if (row.kind === 'part') {
      if (game.parts.includes(row.id)) game.unequipPart(row.id);
      else if (!game.equipPart(row.id)) {
        sfx.hurt();
        return;
      }
    } else game.equipSpecial(row.id);
    sfx.lockOn();
  }

  private render() {
    const owned = PARTS.filter((p) => game.has(p.id));
    this.rows = [...owned.map((p) => ({ kind: 'part' as const, id: p.id })), ...game.specials.map((id) => ({ kind: 'special' as const, id }))];
    this.cursor = Math.min(this.cursor, Math.max(0, this.rows.length - 1));
    const sel = this.rows[this.cursor];

    // Preview: what the gauges become if the highlighted part is toggled.
    const now = gaugesFor(game.parts);
    let next: GaugeSet = now;
    if (sel?.kind === 'part') {
      const on = game.parts.includes(sel.id);
      if (on) next = gaugesFor(game.parts.filter((p) => p !== sel.id));
      else if (game.parts.length < PART_SLOTS) next = gaugesFor([...game.parts, sel.id]);
    }
    const stats = shotStats(next);

    const gauge = (k: (typeof GAUGES)[number]) => {
      const cells = [];
      for (let i = 0; i < GAUGE_MAX; i++) {
        const a = i < now[k];
        const b = i < next[k];
        cells.push(`<i class="${a && b ? 'on' : b ? 'up' : a ? 'down' : ''}"></i>`);
      }
      return `<div class="gauge"><span>${GAUGE_LABEL[k]}</span><div class="cells">${cells.join('')}</div></div>`;
    };

    const slots = [];
    for (let i = 0; i < PART_SLOTS; i++) slots.push(`<div class="slot">${getPart(game.parts[i] ?? '')?.name ?? '—'}</div>`);

    const rowHtml = (r: Row, i: number) => {
      const cls = i === this.cursor ? 'row sel' : 'row';
      if (r.kind === 'part') {
        const p = getPart(r.id)!;
        const on = game.parts.includes(r.id);
        const mods = GAUGES.filter((k) => p.mods[k])
          .map((k) => `<b class="${p.mods[k]! > 0 ? 'plus' : 'minus'}">${GAUGE_LABEL[k]} ${p.mods[k]! > 0 ? '+' : ''}${p.mods[k]}</b>`)
          .join(' ');
        return `<div class="${cls}" data-i="${i}"><span class="mark">${on ? '■' : '□'}</span><span class="nm">${p.name}</span><span class="mods">${mods}</span></div>`;
      }
      const s = getSpecial(r.id)!;
      const on = game.equippedSpecial === r.id;
      const lv = SPECIAL_STATS.map((k) => `${SPECIAL_STAT_LABEL[k]} ${'●'.repeat(game.specialLevel(r.id, k))}${'○'.repeat(SPECIAL_MAX_LEVEL - game.specialLevel(r.id, k))}`).join(' · ');
      return `<div class="${cls}" data-i="${i}"><span class="mark">${on ? '◆' : '◇'}</span><span class="nm">${s.name}</span><span class="mods">${lv}</span></div>`;
    };

    const desc = !sel ? '' : sel.kind === 'part' ? getPart(sel.id)!.desc : getSpecial(sel.id)!.desc;
    const partRows = this.rows.map((r, i) => (r.kind === 'part' ? rowHtml(r, i) : '')).join('');
    const specialRows = this.rows.map((r, i) => (r.kind === 'special' ? rowHtml(r, i) : '')).join('');

    this.el.innerHTML = `
      <div class="panel">
        <div class="title">ARC GAUNTLET</div>
        <div class="cols">
          <div class="left">
            ${GAUGES.map(gauge).join('')}
            <div class="readout">${stats.damage} dmg · ${stats.maxShots} shots · ${stats.range} m · ${(1 / stats.interval).toFixed(1)}/s</div>
            <div class="slots">${slots.join('')}</div>
          </div>
          <div class="right">
            <div class="head">Parts</div>
            ${partRows || '<div class="empty">No parts yet. Buy or refine some at the repair shop.</div>'}
            <div class="head">Special weapon</div>
            ${specialRows || '<div class="empty">None found yet.</div>'}
          </div>
        </div>
        <div class="desc">${desc}</div>
        <div class="hint">W/S or D-pad choose · Enter / A equip · Tab / View close</div>
      </div>`;
    this.el.querySelectorAll<HTMLElement>('.row').forEach((r) =>
      r.addEventListener('click', () => {
        this.cursor = Number(r.dataset.i);
        this.activate(this.rows[this.cursor]);
        this.render();
      }),
    );
  }
}
