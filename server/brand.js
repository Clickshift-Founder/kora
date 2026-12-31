// Which agent this copy of the engine is (2026-12-31). One codebase, one folder per agent on the droplet:
//   ~/kora/server/.env  → KORA_BRAND unset (or kora): Emmanuel's personal agent, brand/ folder, his portrait and colours.
//   ~/koko/server/.env  → KORA_BRAND=koko: Kobocent's agent, brands/koko/ folder, the Kobocent mark and colours.
// Read straight from this folder's .env, so it is right whatever order the modules load in. Never holds a secret.
const fs = require('fs');
const path = require('path');

function brandKey() {
  try {
    const m = fs.readFileSync(path.join(__dirname, '.env'), 'utf8').match(/^\s*KORA_BRAND\s*=\s*["']?([a-z]+)/m);
    if (m) return m[1].toLowerCase();
  } catch { /* no .env yet */ }
  return String(process.env.KORA_BRAND || 'kora').toLowerCase();
}

const KORA = {
  key: 'kora', agent: 'Kora', owner: 'Emmanuel', label: 'Emmanuel Ohanwe', site: 'theemmanuelohanwe.com',
  dir: path.join(__dirname, '..', 'brand'), logo: 'eo-portrait-240.png', ring: 'EO',
  api: 'https://kora.theemmanuelohanwe.com/api/kora',
  colors: { camel: '#B08968', terra: '#C97B5C', espresso: '#3A2E28', cream: '#F5EFE6', deep: '#2A211C', muted: '#D9C9B8' },
};

// Kobocent's identity (clickbot src/pnl/brand.js): terracotta #C1502E, ink #20211F, cream #F7F3EE, warm cream #F0E6D8,
// border #E4D8C6, text #2A2A2A / #6B5D52, warm charcoal #1C1815. Light by default.
const KOKO = {
  key: 'koko', agent: 'Koko', owner: 'Emmanuel', label: 'Kobocent', site: 'kobocent.com',
  dir: path.join(__dirname, '..', 'brands', 'koko'), logo: 'kobocent-logo.png', ring: 'K',
  api: 'https://koko.kobocent.com/api/kora',
  colors: { camel: '#E4D8C6', terra: '#C1502E', espresso: '#1C1815', cream: '#F7F3EE', deep: '#20211F', muted: '#CDBFAE' },
  // Same look names as Kora's so render.js and story.js need no other change; the colours are Kobocent's.
  looks: {
    espresso: { bg: '#1C1815', edge: '#120F0D', glow: '#3A2A22', fg: '#F7F3EE', sub: '#CDBFAE', accent: '#E0714B', line: '#C1502E', motif: 'rings' },
    cream:    { bg: '#F7F3EE', edge: '#ECE3D7', glow: '#FFFFFF', fg: '#20211F', sub: '#6B5D52', accent: '#C1502E', line: '#E4D8C6', motif: 'sun' },
    sand:     { bg: '#F0E6D8', edge: '#E4D8C6', glow: '#FAF5EE', fg: '#20211F', sub: '#6B5D52', accent: '#9A3E22', line: '#C1502E', motif: 'waves' },
    camel:    { bg: '#C1502E', edge: '#9A3E22', glow: '#D46A47', fg: '#FFFFFF', sub: '#F7E3D9', accent: '#F7F3EE', line: '#F7F3EE', motif: 'arches' },
    blush:    { bg: '#F6E4DA', edge: '#EDD3C4', glow: '#FCF3EE', fg: '#20211F', sub: '#6B5245', accent: '#C1502E', line: '#C1502E', motif: 'blobs' },
  },
};

const BRANDS = { kora: KORA, koko: KOKO };
const brand = BRANDS[brandKey()] || KORA;

function logoDataUrl() {
  try { return 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'assets', brand.logo)).toString('base64'); } catch { return ''; }
}

module.exports = { brand, logoDataUrl, BRANDS };
