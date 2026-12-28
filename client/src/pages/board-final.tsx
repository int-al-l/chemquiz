// The end of a multiplayer game on the big screen: how the places changed, then the leaderboard.
import {memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState} from 'react';
import type {ReactNode} from 'react';
import {Icon} from '@gravity-ui/uikit';
import {ABOVE, finalTimes, pageSizes} from '../../../shared/final.ts';
import {FINAL} from '../../../shared/proposals.ts';
import {Xmark} from '../icons.ts';
import {tr} from '../i18n.tsx';
import type {Live} from '../live.ts';
import {useStamp} from '../stamp.ts';
import {AVATARS, Main, Second, Stage, fmt} from '../ui.tsx';
import {back, clamp, ease, gridOf, history, mix, outline, pointAt, rnd, rows, tubes, way} from './final-layout.ts';
import type {History, Point, Rows, Tubes} from './final-layout.ts';
import './board-final.css';

type Player = NonNullable<Live['players']>[number];
const NAVY = '#0b1d3a', GLASS = '#eaf5fc', AMBER = '#ffbe5c', MEDALS = [AMBER, '#d3dbe6', '#e8a77c'];
/** Tubes take the background colour of the avatar. */
const COLORS: Record<number, string> = {
  0: '#74c4f4', 12: '#ac5cd4', 13: '#fc6444', 14: '#24d484', 15: '#0484e4', 16: '#fc9c6c', 17: '#8cacfc', 18: '#94ccfc', 19: '#f4a8c0', 20: '#f5e04a', 21: '#04c44c', 22: '#fc9404',
  23: '#fc5474', 24: '#fccc04', 25: '#6cc4fc', 26: '#3cdcd4', 27: '#fc8464', 28: '#f070b5', 29: '#fcd44c', 30: '#fcdc4c', 31: '#04ccbc', 32: '#a4a4fc', 33: '#7494fc', 34: '#046cfc',
};
const colorOf = (p: Player) => COLORS[p.avatar] ?? '#4db5f5';
const pictureOf = (p: Player) => (AVATARS.find((a) => a.id === p.avatar) ?? AVATARS[0]).src;
/** Layers of a tube: share of its thickness, extra on each side, shift up, colour. */
const layersOf = (color: string): [number, number, number, string][] => [[1, 1.2, 0, NAVY], [.7, 0, 0, GLASS], [.5, .6, 0, color], [.1, 0, -2, 'rgba(255,255,255,.75)']];
const GLOW = [20, 16, 12, 8];

function Face({p, size, x = 0}: {p: Player; size: number; x?: number}) {
  // The same rule as in Avatar: only a second copy of an avatar in the room has a number.
  const r = Math.max(7.75, size * .155), at = x + size * .52 - r, up = r - size * .52, picture = useStamp(pictureOf(p));
  return <><image href={picture} x={x - size / 2} y={-size / 2} width={size} height={size} />
    {p.avatarNumber && <g className="fin-face-number"><circle cx={at} cy={up} r={r} fill="#262626" stroke="#fff" strokeWidth="1.5" /><text x={at} y={up + .5} fontSize={r * 1.29} fontWeight="700" fill="#fff" textAnchor="middle">{p.avatarNumber}</text></g>}</>;
}
/** The width of the longest name, in heights of its letters. */
function widestOf(names: string[]) {
  const box = document.createElement('div');
  box.style.cssText = 'position:absolute;visibility:hidden;font-size:100px;font-weight:600;font-variant-numeric:tabular-nums;white-space:pre;line-height:1';
  for (const name of names) { const line = document.createElement('span'); line.style.cssText = 'display:block;width:max-content'; line.textContent = name; box.append(line); }
  document.body.append(box);
  const wide = Math.max(0, ...[...box.children].map((x) => x.getBoundingClientRect().width)) / 100;
  box.remove();
  return wide;
}
/** Cuts a long name with an ellipsis. */
function Name({text, max, ...rest}: {text: string; max: number; x: number; y: number; fontSize: number}) {
  const ref = useRef<SVGTextElement>(null);
  useLayoutEffect(() => {
    const fit = () => {
      const el = ref.current;
      if (!el) return;
      let letters = [...text];
      el.textContent = text;
      while (letters.length > 1 && el.getComputedTextLength() > max) { letters = letters.slice(0, -1); el.textContent = letters.join('').trimEnd() + '…'; }
    };
    fit();
    void document.fonts.ready.then(fit);
  }, [text, max, rest.fontSize]);
  return <text ref={ref} {...rest}>{text}</text>;
}

/** The whole way of every tube. It never changes: the scene opens it from left to right. */
const Ways = memo(function Ways({h, t, list, order, surface, heroes, part}: {h: History; t: Tubes; list: Player[]; order: number[]; surface: Set<number>; heroes: Set<number>; part: 'deep' | 'top'}) {
  if (part === 'deep') return <>{order.filter((i) => !surface.has(i)).map((i) => {
    const d = 'M' + way(h, t, i).map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L');
    return <g key={i} fill="none"><path d={d} stroke="#fff" strokeWidth={t.thin + Math.min(6, t.step)} opacity=".85" /><g opacity=".28"><path d={d} stroke={NAVY} strokeWidth={t.thin * 1.53} /><path d={d} stroke={colorOf(list[i])} strokeWidth={t.thin * .77} /></g></g>;
  })}</>;
  return <>{order.filter((i) => surface.has(i)).map((i) => {
    const pts = way(h, t, i), hero = heroes.has(i);
    return <g key={i} data-i={i}>
      {hero && <g className="fin-glow" opacity="0">{GLOW.map((a) => <path key={a} d={outline(pts, 1, a)} fill="#ffa726" opacity=".13" />)}</g>}
      <path d={outline(pts, 1, hero ? 4 : 3)} fill="#fff" opacity={hero ? 1 : .85} />
      <g className="fin-body">{layersOf(colorOf(list[i])).map(([share, add, dy, fill], k) => <path key={k} d={outline(pts, share, add, dy)} fill={fill} />)}</g></g>;
  })}</>;
});

function Row({p, r, x, y, bubbles}: {p: Player; r: Rows; x: number; y: number; bubbles: number}) {
  const line = (className: string, stroke: string, width: number, dy = 0) => <line className={className} x1={r.from} x2={r.from} y1={dy} y2={dy} stroke={stroke} strokeWidth={width} strokeLinecap="round" />;
  return <g transform={`translate(${x} ${y})`}><g className="fin-row" display="none" fontSize={r.font}>
    {p.place <= 3 && p.score > 0 && <circle cx={r.medal} r={r.medal} fill={MEDALS[p.place - 1]} />}
    <text x={r.medal} y="1" textAnchor="middle">{p.place}</text>
    <g className="fin-own-face"><Face p={p} size={r.avatar} x={r.face} /></g>
    <Name text={p.name} max={r.long} x={r.name} y={1} fontSize={r.font} />
    {line('fin-glass', NAVY, r.tube)}{line('fin-glass', GLASS, r.tube * .76)}{line('fin-fill', colorOf(p), r.tube * .56)}
    {Array.from({length: bubbles}, (_, j) => <circle key={j} className="fin-bubble" fill="rgba(255,255,255,.75)" r={r.tube * (.05 + rnd(j + p.id) * .06)} cy={(rnd(j + p.id * 7) - .5) * r.tube * .3} />)}
    {line('fin-glass', 'rgba(255,255,255,.8)', r.tube * .1, -r.tube * .2)}
    <text className="fin-points" x={r.score} y="1">0</text>
  </g></g>;
}

const set = (el: Element | null | undefined, name: string, value: string | number) => { const v = String(value); if (el && el.getAttribute(name) !== v) el.setAttribute(name, v); };
const show = (el: Element | null | undefined, on: boolean) => { if (el) on ? el.removeAttribute('display') : set(el, 'display', 'none'); };
const n1 = (v: number) => Math.round(v * 10) / 10;

function Scene({players, width, height, still, skip, onShown}: {players: Player[]; width: number; height: number; /** No motion at all. */ still: boolean; /** Starts with the leaderboard. */ skip: boolean; onShown: () => void}) {
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  // Tubes start in the order in which people joined, or the first question would give the winner away.
  const list = players;
  const h = useMemo(() => history(list), [list]);
  const times = useMemo(() => finalTimes(h.n, list.length), [h, list]);
  const best = list[0]?.score ?? 0;
  const heroes = useMemo(() => new Set(FINAL.winnerGlow && best > 0 ? list.flatMap((p, i) => (p.place === 1 && i < ABOVE ? [i] : [])) : []), [list, best]);
  const surface = useMemo(() => new Set(list.flatMap((_, i) => (h.ranks[i].some((r) => r < ABOVE) ? [i] : []))), [h, list]);
  const t = useMemo(() => tubes(width, height, list.length, h.n), [width, height, list, h]);
  const sizes = useMemo(() => pageSizes(list.length), [list]);
  const starts = useMemo(() => sizes.map((_, k) => sizes.slice(0, k).reduce((a, b) => a + b, 0)), [sizes]);
  // The letters may come a moment after the page.
  const [widest, setWidest] = useState(() => widestOf(list.map((p) => p.name)));
  useEffect(() => { void document.fonts.ready.then(() => setWidest(widestOf(list.map((p) => p.name)))); }, [list]);
  const r = useMemo(() => rows(width, height, list.length, sizes[0], best, widest), [width, height, list, sizes, best, widest]);
  const order = useMemo(() => list.map((_, i) => i).reverse(), [list]);
  const ways = !still && !skip;
  const motes = sizes[0] > 24 || sizes.length > 1 ? 3 : 5;

  // One clock for the whole scene: a new window size does not start it again.
  const began = useRef(performance.now());
  const told = useRef(false);
  const cb = useRef(onShown);
  cb.current = onShown;
  useEffect(() => { if (skip || still) began.current = performance.now() - times.ready * 1000; }, [skip, still, times]);

  useLayoutEffect(() => {
    const el = root.current!, one = (s: string) => el.querySelector<HTMLElement & SVGElement>(s), all = <T extends Element = SVGElement>(s: string, from: Element = el) => [...from.querySelectorAll<T>(s)];
    const water = one('.fin-sea'), net = one('.fin-net'), deepBox = one('.fin-ways-deep'), topBox = one('.fin-ways-top'), liveBox = one('.fin-live');
    const byPlayer = (s: string) => { const m = new Map<number, SVGElement>(); for (const g of all(s)) m.set(Number(g.dataset.i), g); return m; };
    const tops = byPlayer('.fin-ways-top g[data-i]'), lives = byPlayer('.fin-live > g'), headBox = one('.fin-heads')!;
    const heads = all('.fin-heads > g[data-i]').map((g) => ({g, i: Number(g.dataset.i), face: g.querySelector('.fin-face'), label: g.querySelector('.fin-label'), points: g.querySelector('.fin-now'), tail: g.querySelectorAll('.fin-tail'), stub: g.querySelectorAll('.fin-stub'), glow: g.querySelector('.fin-halo'), number: g.querySelector('.fin-face-number'), sparks: all('.fin-trail circle', g)}));
    const board = all('.fin-row').map((g) => ({g, own: g.querySelector('.fin-own-face'), glass: all('.fin-glass', g), fill: g.querySelector('.fin-fill'), points: g.querySelector('.fin-points'), bubbles: all('.fin-bubble', g)}));
    const burst = all('.fin-burst circle'), pills = all('.fin-pages g').map((g) => ({g, lines: all('line', g)}));
    const grid = gridOf(t), {n} = h;
    // Each new shade draws all the tubes again, so a big game fades in fewer steps.
    const shades = surface.size > 24 ? 7 : 50;
    let sorted = -1;

    const drawTubes = (now: number, u: number, q: number, out: number, tail: number) => {
      const hx = t.x(u), cut = u >= n ? n * grid : Math.max(0, Math.floor(u * grid + 1e-6) - 2);
      const gone = tail >= n * 1.035;
      const left = tail > 0 ? t.x(tail) : 0;
      // A window slides over a picture that stands still, so the picture is not drawn again.
      for (const [box, edge] of [[deepBox, hx], [topBox, t.x(cut / grid)]] as const) if (box) {
        const by = n1(u >= n ? left : edge - width);
        box.style.transform = `translateX(${by}px)`; (box.firstElementChild as SVGElement).style.transform = `translateX(${-by}px)`;
        box.style.visibility = gone ? 'hidden' : '';
      }
      if (liveBox) { liveBox.style.clipPath = left ? `inset(0 0 0 ${n1(left)}px)` : ''; liveBox.style.visibility = gone ? 'hidden' : ''; }
      // Whoever stands higher after this question is drawn over the others.
      if (sorted !== q) {
        sorted = q;
        const line = list.map((_, i) => i).sort((a, b) => Number(heroes.has(a)) - Number(heroes.has(b)) || h.ranks[b][q] - h.ranks[a][q]);
        for (const m of [tops, lives]) for (const i of line) { const g = m.get(i); if (g) g.parentNode!.appendChild(g); }
        const byId = new Map(heads.map((x) => [x.i, x.g]));
        for (const i of line) headBox.appendChild(byId.get(i)!);
      }
      const light = ease((u / n - .5) / .2);
      for (const i of surface) {
        const place = h.rank(i, u), pale = heroes.has(i) ? 1 : Math.round(t.pale(place) * shades) / shades, g = tops.get(i)!, l = lives.get(i)!;
        set(g.querySelector('.fin-body'), 'opacity', pale);
        const start = Math.max(0, cut - (pale < 1 ? 0 : 1)), pts: Point[] = [];
        for (let k = Math.max(0, start - 1); k / grid < u; k++) pts.push(pointAt(h, t, i, k / grid));
        const y = t.y(place), thick = t.thick(place);
        pts.push([hx, y, thick], [hx + t.edge, y, thick]);
        const skipped = start > 0 ? 1 : 0, paths = l.children;
        let at = 0;
        if (heroes.has(i)) { set(g.querySelector('.fin-glow'), 'opacity', n1(light * 10) / 10); for (const a of GLOW) { set(paths[at], 'opacity', (.13 * light).toFixed(3)); set(paths[at++], 'd', outline(pts, 1, a, 0, start > 0 ? 2 : 0)); } }
        set(paths[at++], 'd', outline(pts, 1, heroes.has(i) ? 4 : 3, 0, skipped));
        for (const [share, add, dy] of layersOf('')) { set(paths[at], 'opacity', pale); set(paths[at++], 'd', outline(pts, share, add, dy, skipped)); }
      }
      if (water) water.style.transform = `translateY(${n1(out * (height - t.waterY + 30))}px)`;
      if (net) net.style.opacity = String(1 - out);
      for (const {i, points} of heads) { if (h.rank(i, u) < ABOVE) { const v = fmt(Math.round(h.score(i, u))); if (points && points.textContent !== v) points.textContent = v; } }
    };

    const paint = (now: number) => {
      const flying = now < times.ready && ways, u = clamp((now - times.start) / times.step, 0, n), q = Math.min(n, Math.floor(u) + 1);
      const out = ease((now - times.end - .9) / 1), tail = n * 1.04 * ease((now - times.drain) / 1.1);
      const tubesOn = ways && now < times.drain + 1.3;
      if (ways) { el.classList.toggle('fin-over', !tubesOn); if (tubesOn) drawTubes(now, u, q, out, tail); }

      // Avatars ride on the tubes, then fly to the first page of the leaderboard.
      if (ways) for (const x of heads) {
        const place = h.rank(x.i, u), k = t.deep(place), hero = heroes.has(x.i), onPage = x.i < sizes[0];
        const go = onPage ? ease((now - times.fly - times.gap * (sizes[0] - 1 - x.i)) / .8) : 0;
        show(x.g, flying && go < 1 && (onPage || out < 1));
        if (!flying || go >= 1) continue;
        const goal = r.place(x.i), hx = t.x(u) + t.head(place), size = mix(t.size(place), r.avatar, go) * (hero ? 1 + .22 * Math.sin(clamp((now - times.end + .2) / .7) * Math.PI) : 1);
        const line = mix(t.y(place), goal.y, go), y = Math.max(Math.min(line, size / 2 + 4), line - Math.sin(go * Math.PI) * 70) + (onPage ? 0 : out * 8);
        if (!onPage) set(x.g, 'opacity', (1 - out).toFixed(2));
        set(x.g, 'transform', `translate(${n1(mix(hx, goal.x + r.face, go))} ${n1(y)})`);
        set(x.face, 'transform', `scale(${(size / 54).toFixed(3)})`);
        show(x.number, k < .5);
        const text = (1 - clamp(k / .6)) * clamp(1 - (now - times.end - .8) / .5);
        show(x.label, text > 0); set(x.label, 'opacity', text.toFixed(2));
        for (const line of x.tail) { show(line, k > .5 && now < times.end + .8); set(line, 'x1', n1(30 - t.head(place))); }
        for (const line of x.stub) { show(line, now < times.end + .8); set(line, 'x1', n1(-t.head(place))); set(line, 'x2', n1(34 - t.head(place))); }
        if (hero) set(x.glow, 'opacity', (ease((u / n - .5) / .2) * (1 - go)).toFixed(2));
        const run = hero && u > n * .46 && u < n;
        x.sparks.forEach((dot, j) => { show(dot, run); if (!run) return; const a = (now * 1.4 + rnd(j)) % 1; set(dot, 'cx', n1(-30 - a * 46)); set(dot, 'cy', n1((rnd(j + 20) - .5) * 46 + a * 14)); set(dot, 'r', n1(4.5 * (1 - a))); });
      }

      // Pages turn by themselves once the first one is there.
      const hold = FINAL.pageSeconds, since = now - times.shown, many = sizes.length;
      const page = many > 1 ? Math.max(0, Math.floor(since / hold)) % many : 0, before = (page + many - 1) % many, part = many > 1 && since > 0 ? since % hold : 0;
      const turning = many > 1 && since >= hold && !still;
      board.forEach((x, i) => {
        const own = starts.findLastIndex((s) => i >= s), k = i - starts[own], spot = r.place(k), p = list[i];
        let on = own === page, squeeze = 1, grown = 1, filled = 1;
        if (turning && part < 1.6) {
          const a = clamp((part - .1 - spot.col * .16 - spot.line * .035) / .5), first = a < .5;
          on = own === (first ? before : page);
          squeeze = Math.max(.01, Math.abs(Math.cos(a * Math.PI)));
          filled = first ? 1 - a * 2 : back(((part - .1 - spot.col * .16 - spot.line * .035) / .5 - 1) / 2.2);
        } else if (now < times.ready) {
          const mine = now - times.fly - times.gap * (sizes[0] - 1 - k);
          grown = ease((mine - .55) / .4); filled = back((mine - .8) / 1.3); on = on && grown > 0;
          show(x.own, mine >= .8 || !ways);
        } else show(x.own, true);
        show(x.g, on);
        if (!on) return;
        set(x.g, 'opacity', n1(grown * 10) / 10); set(x.g, 'transform', squeeze === 1 ? 'scale(1)' : `scale(1 ${squeeze.toFixed(3)})`);
        const top = FINAL.fullTube === 'page' ? list[starts[own]].score : best, share = top > 0 ? p.score / top : 0, wide = r.length * Math.min(1, share * Math.max(0, filled));
        for (const line of x.glass) set(line, 'x2', n1(r.from + Math.max(.1, r.length * grown)));
        show(x.fill, wide > .5); set(x.fill, 'x2', n1(r.from + wide));
        x.bubbles.forEach((dot, j) => { show(dot, wide > r.tube * .5); set(dot, 'cx', n1(r.from + ((still ? 0 : now * (.12 + rnd(j + k) * .12)) + rnd(j * 3 + k)) % 1 * wide)); });
        const v = fmt(Math.round(p.score * clamp((now - times.fly - times.gap * (sizes[0] - 1 - k) - .8) / 1.1)));
        if (x.points!.textContent !== v) x.points!.textContent = v;
      });
      pills.forEach(({g, lines}, k) => {
        const wide = k === page ? 54 : 0;
        set(g, 'transform', `translate(${60 + k * 32 + (k > page ? 54 : 0)} ${n1(height - 42)})`); set(g, 'opacity', clamp((now - times.shown) / .4).toFixed(2));
        set(lines[0], 'x2', wide + .1); set(lines[1], 'x2', wide + .1); show(lines[2], wide > 0); set(lines[2], 'x2', n1(still ? wide : wide * part / hold + .1));
      });
      const boom = (now - times.fly - times.gap * (sizes[0] - 1) - 1.5) / 1.1, goal = r.place(0);
      burst.forEach((dot, j) => {
        const on = ways && best > 0 && boom > 0 && boom < 1; show(dot, on); if (!on) return;
        const angle = j / 26 * Math.PI * 2 + rnd(j), far = (60 + rnd(j + 4) * 130) * (1 - (1 - boom) * (1 - boom));
        set(dot, 'cx', n1(goal.x + r.face + Math.cos(angle) * far)); set(dot, 'cy', n1(goal.y + Math.sin(angle) * far + 60 * boom * boom)); set(dot, 'opacity', (1 - boom).toFixed(2));
      });
      if (now >= times.shown && !told.current) { told.current = true; cb.current(); }
    };

    let frame = 0, last = 0;
    const loop = (time: number) => {
      frame = requestAnimationFrame(loop);
      const now = (time - began.current) / 1000;
      // The leaderboard is almost still: half the frames are enough. A still one changes only with a page.
      if (now > times.ready && time - last < (still ? 250 : 30)) return;
      last = time;
      paint(Math.max(0, now));
    };
    paint(Math.max(0, (performance.now() - began.current) / 1000));
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [h, t, r, times, ways, still, list, width, height]);

  const s = t.scale, box = {width, height, viewBox: `0 0 ${width} ${height}`};
  const wave = (y: number) => { let d = `M0 ${height + 40}`; for (let x = 0; x <= width + 460; x += 20) d += `L${x} ${n1(y + Math.sin(x / 70) * 5)}`; return `${d}L${width + 460} ${height + 40}Z`; };
  return <div ref={root} className="final-scene" role="img" aria-label={tr('Game results', 'Итоги игры')}>
    {ways && <>
      {t.water && <div className="fin-sea">
        <svg width={width + 460} height={height + 40} className="fin-wave"><defs><linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={t.waterY - 6} y2={height}><stop stopColor="#cfeaff" /><stop offset="1" stopColor="#5fb4ee" /></linearGradient></defs><path d={wave(t.waterY)} fill={`url(#${id})`} /></svg>
        <svg width={width + 460} height={height + 40} className="fin-wave fin-two-wave"><path d={wave(t.waterY + 10)} fill="rgba(255,255,255,.12)" /></svg>
        <svg {...box} className="fin-air">{Array.from({length: 26}, (_, i) => <circle key={i} cx={rnd(i + 9) * width} cy={height + 8} r={2 + rnd(i + 3) * 5} fill="rgba(255,255,255,.35)" style={{'--up': `${-(height - t.waterY - 14)}px`, animationDuration: `${n1((height - t.waterY) / (18 + rnd(i) * 26))}s`, animationDelay: `${-n1(rnd(i + 50) * 12)}s`} as React.CSSProperties} />)}</svg>
      </div>}
      <svg {...box} className="fin-net">{Array.from({length: h.n}, (_, k) => k + 1).filter((k) => k % t.labels === 0 || k === h.n && (k % t.labels > t.labels / 2)).map((k) => <g key={k}><line x1={t.x(k)} x2={t.x(k)} y1="54" y2={height - 56} stroke="rgba(11,29,58,.09)" strokeWidth="2" /><text x={t.x(k)} y="36" fontSize="18" fill="#666" textAnchor="middle">{k}</text></g>)}</svg>
      <div className="fin-ways-deep"><svg {...box}><Ways part="deep" {...{h, t, list, order, surface, heroes}} /></svg></div>
      <div className="fin-ways-top"><svg {...box}><Ways part="top" {...{h, t, list, order, surface, heroes}} /></svg></div>
      <svg {...box} className="fin-live">{order.filter((i) => surface.has(i)).map((i) => <g key={i} data-i={i}>
        {heroes.has(i) && GLOW.map((a) => <path key={a} fill="#ffa726" />)}<path fill="#fff" opacity={heroes.has(i) ? 1 : .85} />{layersOf(colorOf(list[i])).map(([, , , fill], k) => <path key={k} fill={fill} />)}</g>)}</svg>
    </>}
    <svg {...box} className="front">
      {!still && <defs><radialGradient id={`${id}g`}><stop stopColor={AMBER} /><stop offset="1" stopColor={AMBER} stopOpacity="0" /></radialGradient></defs>}
      {list.map((p, i) => { const own = starts.findLastIndex((x) => i >= x), at = r.place(i - starts[own]); return <Row key={p.id} p={p} r={r} x={at.x} y={at.y} bubbles={motes} />; })}
      <g className="fin-heads">{ways && order.map((i) => { const p = list[i]; return <g key={p.id} data-i={i}>
        {heroes.has(i) && <><circle className="fin-halo" r={70 * s} fill={`url(#${id}g)`} opacity="0" /><g className="fin-trail">{Array.from({length: 9}, (_, j) => <circle key={j} fill={j % 2 ? AMBER : '#fff'} />)}</g></>}
        {!surface.has(i) && <g opacity=".28">{t.step > 4 && <line className="fin-stub" stroke={NAVY} strokeWidth={t.thin * 1.1} />}<line className="fin-stub" stroke={colorOf(p)} strokeWidth={t.thin * .77} /></g>}
        {!heroes.has(i) && t.water && <>{t.step > 4 && <line className="fin-tail" x2="0" stroke={NAVY} strokeWidth="3" />}<line className="fin-tail" x2="0" stroke={colorOf(p)} strokeWidth={Math.min(2, t.thin)} /></>}
        <g className="fin-label"><Name text={p.name} max={t.name} x={38 * s} y={-10 * s} fontSize={19 * s} /><text className="fin-now" x={38 * s} y={12 * s} fontSize={17 * s} fontWeight="500" fill="#555">0</text></g>
        <g className="fin-face"><Face p={p} size={54} /></g></g>; })}</g>
      {sizes.length > 1 && <g className="fin-pages" strokeLinecap="round">{sizes.map((_, k) => <g key={k} opacity="0"><line x1="0" stroke={NAVY} strokeWidth="18" /><line x1="0" stroke={GLASS} strokeWidth="12" /><line x1="0" stroke="#4db5f5" strokeWidth="8" /></g>)}</g>}
      {ways && <g className="fin-burst">{Array.from({length: 26}, (_, j) => <circle key={j} display="none" r={3 + rnd(j + 8) * 5} fill={j % 3 ? colorOf(list[0]) : AMBER} />)}</g>}
    </svg>
  </div>;
}

export function BoardFinal({s, replay, onStart, shown, again, close}: {s: Live; /** false: the page was opened or reloaded after the game. */ replay: boolean; onStart: () => void; shown: () => void; again: () => void; close: () => void}) {
  // The result does not change any more, while the server may repeat it when somebody leaves.
  const [players] = useState(() => s.players!);
  const [still, setStill] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [skip, setSkip] = useState(!replay);
  useEffect(onStart, []);
  useEffect(() => { const m = matchMedia('(prefers-reduced-motion: reduce)'), f = () => setStill(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  const scene = (width: number, height: number): ReactNode => <>
    {players.length > 0 && <Scene {...{players, width, height, still, skip}} onShown={shown} />}
    <button type="button" className="cross plain" aria-label={tr('Leave game', 'Выйти из игры')} onClick={close}><Icon data={Xmark} size={28} /></button>
    <div className="final-buttons">{FINAL.leaderboardButton && !skip && !still && <Second onClick={() => setSkip(true)}>{tr('Leaderboard', 'Рейтинг')}</Second>}<Main onClick={again}>{tr('Play again', 'Сыграть ещё раз')}</Main></div></>;
  return <Stage className="final">{scene}</Stage>;
}
