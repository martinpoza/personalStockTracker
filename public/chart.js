// One chart for the whole app. "What you paid" is the waterline: value above it
// is green land, value below it is coral under the water.
import { el, svg } from './dom.js';

let nextId = 0;
const time = (day) => Date.parse(`${day}T00:00:00Z`);

function ticks(min, max, count) {
  const rough = (max - min) / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough);
  const out = [];
  for (let i = Math.ceil(min / step); i * step <= max; i++) out.push(i * step || 0);
  return { values: out, step };
}

/** A smooth path through every point that never swings past them (monotone cubic). */
function curve(xy) {
  const n = xy.length;
  const text = ([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`;
  if (n < 3 || n > 130) return xy.map(text).join('L'); // Dense lines need no smoothing.
  const slope = xy.slice(1).map(([x, y], i) => (y - xy[i][1]) / (x - xy[i][0] || 1));
  const tangent = xy.map((_, i) => {
    const a = slope[i - 1] ?? slope[i], b = slope[i] ?? a;
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return xy.slice(1).reduce((path, [x, y], i) => {
    const [x0, y0] = xy[i], third = (x - x0) / 3;
    return `${path}C${text([x0 + third, y0 + tangent[i] * third])} ${text([x - third, y - tangent[i + 1] * third])} ${text([x, y])}`;
  }, text(xy[0]));
}

// Layers inside the land and the reef: how far each reaches from the waterline to the value.
const LAYERS = [1, 0.78, 0.56, 0.35, 0.16];

/**
 * @param points  [{date, value, base|null}] in date order, at least two
 * @param options.small      no axes or hover, for cards
 * @param options.markers    dates to mark on the line
 * @param options.label      text description for screen readers
 * @param options.axis       (number, step between labels) -> axis text
 * @param options.dateLabel  (date, spanDays) -> axis text
 * @param options.tip        point -> array of nodes for the tooltip
 */
export function lineChart(points, options) {
  const root = el('div', { class: options.small ? 'chart small' : 'chart', role: 'img', 'aria-label': options.label });
  if (!options.small) root.tabIndex = 0;
  const id = `chart${nextId++}`;

  let width = 0;
  const draw = () => {
    width = root.clientWidth;
    const height = root.clientHeight;
    if (!width || !height) return;

    const top = options.small ? 8 : 16;
    const bottom = height - (options.small ? 0 : 30);
    const start = time(points[0].date);
    const span = time(points.at(-1).date) - start || 1;
    const all = points.flatMap((p) => (p.base == null ? [p.value] : [p.value, p.base]));
    let min = Math.min(...all);
    let max = Math.max(...all);
    const pad = (max - min || Math.abs(max) || 1) * 0.08;
    min -= pad * (options.small ? 4 : 2); // so there is always some sea under the line
    max += pad;
    const right = options.small ? width - 14 : width - 78; // room for today's end and the axis labels
    const x = (p) => ((time(p.date) - start) / span) * right;
    const y = (v) => bottom - ((v - min) / (max - min)) * (bottom - top);

    const line = curve(points.map((p) => [x(p), y(p.value)]));
    const paid = points.filter((p) => p.base != null);
    let base = '';
    if (paid.length) {
      base = `M${x(paid[0]).toFixed(1)},${y(paid[0].base).toFixed(1)}`;
      for (const p of paid.slice(1)) base += `H${x(p).toFixed(1)}V${y(p.base).toFixed(1)}`;
    }

    const last = points.at(-1);
    const nodes = [svg('path', { class: 'c-ground', d: `M${line}V${y(last.base ?? last.value)}H${width}V${height}H0Z` })];
    if (!options.small) {
      for (const v of ticks(min, max, 4).values) {
        nodes.push(svg('line', { class: 'c-grid', x1: 0, x2: width, y1: y(v), y2: y(v) }));
      }
    }
    if (base) {
      // The sea was there before you bought, so it fills the whole width.
      const level = y(paid[0].base);
      nodes.push(
        svg('linearGradient', { id: `${id}w`, x1: 0, y1: 0, x2: 0, y2: 1 },
          svg('stop', { offset: 0, class: 'c-shallow' }), svg('stop', { offset: 1, class: 'c-deep' })),
        svg('path', { class: 'c-water', fill: `url(#${id}w)`, d: `M0,${level}L${base.slice(1)}H${width}V${height}H0Z` }),
        svg('path', { class: 'c-before', d: `M0,${level}H${x(paid[0])}` }),
      );
    }
    if (paid.length > 1) {
      const x0 = x(paid[0]);
      nodes.push(
        svg('clipPath', { id: `${id}u` }, svg('path', { d: `${base}V0H${x0}Z` })),
        svg('clipPath', { id: `${id}d` }, svg('path', { d: `${base}V${height}H${x0}Z` })),
      );
      // Land is sunlit at the top; reef is lit at the water and darkens with depth.
      const land = svg('g', { 'clip-path': `url(#${id}u)` });
      const reef = svg('g', { 'clip-path': `url(#${id}d)` });
      LAYERS.forEach((reach, i) => {
        const edge = curve(paid.map((p) => [x(p), y(p.base) + (y(p.value) - y(p.base)) * reach]));
        land.append(svg('path', { class: `c-up l${i}`, d: `M${edge}V${height}H${x0}Z` }));
        reef.append(svg('path', { class: `c-down l${i}`, d: `M${edge}V0H${x0}Z` }));
      });
      nodes.push(land, reef);
    }
    if (base) nodes.push(svg('path', { class: 'c-base', d: `${base}H${width}` }));
    if (!options.small) nodes.push(svg('path', { class: 'c-glow', d: `M${line}` }));
    nodes.push(svg('path', { class: 'c-value', d: `M${line}` }));

    for (const date of options.markers ?? []) {
      const p = points.findLast((q) => q.date <= date);
      if (p && date >= points[0].date) {
        nodes.push(svg('circle', { class: 'c-buy', cx: x(p), cy: y(p.value), r: options.small ? 3.5 : 5 }));
      }
    }

    if (!options.small) {
      const { values, step } = ticks(min, max, 4);
      for (const v of values) {
        nodes.push(svg('text', { class: 'c-text', x: width - 10, y: y(v) - 5, 'text-anchor': 'end' }, options.axis(v, step)));
      }
      const count = Math.max(2, Math.min(7, Math.floor(width / 150)));
      const seen = new Set();
      for (let i = 0; i < count; i++) {
        const at = i / (count - 1);
        const text = options.dateLabel(new Date(start + span * at).toISOString().slice(0, 10), span / 864e5);
        if (seen.has(text)) continue;
        seen.add(text);
        nodes.push(svg('text', {
          class: 'c-text', y: height - 9,
          x: i === 0 ? 12 : i === count - 1 ? right : at * right,
          'text-anchor': i === 0 ? 'start' : i === count - 1 ? 'end' : 'middle',
        }, text));
      }
    }

    const picture = svg('svg', { viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' }, ...nodes);
    if (options.small) return root.replaceChildren(picture);

    const cross = svg('line', { class: 'c-cross', y1: top, y2: bottom });
    const dot = svg('circle', { class: 'c-dot', r: 5 });
    const pointer = svg('g', { visibility: 'hidden' }, cross, dot);
    picture.append(pointer);
    const tip = el('div', { class: 'tip', hidden: true });
    root.replaceChildren(picture, tip);

    let index = points.length - 1;
    const show = (i) => {
      index = Math.max(0, Math.min(points.length - 1, i));
      const p = points[index];
      const px = x(p);
      cross.setAttribute('x1', px);
      cross.setAttribute('x2', px);
      dot.setAttribute('cx', px);
      dot.setAttribute('cy', y(p.value));
      pointer.setAttribute('visibility', 'visible');
      tip.hidden = false;
      tip.replaceChildren(...options.tip(p));
      const left = px + 14 + tip.offsetWidth > width ? px - 14 - tip.offsetWidth : px + 14;
      tip.style.left = `${Math.max(8, left)}px`;
    };
    const hide = () => {
      pointer.setAttribute('visibility', 'hidden');
      tip.hidden = true;
    };
    root.onpointermove = root.onpointerdown = (event) => {
      const target = event.clientX - root.getBoundingClientRect().left;
      let best = 0;
      points.forEach((p, i) => {
        if (Math.abs(x(p) - target) < Math.abs(x(points[best]) - target)) best = i;
      });
      show(best);
    };
    root.onpointerleave = root.onblur = hide;
    root.onkeydown = (event) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (step) {
        event.preventDefault();
        show(tip.hidden ? points.length - 1 : index + step);
      } else if (event.key === 'Escape') hide();
    };
  };

  new ResizeObserver(() => { if (root.clientWidth !== width) draw(); }).observe(root);
  return root;
}
