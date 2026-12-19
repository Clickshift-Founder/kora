// Nature backgrounds drawn in code (no stock, no licence, no faces): the base for Kora's faceless videos and nature cards
// (Emmanuel, 2026-12-19: "even nature background can be used to push real value, like faceless videos").
// scene(name, W, H, seed) → the inside of an SVG. particles(name, W, H, seed) → a see-through layer that tiles vertically,
// so ffmpeg can scroll it (rain falls, dust and fireflies rise, stars drift) and the picture is alive.
const SCENES = ['sunrise', 'ocean', 'mountains', 'forest', 'stars', 'rain', 'dunes'];
const rng = (seed) => { let a = (Number(seed) || 1) >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const sky = (id, stops) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
// A ridge line from left to right, closed at the bottom. rough = height of the bumps.
function ridge(r, W, H, y, rough, steps, fill, opacity = 1) {
  const pts = Array.from({ length: steps + 1 }, (_, i) => [(i / steps) * W, y + (r() - 0.5) * 2 * rough]);
  let d = `M0 ${H} L0 ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < steps; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[i + 1]; const mx = (x1 + x2) / 2; d += ` C ${mx.toFixed(1)} ${y1.toFixed(1)}, ${mx.toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`; }
  return `<path d="${d} L${W} ${H} Z" fill="${fill}" opacity="${opacity}"/>`;
}
function peaks(r, W, H, y, rough, steps, fill) { // sharp mountains
  let d = `M0 ${H} L0 ${y}`;
  for (let i = 1; i <= steps; i++) d += ` L${(((i - 0.5) / steps) * W).toFixed(1)} ${(y - rough * (0.4 + r() * 0.6)).toFixed(1)} L${((i / steps) * W).toFixed(1)} ${(y + rough * 0.15 * r()).toFixed(1)}`;
  return `<path d="${d} L${W} ${H} Z" fill="${fill}"/>`;
}
const glow = (id, c) => `<radialGradient id="${id}"><stop offset="0" stop-color="${c}" stop-opacity=".95"/><stop offset=".25" stop-color="${c}" stop-opacity=".5"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`;
function pine(x, y, h, fill) {
  return `<path d="M${x} ${y - h} L${x + h * 0.2} ${y - h * 0.55} L${x + h * 0.1} ${y - h * 0.55} L${x + h * 0.28} ${y - h * 0.2} L${x + h * 0.12} ${y - h * 0.2} L${x + h * 0.34} ${y} L${x - h * 0.34} ${y} L${x - h * 0.12} ${y - h * 0.2} L${x - h * 0.28} ${y - h * 0.2} L${x - h * 0.1} ${y - h * 0.55} L${x - h * 0.2} ${y - h * 0.55} Z" fill="${fill}"/>`;
}

function scene(name, W, H, seed = 1) {
  const r = rng(seed); const rect = (id) => `<rect width="${W}" height="${H}" fill="url(#${id})"/>`;
  if (name === 'ocean') {
    const hy = H * 0.46; let waves = '';
    for (let i = 0; i < 26; i++) { const k = i / 26; const y = hy + (H - hy) * k * k + 8; const w = W * (0.1 + k * 0.5); const x = r() * (W + w) - w;
      waves += `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${w.toFixed(0)}" height="${(2 + k * 6).toFixed(1)}" rx="3" fill="#F6D9B8" opacity="${(0.12 + r() * 0.2).toFixed(2)}"/>`; }
    return `<defs>${sky('ns', [[0, '#23415A'], [0.3, '#6E8A94'], [0.46, '#F0B98A']])}${sky('nw', [[0, '#5E8390'], [0.4, '#2C5566'], [1, '#12303D']])}${glow('ng', '#FFE3BE')}</defs>${rect('ns')}
      <circle cx="${W * 0.62}" cy="${hy - 40}" r="${W * 0.5}" fill="url(#ng)"/><circle cx="${W * 0.62}" cy="${hy - 40}" r="${W * 0.075}" fill="#FFF1DC"/>
      <rect y="${hy}" width="${W}" height="${H - hy}" fill="url(#nw)"/><path d="M${W * 0.56} ${hy} L${W * 0.68} ${hy} L${W * 0.86} ${H} L${W * 0.38} ${H} Z" fill="#FFDDB4" opacity=".14"/>${waves}`;
  }
  if (name === 'mountains') return `<defs>${sky('ns', [[0, '#36506B'], [0.35, '#9FB1B8'], [0.6, '#F3D3B5']])}${glow('ng', '#FFE9CF')}</defs>${rect('ns')}
    <circle cx="${W * 0.28}" cy="${H * 0.36}" r="${W * 0.45}" fill="url(#ng)"/>
    ${peaks(r, W, H, H * 0.56, H * 0.17, 4, '#7F93A0')}${peaks(r, W, H, H * 0.64, H * 0.15, 5, '#56707F')}${ridge(r, W, H, H * 0.7, H * 0.02, 6, '#E8D6C4', 0.28)}
    ${peaks(r, W, H, H * 0.76, H * 0.13, 4, '#33505C')}${ridge(r, W, H, H * 0.86, H * 0.025, 5, '#1C343C')}`;
  if (name === 'forest') {
    let far = '', mid = '', near = '';
    for (let i = 0; i < 22; i++) far += pine((i / 21) * W, H * 0.66 + r() * 30, H * (0.13 + r() * 0.07), '#6E8B7B');
    for (let i = 0; i < 14; i++) mid += pine((i / 13) * W, H * 0.79 + r() * 40, H * (0.2 + r() * 0.08), '#3F6151');
    for (let i = 0; i < 8; i++) near += pine((i / 7) * W, H * 1.0, H * (0.26 + r() * 0.1), '#18332A');
    return `<defs>${sky('ns', [[0, '#BFD0C2'], [0.45, '#EFE4C8'], [1, '#8FA893']])}${glow('ng', '#FFF6DC')}</defs>${rect('ns')}<circle cx="${W * 0.7}" cy="${H * 0.28}" r="${W * 0.6}" fill="url(#ng)"/>
      ${far}<rect y="${H * 0.66}" width="${W}" height="${H * 0.34}" fill="#6E8B7B"/><rect y="${H * 0.6}" width="${W}" height="${H * 0.12}" fill="#F3EBD6" opacity=".25"/>${mid}<rect y="${H * 0.79}" width="${W}" height="${H * 0.21}" fill="#3F6151"/>${near}`;
  }
  if (name === 'stars') {
    let st = ''; for (let i = 0; i < 260; i++) st += `<circle cx="${(r() * W).toFixed(0)}" cy="${(r() * H * 0.78).toFixed(0)}" r="${(0.8 + r() * 2.4).toFixed(1)}" fill="#FFF7E8" opacity="${(0.25 + r() * 0.75).toFixed(2)}"/>`;
    return `<defs>${sky('ns', [[0, '#0B1026'], [0.5, '#22284F'], [0.8, '#6A4A66'], [1, '#C97B5C']])}${glow('ng', '#A9A3E0')}</defs>${rect('ns')}
      <g transform="rotate(-32 ${W / 2} ${H * 0.35})"><ellipse cx="${W / 2}" cy="${H * 0.35}" rx="${W}" ry="${H * 0.09}" fill="url(#ng)" opacity=".45"/></g>${st}
      ${ridge(r, W, H, H * 0.82, H * 0.03, 5, '#221B35')}${ridge(r, W, H, H * 0.9, H * 0.025, 6, '#120E1F')}`;
  }
  if (name === 'rain') return `<defs>${sky('ns', [[0, '#26333B'], [0.5, '#4F626A'], [1, '#2A3A40']])}${glow('ng', '#C8D6D8')}</defs>${rect('ns')}<ellipse cx="${W * 0.5}" cy="${H * 0.3}" rx="${W * 0.8}" ry="${H * 0.22}" fill="url(#ng)" opacity=".35"/>
    ${ridge(r, W, H, H * 0.66, H * 0.03, 6, '#3E5158')}${ridge(r, W, H, H * 0.76, H * 0.03, 5, '#2B3C42')}${ridge(r, W, H, H * 0.88, H * 0.02, 6, '#17242A')}`;
  if (name === 'dunes') return `<defs>${sky('ns', [[0, '#6C86A0'], [0.35, '#EBC9A4'], [0.55, '#F2B27E']])}${glow('ng', '#FFE7C6')}</defs>${rect('ns')}<circle cx="${W * 0.72}" cy="${H * 0.34}" r="${W * 0.5}" fill="url(#ng)"/><circle cx="${W * 0.72}" cy="${H * 0.34}" r="${W * 0.06}" fill="#FFF3DF"/>
    ${ridge(r, W, H, H * 0.54, H * 0.03, 3, '#D9A273')}${ridge(r, W, H, H * 0.64, H * 0.045, 3, '#C4855A')}${ridge(r, W, H, H * 0.76, H * 0.05, 2, '#A5643F')}${ridge(r, W, H, H * 0.89, H * 0.03, 3, '#6E3F28')}`;
  // sunrise: hills in warm layers
  return `<defs>${sky('ns', [[0, '#4B4A6B'], [0.3, '#C9786A'], [0.55, '#F6BE85']])}${glow('ng', '#FFE6B8')}</defs>${rect('ns')}<circle cx="${W * 0.5}" cy="${H * 0.5}" r="${W * 0.7}" fill="url(#ng)"/><circle cx="${W * 0.5}" cy="${H * 0.5}" r="${W * 0.11}" fill="#FFF2D6"/>
    ${ridge(r, W, H, H * 0.58, H * 0.03, 5, '#B8685A', 0.9)}${ridge(r, W, H, H * 0.67, H * 0.035, 4, '#8A4A48')}${ridge(r, W, H, H * 0.78, H * 0.035, 4, '#573238')}${ridge(r, W, H, H * 0.9, H * 0.025, 5, '#2D1E26')}`;
}

// How each scene's particle layer moves, in pixels a second (positive = down).
const DRIFT = { rain: 2300, stars: 14, sunrise: -45, ocean: -35, mountains: 60, forest: -40, dunes: -55 };
function particles(name, W, H, seed = 1) {
  const r = rng(seed + 77); let one = '';
  if (name === 'rain') for (let i = 0; i < 150; i++) { const x = r() * W, y = r() * (H - 130), l = 50 + r() * 70; one += `<line x1="${x.toFixed(0)}" y1="${y.toFixed(0)}" x2="${(x - l * 0.1).toFixed(0)}" y2="${(y + l).toFixed(0)}" stroke="#E6F0F2" stroke-width="${(1.5 + r() * 2).toFixed(1)}" stroke-linecap="round" opacity="${(0.15 + r() * 0.35).toFixed(2)}"/>`; }
  else { const n = name === 'stars' ? 40 : name === 'mountains' ? 70 : 55; const c = name === 'forest' ? '#FFF3B8' : name === 'stars' ? '#FFFFFF' : '#FFF1DC';
    for (let i = 0; i < n; i++) { const s = 2 + r() * (name === 'mountains' ? 6 : 5); const x = r() * W, y = 20 + r() * (H - 40), o = 0.2 + r() * 0.5; one += `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${(s * 2.4).toFixed(1)}" fill="${c}" opacity="${(o * 0.2).toFixed(2)}"/><circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${s.toFixed(1)}" fill="${c}" opacity="${o.toFixed(2)}"/>`; } }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H * 2}" viewBox="0 0 ${W} ${H * 2}"><g>${one}</g><g transform="translate(0 ${H})">${one}</g></svg>`;
}
const sceneSvg = (name, W, H, seed) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${scene(name, W, H, seed)}</svg>`;
module.exports = { SCENES, scene, sceneSvg, particles, DRIFT };
