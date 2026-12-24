import './shop.css';
import { game } from '../state';
import { GAUGES, GAUGE_LABEL, GAUGE_MAX, BASE_GAUGES, getPart, getSpecial, nextUpgradeCost, SPECIALS, SPECIAL_STATS, SPECIAL_STAT_LABEL, SPECIAL_MAX_LEVEL } from '../weapons/catalogue';
import { JUNK, junkById, nameOf, RECIPES, rewardDesc, rewardName, STOCK, type Recipe, type Reward } from './catalog';
import { shopSfx } from './sounds';

export type Tab = 'buy' | 'refine' | 'sell';
const TABS: Tab[] = ['buy', 'refine', 'sell'];
const TAB_LABEL: Record<Tab, string> = { buy: 'BUY', refine: 'REFINE', sell: 'SELL JUNK' };

interface Row {
  key: string;
  icon: string;
  name: string;
  tag?: string;
  price: string;
  short: boolean;
  dim: boolean;
  detail: () => string;
  action: { label: string; enabled: boolean; run: () => void } | null;
}

export interface ShopHooks {
  /** Something bought or refined: apply it (life refill etc.). */
  granted(reward: Reward): void;
  /** Ask the press to slam (refines only). */
  refined(): void;
  closed(): void;
}

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

/** Is a reward something you already have, so it can't be bought again? */
function alreadyHave(r: Reward) {
  if (r.kind === 'special') return game.hasSpecial(r.id);
  if (r.kind === 'special-level') return !game.hasSpecial(r.id) || game.specialLevel(r.id, r.stat) >= SPECIAL_MAX_LEVEL;
  return game.has(r.id);
}

export function grant(r: Reward) {
  if (r.kind === 'special') game.unlockSpecial(r.id);
  else if (r.kind === 'special-level') game.setSpecialLevel(r.id, r.stat, game.specialLevel(r.id, r.stat) + 1);
  else game.give(r.id);
}

/** A recipe shows once you hold any of its parts, or have made it before. */
export function recipeKnown(r: Recipe) {
  return game.flag(`recipe.${r.id}`) === true || Object.keys(r.needs).some((id) => game.has(id));
}
export function recipeReady(r: Recipe) {
  return Object.entries(r.needs).every(([id, n]) => game.count(id) >= n);
}
/** Recipes you could start, with the ones you can finish first. */
export function knownRecipes() {
  return RECIPES.filter((r) => recipeKnown(r) && !alreadyHave(r.makes) && (!r.requires || game.has(r.requires)));
}

function iconFor(r: Reward) {
  if (r.kind !== 'item') return '#c0392b';
  if (r.id.startsWith('part.')) return '#3a6a8a';
  if (r.id.startsWith('junk.')) return hex(junkById.get(r.id)?.color ?? 0x888888);
  return '#c9a040';
}

/** Gauge bars: what a part does to the bare gauntlet. */
function gaugeHtml(partId: string) {
  const p = getPart(partId);
  if (!p) return '';
  let html = '<div class="gauges">';
  for (const g of GAUGES) {
    const base = BASE_GAUGES[g];
    const d = p.mods[g] ?? 0;
    const after = Math.max(0, Math.min(GAUGE_MAX, base + d));
    let bars = '';
    for (let i = 0; i < GAUGE_MAX; i++) {
      const cls = i < Math.min(base, after) ? 'on' : i < after ? 'up' : i < base ? 'down' : '';
      bars += `<i class="${cls}"></i>`;
    }
    html += `<span>${GAUGE_LABEL[g]}</span><div class="gauge">${bars}</div><span class="delta ${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${d > 0 ? '+' + d : d < 0 ? d : ''}</span>`;
  }
  return html + '</div>';
}

function specialLevelHtml(id: string) {
  const s = getSpecial(id);
  if (!s) return '';
  return `<div class="needs">${SPECIAL_STATS.map((st) => `<div class="need"><span>${SPECIAL_STAT_LABEL[st]}</span><b>${'\u25a0'.repeat(game.specialLevel(id, st))}${'\u25a1'.repeat(SPECIAL_MAX_LEVEL - game.specialLevel(id, st))}</b></div>`).join('')}</div>`;
}

function rewardDetail(r: Reward) {
  let html = '';
  if (r.kind === 'item' && r.id.startsWith('part.')) html += gaugeHtml(r.id) + '<div class="desc" style="font-size:12px;opacity:.7">Bars show the change to a bare gauntlet. Equip parts from the pause menu.</div>';
  if (r.kind === 'special-level') html += specialLevelHtml(r.id);
  return html;
}

/**
 * The counter screen: buy off the shelf, refine junk into parts, or sell
 * junk for pocket change. Mouse, keyboard and controller all work.
 */
export class ShopScreen {
  readonly el: HTMLElement;
  private tab: Tab = 'buy';
  private sel = 0;
  private rows: Row[] = [];
  private keeperLine = '';
  private unsub: (() => void) | null = null;
  private pad = { up: false, down: false, lb: false, rb: false, a: false, b: false };
  private lastStick = 0;
  open = false;

  constructor(private hooks: ShopHooks) {
    this.el = document.createElement('div');
    this.el.id = 'shop';
    this.el.hidden = true;
    document.body.appendChild(this.el);
    window.addEventListener('keydown', (e) => this.onKey(e));
  }

  show(tab: Tab, line: string) {
    this.tab = tab;
    this.sel = 0;
    this.keeperLine = line;
    this.open = true;
    this.el.hidden = false;
    // A button still held from the talk that opened the shop must not buy anything.
    const pad = [...(navigator.getGamepads?.() ?? [])].find((g) => g?.connected);
    const held = (i: number) => pad?.buttons[i]?.pressed ?? false;
    this.pad = { up: held(12), down: held(13), lb: held(4) || held(14), rb: held(5) || held(15), a: held(0), b: held(1) };
    if (document.pointerLockElement) document.exitPointerLock();
    this.unsub = game.subscribe(() => this.render());
    shopSfx.open();
    this.render();
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this.el.hidden = true;
    this.unsub?.();
    this.unsub = null;
    this.hooks.closed();
  }

  private say(line: string) {
    this.keeperLine = line;
    const k = this.el.querySelector('.keeper');
    if (k) k.textContent = `\u201c${line}\u201d`;
  }

  private stamp(text: string) {
    const s = this.el.querySelector('.stamp') as HTMLElement | null;
    if (!s) return;
    s.textContent = text;
    s.classList.remove('go');
    void s.offsetWidth;
    s.classList.add('go');
  }

  private onKey(e: KeyboardEvent) {
    if (!this.open || (e.repeat && (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyF'))) return;
    const k = e.code;
    if (k === 'Escape' || k === 'Backspace' || k === 'Tab') {
      e.preventDefault();
      if (k === 'Tab') this.switchTab(e.shiftKey ? -1 : 1);
      else this.close();
    } else if (k === 'ArrowUp' || k === 'KeyW') this.move(-1);
    else if (k === 'ArrowDown' || k === 'KeyS') this.move(1);
    else if (k === 'ArrowLeft' || k === 'KeyA' || k === 'KeyQ') this.switchTab(-1);
    else if (k === 'ArrowRight' || k === 'KeyD' || k === 'KeyE') this.switchTab(1);
    else if (k === 'Enter' || k === 'Space' || k === 'KeyF') {
      e.preventDefault();
      this.activate();
    }
  }

  /** Controller: D-pad / stick to move, LB/RB tabs, A to act, B to leave. */
  pollGamepad() {
    if (!this.open) return;
    const pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected);
    if (!pad) return;
    const b = (i: number) => pad.buttons[i]?.pressed ?? false;
    const stick = pad.axes[1] ?? 0;
    const now = performance.now();
    const up = b(12) || (stick < -0.6 && now - this.lastStick > 180);
    const down = b(13) || (stick > 0.6 && now - this.lastStick > 180);
    if (stick < -0.6 || stick > 0.6) {
      if (up || down) this.lastStick = now;
    } else this.lastStick = 0;
    const state = { up, down, lb: b(4) || b(14), rb: b(5) || b(15), a: b(0), b: b(1) };
    if (state.up && !this.pad.up) this.move(-1);
    if (state.down && !this.pad.down) this.move(1);
    if (state.lb && !this.pad.lb) this.switchTab(-1);
    if (state.rb && !this.pad.rb) this.switchTab(1);
    if (state.a && !this.pad.a) this.activate();
    if (state.b && !this.pad.b) this.close();
    this.pad = state;
  }

  private move(d: number) {
    if (!this.rows.length) return;
    this.sel = (this.sel + d + this.rows.length) % this.rows.length;
    shopSfx.move();
    this.render();
    this.el.querySelector('.row.sel')?.scrollIntoView({ block: 'nearest' });
  }

  private switchTab(d: number) {
    this.tab = TABS[(TABS.indexOf(this.tab) + d + TABS.length) % TABS.length];
    this.sel = 0;
    shopSfx.move();
    this.say(
      this.tab === 'refine'
        ? knownRecipes().length
          ? 'Let\u2019s see what you dragged in.'
          : 'Bring me junk. Springs, gears, lenses. Anything that rattles.'
        : this.tab === 'sell'
          ? 'Selling? Sure, but that stuff\u2019s worth more if I work on it.'
          : 'Have a look. Everything works. Mostly.',
    );
    this.render();
  }

  private activate() {
    const row = this.rows[this.sel];
    if (row?.action?.enabled) row.action.run();
    else if (row) {
      shopSfx.denied();
      this.say(row.short ? 'You\u2019re a bit short, kid.' : 'Can\u2019t do that one yet.');
    }
  }

  private buildRows(): Row[] {
    if (this.tab === 'buy') return this.buyRows();
    if (this.tab === 'refine') return this.refineRows();
    return this.sellRows();
  }

  private buyRows(): Row[] {
    const rows: Row[] = [];
    for (const s of STOCK) {
      const have = !s.consumable && alreadyHave(s.makes);
      const short = game.chits < s.price;
      rows.push({
        key: s.id,
        icon: iconFor(s.makes),
        name: s.name,
        tag: have ? 'OWNED' : s.consumable && game.count(s.id) ? `\u00d7${game.count(s.id)}` : undefined,
        price: have ? '\u2014' : `${s.price}`,
        short: !have && short,
        dim: have,
        detail: () => `<div class="name">${esc(s.name)}</div><div class="desc">${esc(s.desc)}</div>${rewardDetail(s.makes)}`,
        action: have
          ? null
          : {
              label: `BUY \u2014 ${s.price} CHITS`,
              enabled: !short,
              run: () => this.buy(s.name, s.price, s.makes),
            },
      });
    }
    // Upgrades for specials you own, at the catalogue's price.
    for (const sp of SPECIALS) {
      if (!game.hasSpecial(sp.id)) continue;
      for (const st of SPECIAL_STATS) {
        const lvl = game.specialLevel(sp.id, st);
        const cost = nextUpgradeCost(sp, lvl);
        const reward: Reward = { kind: 'special-level', id: sp.id, stat: st };
        const name = `${sp.name}: ${SPECIAL_STAT_LABEL[st]} ${cost === null ? 'MAX' : `Lv ${lvl + 1}`}`;
        rows.push({
          key: `${sp.id}.${st}`,
          icon: '#c0392b',
          name,
          price: cost === null ? '\u2014' : `${cost}`,
          short: cost !== null && game.chits < cost,
          dim: cost === null,
          detail: () => `<div class="name">${esc(name)}</div><div class="desc">${esc(rewardDesc(reward))}</div>${specialLevelHtml(sp.id)}`,
          action:
            cost === null
              ? null
              : { label: `UPGRADE \u2014 ${cost} CHITS`, enabled: game.chits >= cost, run: () => this.buy(name, cost, reward) },
        });
      }
    }
    return rows;
  }

  private buy(name: string, price: number, reward: Reward) {
    if (!game.spendChits(price)) {
      shopSfx.denied();
      this.say('You\u2019re a bit short, kid.');
      return;
    }
    grant(reward);
    this.hooks.granted(reward);
    shopSfx.buy();
    this.stamp('SOLD!');
    this.say(pick([`${name}. Good choice. No refunds.`, 'Pleasure doing business.', 'If it breaks, it was like that when you bought it.']));
  }

  private refineRows(): Row[] {
    return knownRecipes()
      .sort((a, b) => Number(recipeReady(b)) - Number(recipeReady(a)))
      .map((r) => {
        const ready = recipeReady(r);
        const reveal = ready || game.flag(`recipe.${r.id}`) === true;
        const name = reveal ? rewardName(r.makes) : 'Something useful?';
        const short = game.chits < r.fee;
        return {
          key: r.id,
          icon: reveal ? iconFor(r.makes) : '#8a7a60',
          name,
          tag: ready ? 'READY' : undefined,
          price: `${r.fee}`,
          short: ready && short,
          dim: !ready,
          detail: () => {
            const needs = Object.entries(r.needs)
              .map(([id, n]) => {
                const have = game.count(id);
                return `<div class="need ${have >= n ? '' : 'miss'}"><span>${esc(nameOf(id))}</span><b>${have} / ${n}</b></div>`;
              })
              .join('');
            return reveal
              ? `<div class="name">${esc(name)}</div><div class="desc">${esc(rewardDesc(r.makes))}</div>${rewardDetail(r.makes)}<div class="pitch">\u201c${esc(r.pitch)}\u201d</div><div class="needs">${needs}</div><div class="desc">Dobbin\u2019s fee: <b>${r.fee} Chits</b></div>`
              : `<div class="name">Something useful?</div><div class="pitch">\u201cHmm. I could do something with this, if you found the rest.\u201d</div><div class="needs">${needs}</div>`;
          },
          action: { label: ready ? `REFINE \u2014 ${r.fee} CHITS` : 'MISSING PARTS', enabled: ready && !short, run: () => this.refine(r) },
        };
      });
  }

  private refine(r: Recipe) {
    if (!recipeReady(r) || !game.spendChits(r.fee)) {
      shopSfx.denied();
      return;
    }
    for (const [id, n] of Object.entries(r.needs)) game.take(id, n);
    game.setFlag(`recipe.${r.id}`);
    grant(r.makes);
    this.hooks.granted(r.makes);
    this.hooks.refined();
    shopSfx.press();
    shopSfx.reveal();
    this.stamp('REFINED!');
    this.say(`There. ${rewardName(r.makes)}. Who knew, right?`);
    this.sel = 0;
  }

  private sellRows(): Row[] {
    const held = JUNK.filter((j) => game.has(j.id));
    return held.map((j) => {
      const useful = RECIPES.some((r) => j.id in r.needs);
      return {
        key: j.id,
        icon: hex(j.color),
        name: j.name,
        tag: `\u00d7${game.count(j.id)}`,
        price: `+${j.sell}`,
        short: false,
        dim: false,
        detail: () =>
          `<div class="name">${esc(j.name)}</div><div class="desc">${esc(j.blurb)}</div>${useful ? '<div class="pitch">\u201cYou sure? I can turn that into something.\u201d</div>' : ''}<div class="desc">Dobbin pays <b>${j.sell} Chits</b> each.</div>`,
        action: {
          label: `SELL ONE \u2014 +${j.sell}`,
          enabled: true,
          run: () => {
            if (!game.take(j.id)) return;
            game.addChits(j.sell);
            shopSfx.buy();
            this.say(pick(['Into the bin it goes.', 'One person\u2019s junk...', 'I\u2019ll find a use for it. Eventually.']));
          },
        },
      };
    });
  }

  private render() {
    if (!this.open) return;
    this.rows = this.buildRows();
    this.sel = Math.max(0, Math.min(this.sel, this.rows.length - 1));
    const counts: Record<Tab, number> = {
      buy: 0,
      refine: knownRecipes().filter(recipeReady).length,
      sell: JUNK.filter((j) => game.has(j.id)).length,
    };
    const list = this.rows.length
      ? this.rows
          .map(
            (r, i) =>
              `<div class="row ${i === this.sel ? 'sel' : ''} ${r.dim ? 'dim' : ''}" data-i="${i}"><span class="ico" style="background:${r.icon}"></span><span>${esc(r.name)}${r.tag ? `<span class="tag">${r.tag}</span>` : ''}</span><span class="price ${r.short ? 'short' : ''}">${r.price}</span></div>`,
          )
          .join('')
      : `<div class="empty">${
          this.tab === 'refine'
            ? 'Nothing to work with yet.<br>Pick up any junk you see glinting around town and in the ruins. Dobbin can turn most of it into something real.'
            : 'Your pockets are empty.'
        }</div>`;
    const row = this.rows[this.sel];
    this.el.innerHTML = `
      <div class="board">
        <div class="head">
          <div class="title">THE RATTLETRAP</div>
          <div class="keeper">\u201c${esc(this.keeperLine)}\u201d</div>
          <div class="wallet">\u25c8 ${game.chits}</div>
        </div>
        <div class="tabs">
          ${TABS.map((t) => `<button class="tab ${t === this.tab ? 'on' : ''}" data-tab="${t}">${TAB_LABEL[t]}${counts[t] ? `<span class="n">${counts[t]}</span>` : ''}</button>`).join('')}
          <span class="hint-keys">A/D or LB/RB: tabs \u00b7 W/S: choose \u00b7 Enter/A: confirm \u00b7 Esc/B: leave</span>
        </div>
        <div class="body">
          <div class="list">${list}</div>
          <div class="detail">${row ? row.detail() : ''}${row?.action ? `<button class="action" ${row.action.enabled ? '' : 'disabled'}>${row.action.label}</button>` : ''}</div>
        </div>
        <div class="foot"><span>Dobbin Wick, proprietor</span><span>All sales final. All refunds imaginary.</span></div>
        <div class="stamp"></div>
      </div>`;
    this.el.querySelectorAll<HTMLElement>('.row').forEach((r) =>
      r.addEventListener('click', () => {
        const i = Number(r.dataset.i);
        if (i === this.sel) this.activate();
        else {
          this.sel = i;
          shopSfx.move();
          this.render();
        }
      }),
    );
    this.el.querySelectorAll<HTMLElement>('.tab').forEach((t) =>
      t.addEventListener('click', () => {
        this.switchTab(TABS.indexOf(t.dataset.tab as Tab) - TABS.indexOf(this.tab));
      }),
    );
    this.el.querySelector('.action')?.addEventListener('click', () => this.activate());
  }
}

function pick<T>(a: T[]) {
  return a[Math.floor(Math.random() * a.length)];
}
