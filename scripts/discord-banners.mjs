// Баннеры для сообщений Discord → public/discord/*.png (1200×400).
// Запуск из папки gt3-league: node scripts/discord-banners.mjs
import sharp from "sharp";
import { mkdirSync } from "node:fs";

const OUT = "public/discord";
mkdirSync(OUT, { recursive: true });

const FONT = "'Helvetica Neue', Helvetica, Arial, sans-serif";

/** Общая рамка: тёмный фон, свечение цвета, диагональные полосы, логотип IMF. */
function frame({ color, color2 = color, kicker, title, art }) {
  return `
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="400" viewBox="0 0 1200 400">
  <defs>
    <radialGradient id="glow" cx="85%" cy="20%" r="75%">
      <stop offset="0" stop-color="${color}" stop-opacity=".55"/>
      <stop offset=".6" stop-color="${color}" stop-opacity=".08"/>
      <stop offset="1" stop-color="${color}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="bar" x1="0" x2="1"><stop offset="0" stop-color="${color}"/><stop offset="1" stop-color="${color2}"/></linearGradient>
    <pattern id="stripes" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)">
      <rect width="14" height="28" fill="#ffffff" fill-opacity=".035"/>
    </pattern>
    <linearGradient id="fade" x1="0" x2="1"><stop offset="0" stop-color="#0b0b0d"/><stop offset=".55" stop-color="#0b0b0d" stop-opacity=".85"/><stop offset="1" stop-color="#0b0b0d" stop-opacity="0"/></linearGradient>
  </defs>
  <rect width="1200" height="400" fill="#0b0b0d"/>
  <rect width="1200" height="400" fill="url(#glow)"/>
  <rect width="1200" height="400" fill="url(#stripes)"/>
  <g>${art}</g>
  <rect width="760" height="400" fill="url(#fade)"/>
  <rect x="0" y="0" width="1200" height="8" fill="url(#bar)"/>
  <polygon points="0,400 0,388 1200,388 1200,400" fill="url(#bar)" opacity=".6"/>

  <text x="64" y="92" font-family="${FONT}" font-size="34" font-weight="900" font-style="italic" fill="#fff" letter-spacing="-1">IM<tspan fill="#dc2626">F</tspan></text>
  <text x="140" y="90" font-family="${FONT}" font-size="15" font-weight="700" fill="#ffffff" fill-opacity=".45" letter-spacing="4">GT3 · INTERNATIONAL MOTORSPORT FEDERATION</text>

  <text x="64" y="200" font-family="${FONT}" font-size="24" font-weight="800" fill="${color}" letter-spacing="6">${kicker}</text>
  <text x="60" y="300" font-family="${FONT}" font-size="104" font-weight="900" font-style="italic" fill="#ffffff" letter-spacing="-3">${title}</text>
</svg>`;
}

// ---------- арт справа для каждого случая ----------
const checker = (x0, y0, n, m, s, op) => {
  let r = "";
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++)
    if ((i + j) % 2 === 0) r += `<rect x="${x0 + i * s}" y="${y0 + j * s}" width="${s}" height="${s}" fill="#fff" fill-opacity="${op}"/>`;
  return r;
};

const banners = {
  results: frame({
    color: "#eab308", color2: "#f59e0b", kicker: "ИТОГИ ЭТАПА", title: "РЕЗУЛЬТАТЫ",
    art: `<g transform="translate(700 -20) skewX(-12)">${checker(0, 0, 12, 12, 38, 0.09)}</g>
      <g transform="translate(930 95)" fill="#eab308">
        <rect x="-90" y="120" width="70" height="90" rx="6" fill-opacity=".35"/>
        <rect x="-15" y="70" width="80" height="140" rx="6" fill-opacity=".75"/>
        <rect x="70" y="150" width="70" height="60" rx="6" fill-opacity=".25"/>
        <text x="25" y="140" text-anchor="middle" font-family="${FONT}" font-size="56" font-weight="900" fill="#0b0b0d">1</text>
        <text x="-55" y="180" text-anchor="middle" font-family="${FONT}" font-size="40" font-weight="900" fill="#0b0b0d">2</text>
        <text x="105" y="195" text-anchor="middle" font-family="${FONT}" font-size="34" font-weight="900" fill="#0b0b0d">3</text>
        <path d="M25 -10 l12 24 26 4 -19 18 5 26 -24 -13 -24 13 5 -26 -19 -18 26 -4z" fill="#fde047"/>
      </g>`,
  }),
  news: frame({
    color: "#dc2626", color2: "#f97316", kicker: "НОВОСТИ ЛИГИ", title: "ОБЪЯВЛЕНИЕ",
    art: `<g transform="translate(860 80) rotate(-8)" fill="none" stroke="#dc2626" stroke-width="10" stroke-linejoin="round">
        <path d="M0 80 L140 20 L140 220 L0 160 Z" fill="#dc2626" fill-opacity=".25"/>
        <rect x="-50" y="80" width="50" height="80" fill="#dc2626" fill-opacity=".5"/>
        <path d="M-30 160 L-10 230 L20 230 L10 160"/>
        <path d="M175 70 q40 50 0 100" stroke-opacity=".7"/><path d="M200 40 q70 80 0 160" stroke-opacity=".4"/>
      </g>`,
  }),
  calendar: frame({
    color: "#dc2626", color2: "#a855f7", kicker: "КАЛЕНДАРЬ", title: "НОВЫЙ ЭТАП",
    art: `<g transform="translate(830 70) rotate(6)">
        <rect width="260" height="250" rx="18" fill="#ffffff" fill-opacity=".06" stroke="#dc2626" stroke-width="6"/>
        <rect width="260" height="60" rx="18" fill="#dc2626"/><rect y="40" width="260" height="20" fill="#dc2626"/>
        <rect x="55" y="-20" width="14" height="44" rx="7" fill="#fff"/><rect x="190" y="-20" width="14" height="44" rx="7" fill="#fff"/>
        ${Array.from({ length: 15 }, (_, i) => `<rect x="${22 + (i % 5) * 46}" y="${82 + Math.floor(i / 5) * 52}" width="32" height="32" rx="6" fill="${i === 8 ? "#dc2626" : "#ffffff"}" fill-opacity="${i === 8 ? 1 : 0.12}"/>`).join("")}
      </g>`,
  }),
  reminder: frame({
    color: "#22c55e", color2: "#84cc16", kicker: "СТАРТ ЧЕРЕЗ ЧАС", title: "НА СТАРТ!",
    art: `<g transform="translate(980 200)">
        <circle r="150" fill="#22c55e" fill-opacity=".08"/>
        <circle r="120" fill="none" stroke="#22c55e" stroke-width="12"/>
        ${Array.from({ length: 12 }, (_, i) => `<rect x="-4" y="-108" width="8" height="${i % 3 === 0 ? 22 : 12}" fill="#fff" fill-opacity=".6" transform="rotate(${i * 30})"/>`).join("")}
        <rect x="-6" y="-80" width="12" height="86" rx="6" fill="#fff"/>
        <rect x="-5" y="-5" width="70" height="10" rx="5" fill="#22c55e" transform="rotate(30)"/>
        <circle r="12" fill="#22c55e"/>
        <rect x="-22" y="-160" width="44" height="22" rx="6" fill="#22c55e"/>
      </g>`,
  }),
  stewards: frame({
    color: "#f59e0b", color2: "#ef4444", kicker: "РЕШЕНИЕ СТЮАРДОВ", title: "ШТРАФ",
    art: `<g transform="translate(720 0)">
        <g transform="skewX(-30)">${Array.from({ length: 10 }, (_, i) => `<rect x="${i * 70}" y="320" width="35" height="60" fill="#f59e0b" fill-opacity=".35"/>`).join("")}</g>
      </g>
      <g transform="translate(980 175)">
        <path d="M0 -130 L130 100 L-130 100 Z" fill="#f59e0b" fill-opacity=".18" stroke="#f59e0b" stroke-width="12" stroke-linejoin="round"/>
        <rect x="-11" y="-55" width="22" height="95" rx="11" fill="#f59e0b"/><circle cy="70" r="13" fill="#f59e0b"/>
      </g>`,
  }),
  protest: frame({
    color: "#f59e0b", color2: "#a1a1aa", kicker: "РЕШЕНИЕ СТЮАРДОВ", title: "ПРОТЕСТ",
    art: `<g transform="translate(990 200)" stroke="#f59e0b" stroke-width="10" fill="none" stroke-linecap="round">
        <path d="M0 -130 V120"/><path d="M-80 120 H80"/><path d="M-130 -90 H130"/>
        <path d="M-130 -90 L-170 10 H-90 Z" fill="#f59e0b" fill-opacity=".2"/><path d="M130 -90 L90 10 H170 Z" fill="#f59e0b" fill-opacity=".2"/>
        <circle cy="-130" r="14" fill="#f59e0b"/>
      </g>`,
  }),
  transfers: frame({
    color: "#3b82f6", color2: "#06b6d4", kicker: "ТРАНСФЕР", title: "КОНТРАКТ",
    art: `<g transform="translate(980 200)" fill="none" stroke-width="16" stroke-linecap="round" stroke-linejoin="round">
        <circle r="150" fill="#3b82f6" fill-opacity=".07" stroke="none"/>
        <path d="M-120 -40 H90" stroke="#3b82f6"/><path d="M50 -80 L95 -40 L50 0" stroke="#3b82f6"/>
        <path d="M120 50 H-90" stroke="#06b6d4"/><path d="M-50 10 L-95 50 L-50 90" stroke="#06b6d4"/>
      </g>`,
  }),
  "window-announce": frame({
    color: "#f59e0b", color2: "#3b82f6", kicker: "ТРАНСФЕРНОЕ ОКНО", title: "СКОРО",
    art: `<g transform="translate(980 200)">
        <rect x="-140" y="-120" width="280" height="250" rx="20" fill="#f59e0b" fill-opacity=".1" stroke="#f59e0b" stroke-width="10"/>
        <path d="M-140 -55 H140" stroke="#f59e0b" stroke-width="10"/>
        <rect x="-90" y="-150" width="16" height="60" rx="8" fill="#f59e0b"/><rect x="74" y="-150" width="16" height="60" rx="8" fill="#f59e0b"/>
        ${[0, 1, 2, 3].flatMap((c) => [0, 1].map((r) => `<rect x="${-100 + c * 52}" y="${-20 + r * 60}" width="36" height="36" rx="8" fill="#fff" fill-opacity="${c === 2 && r === 0 ? 1 : 0.2}"/>`)).join("")}
      </g>`,
  }),
  "window-open": frame({
    color: "#10b981", color2: "#3b82f6", kicker: "ТРАНСФЕРНОЕ ОКНО", title: "ОТКРЫТО",
    art: `<g transform="translate(980 200)" fill="none" stroke-linecap="round" stroke-linejoin="round">
        <circle r="150" fill="#10b981" fill-opacity=".08"/>
        <path d="M-120 -130 V130 M-120 -130 L20 -95 V95 L-120 130" stroke="#10b981" stroke-width="12" fill="#10b981" fill-opacity=".15"/>
        <path d="M20 -95 H120 V95 H20" stroke="#10b981" stroke-width="12" stroke-opacity=".5"/>
        <path d="M50 0 H160 M120 -40 L160 0 L120 40" stroke="#fff" stroke-width="14"/>
      </g>`,
  }),
  "window-close": frame({
    color: "#71717a", color2: "#dc2626", kicker: "ТРАНСФЕРНОЕ ОКНО", title: "ЗАКРЫТО",
    art: `<g transform="translate(980 200)" fill="none" stroke-linecap="round" stroke-linejoin="round">
        <rect x="-110" y="-20" width="220" height="160" rx="20" fill="#dc2626" fill-opacity=".12" stroke="#a1a1aa" stroke-width="12"/>
        <path d="M-65 -20 V-70 a65 65 0 0 1 130 0 V-20" stroke="#a1a1aa" stroke-width="14"/>
        <circle cy="45" r="18" fill="#dc2626" stroke="none"/><path d="M0 55 V95" stroke="#dc2626" stroke-width="12"/>
      </g>`,
  }),
  leave: frame({
    color: "#71717a", color2: "#3b82f6", kicker: "ТРАНСФЕР", title: "УХОД",
    art: `<g transform="translate(980 200)" fill="none" stroke="#a1a1aa" stroke-width="16" stroke-linecap="round" stroke-linejoin="round">
        <rect x="-110" y="-120" width="140" height="240" rx="10" stroke-opacity=".5"/>
        <path d="M0 0 H150"/><path d="M110 -40 L150 0 L110 40"/>
      </g>`,
  }),
  rules: frame({
    color: "#3b82f6", color2: "#8b5cf6", kicker: "СПОРТИВНЫЙ РЕГЛАМЕНТ", title: "РЕДАКЦИЯ",
    art: `<g transform="translate(860 70) rotate(-6)">
        <rect width="220" height="280" rx="14" fill="#3b82f6" fill-opacity=".12" stroke="#3b82f6" stroke-width="8"/>
        ${[50, 90, 130, 170, 210].map((y, i) => `<rect x="36" y="${y}" width="${i === 4 ? 90 : 150}" height="12" rx="6" fill="#fff" fill-opacity=".35"/>`).join("")}
        <circle cx="190" cy="250" r="44" fill="#3b82f6"/><path d="M170 250 l14 14 26 -28" stroke="#fff" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      </g>`,
  }),
  test: frame({
    color: "#22c55e", color2: "#3b82f6", kicker: "DISCORD", title: "НА СВЯЗИ",
    art: `<g transform="translate(980 200)" fill="none" stroke="#22c55e" stroke-width="14" stroke-linecap="round">
        <circle r="18" fill="#22c55e"/><path d="M-60 -60 a85 85 0 0 0 0 120" /><path d="M60 -60 a85 85 0 0 1 0 120"/>
        <path d="M-110 -110 a155 155 0 0 0 0 220" stroke-opacity=".5"/><path d="M110 -110 a155 155 0 0 1 0 220" stroke-opacity=".5"/>
      </g>`,
  }),
};

for (const [name, svg] of Object.entries(banners)) {
  await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(`${OUT}/${name}.png`);
  console.log(`${OUT}/${name}.png`);
}

// Маленький значок для подписи карточки
await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" rx="28" fill="#0b0b0d"/><text x="64" y="84" text-anchor="middle" font-family="${FONT}" font-size="56" font-weight="900" font-style="italic" fill="#fff" letter-spacing="-2">IM<tspan fill="#dc2626">F</tspan></text></svg>`)).png().toFile(`${OUT}/icon.png`);
console.log(`${OUT}/icon.png`);

// ---------- Новый директор: баннер на каждую команду (цвета и логотип марки) ----------
const TEAMS = [
  ["mustang", "FORD", "#1f4fd1", "#c9d2e3", "ford.svg"],
  ["mclaren", "MCLAREN", "#ff8000", "#ffb066", "mclaren.svg"],
  ["corvette", "CHEVROLET", "#f2c200", "#f59e0b", "chevrolet.svg"],
  ["mercedes", "MERCEDES-AMG", "#00a19c", "#c0c0c0", "amg.svg"],
  ["lamborghini", "LAMBORGHINI", "#9acd32", "#eab308", "lamborghini.png"],
  ["ferrari", "FERRARI", "#dc0000", "#ffd400", "ferrari.svg"],
  ["bmw", "BMW", "#1c69d4", "#e22718", "bmw.svg"],
  ["porsche", "PORSCHE", "#c8102e", "#d4af37", "porsche.png"],
];
const disc = (color) => `<circle cx="980" cy="200" r="158" fill="${color}" fill-opacity=".18"/>
  <circle cx="980" cy="200" r="140" fill="#ffffff"/>`;
for (const [slug, name, c1, c2, file] of TEAMS) {
  const size = name.length > 10 ? 84 : 104;
  const svg = frame({ color: c1, color2: c2, kicker: "НОВЫЙ ДИРЕКТОР КОМАНДЫ", title: name, art: disc(c1) })
    .replace('font-size="104"', `font-size="${size}"`);
  const logo = await sharp(`public/teams/${file}`, { density: 300 })
    .resize(190, 190, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  await sharp(Buffer.from(svg)).composite([{ input: logo, left: 980 - 95, top: 200 - 95 }])
    .png({ compressionLevel: 9 }).toFile(`${OUT}/director-${slug}.png`);
  console.log(`${OUT}/director-${slug}.png`);
}
// запасной — для команд без своего баннера
await sharp(Buffer.from(frame({
  color: "#dc2626", color2: "#f59e0b", kicker: "НОВЫЙ ДИРЕКТОР КОМАНДЫ", title: "ДИРЕКТОР",
  art: `<g transform="translate(980 200)" fill="none" stroke="#dc2626" stroke-width="12" stroke-linecap="round" stroke-linejoin="round">
      <circle r="150" fill="#dc2626" fill-opacity=".08" stroke="none"/>
      <circle cy="-40" r="55"/><path d="M-95 110 a95 95 0 0 1 190 0"/>
      <path d="M-40 -130 L-20 -110 L0 -135 L20 -110 L40 -130 L35 -100 H-35 Z" fill="#f59e0b" stroke="#f59e0b" stroke-width="6"/>
    </g>`,
}))).png({ compressionLevel: 9 }).toFile(`${OUT}/director.png`);
console.log(`${OUT}/director.png`);

// ---------- Канал «информация о лиге» ----------
const info = {
  "info-hero": `
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="480" viewBox="0 0 1200 480">
  <defs>
    <radialGradient id="g" cx="50%" cy="40%" r="70%"><stop offset="0" stop-color="#dc2626" stop-opacity=".55"/><stop offset=".55" stop-color="#dc2626" stop-opacity=".07"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
    <pattern id="s" width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)"><rect width="14" height="28" fill="#fff" fill-opacity=".035"/></pattern>
    <linearGradient id="b" x1="0" x2="1"><stop offset="0" stop-color="#dc2626"/><stop offset=".5" stop-color="#f59e0b"/><stop offset="1" stop-color="#dc2626"/></linearGradient>
    <linearGradient id="l" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".5"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  </defs>
  <rect width="1200" height="480" fill="#0b0b0d"/><rect width="1200" height="480" fill="url(#g)"/><rect width="1200" height="480" fill="url(#s)"/>
  <g transform="translate(-40 330) skewX(-20)" fill="#fff" fill-opacity=".05">${Array.from({ length: 30 }, (_, i) => `<rect x="${i * 44}" y="${(i % 2) * 22}" width="22" height="22"/>`).join("")}</g>
  <rect width="1200" height="10" fill="url(#b)"/><rect y="470" width="1200" height="10" fill="url(#b)"/>
  <text x="600" y="235" text-anchor="middle" font-family="${FONT}" font-size="210" font-weight="900" font-style="italic" fill="#fff" letter-spacing="-8">IM<tspan fill="#dc2626">F</tspan></text>
  <rect x="300" y="268" width="600" height="2" fill="url(#l)"/>
  <text x="600" y="315" text-anchor="middle" font-family="${FONT}" font-size="26" font-weight="800" fill="#fff" fill-opacity=".85" letter-spacing="9">INTERNATIONAL MOTORSPORT FEDERATION</text>
  <text x="600" y="365" text-anchor="middle" font-family="${FONT}" font-size="20" font-weight="700" fill="#f59e0b" letter-spacing="12">GT3 CHAMPIONSHIP · ROBLOX</text>
</svg>`,
  "info-about": frame({ color: "#dc2626", color2: "#f59e0b", kicker: "ДОБРО ПОЖАЛОВАТЬ", title: "О ЛИГЕ",
    art: `<g transform="translate(980 200)" fill="none" stroke-linecap="round" stroke-linejoin="round">
      <circle r="150" fill="#dc2626" fill-opacity=".08"/>
      <path d="M-120 60 Q-90 -40 0 -50 Q60 -55 90 -10 L130 0 Q140 30 120 60 Z" stroke="#fff" stroke-width="10" fill="#dc2626" fill-opacity=".25"/>
      <circle cx="-70" cy="65" r="30" stroke="#fff" stroke-width="10" fill="#0b0b0d"/><circle cx="80" cy="65" r="30" stroke="#fff" stroke-width="10" fill="#0b0b0d"/>
      <path d="M-160 -90 H-60 M-180 -50 H-90" stroke="#dc2626" stroke-width="10" stroke-opacity=".7"/>
    </g>` }),
  "info-join": frame({ color: "#22c55e", color2: "#3b82f6", kicker: "КАК НАЧАТЬ", title: "4 ШАГА",
    art: `<g transform="translate(980 200)">${[0, 1, 2, 3].map((i) => `<g transform="translate(${-150 + i * 100} ${60 - i * 45})"><rect x="-38" y="-38" width="76" height="76" rx="18" fill="#22c55e" fill-opacity="${0.25 + i * 0.25}"/><text y="18" text-anchor="middle" font-family="${FONT}" font-size="46" font-weight="900" fill="#fff">${i + 1}</text></g>`).join("")}</g>` }),
  "info-format": frame({ color: "#eab308", color2: "#38bdf8", kicker: "СПРИНТ И ВЫНОСЛИВОСТЬ", title: "ФОРМАТ",
    art: `<g transform="translate(700 -20) skewX(-12)">${checker(0, 0, 12, 12, 38, 0.08)}</g>
      <g transform="translate(980 200)" fill="none" stroke-linecap="round"><circle r="120" stroke="#fff" stroke-width="12" stroke-opacity=".9"/><path d="M0 0 L0 -85" stroke="#eab308" stroke-width="12"/><path d="M0 0 L60 35" stroke="#38bdf8" stroke-width="12"/><circle r="12" fill="#fff"/><rect x="-22" y="-160" width="44" height="26" rx="6" fill="#fff"/></g>` }),
  "info-license": frame({ color: "#a78bfa", color2: "#eab308", kicker: "ЛИЦЕНЗИИ И РЕЙТИНГ", title: "РОСТ",
    art: `<g transform="translate(980 205)">${[["#b45309", 0], ["#94a3b8", 1], ["#eab308", 2], ["#e5e7eb", 3]].map(([c, i]) => `<rect x="${-170 + i * 88}" y="${80 - i * 55}" width="70" height="${70 + i * 55}" rx="10" fill="${c}" fill-opacity=".85"/>`).join("")}
      <path d="M-160 -60 L80 -150" stroke="#fff" stroke-width="10" stroke-linecap="round"/><path d="M40 -160 L85 -152 L70 -110" stroke="#fff" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>` }),
  "info-channels": frame({ color: "#5865f2", color2: "#dc2626", kicker: "НАВИГАЦИЯ ПО СЕРВЕРУ", title: "КАНАЛЫ",
    art: `<g transform="translate(980 200)" font-family="${FONT}" font-weight="900">${["#", "#", "#"].map((h, i) => `<g transform="translate(${-110 + i * 20} ${-90 + i * 75})"><rect width="260" height="56" rx="14" fill="#5865f2" fill-opacity="${0.6 - i * 0.15}"/><text x="22" y="40" font-size="34" fill="#fff">${h}</text><rect x="62" y="22" width="${150 - i * 30}" height="12" rx="6" fill="#fff" fill-opacity=".6"/></g>`).join("")}</g>` }),
  "info-links": frame({ color: "#dc2626", color2: "#5865f2", kicker: "ВСЁ В ОДНОМ МЕСТЕ", title: "САЙТ",
    art: `<g transform="translate(980 200)"><rect x="-170" y="-120" width="340" height="240" rx="18" fill="#dc2626" fill-opacity=".1" stroke="#fff" stroke-width="10"/><path d="M-170 -70 H170" stroke="#fff" stroke-width="10"/>
      <circle cx="-135" cy="-95" r="8" fill="#dc2626"/><circle cx="-108" cy="-95" r="8" fill="#f59e0b"/><circle cx="-81" cy="-95" r="8" fill="#22c55e"/>
      <text x="0" y="40" text-anchor="middle" font-family="${FONT}" font-size="80" font-weight="900" font-style="italic" fill="#fff">IM<tspan fill="#dc2626">F</tspan></text></g>` }),
};
for (const [name, svg] of Object.entries(info)) {
  await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(`${OUT}/${name}.png`);
  console.log(`${OUT}/${name}.png`);
}

// ---------- Титулы сезона ----------
const laurel = (color) => Array.from({ length: 7 }, (_, i) => {
  const a = (-70 + i * 22) * Math.PI / 180, r = 175;
  const x = Math.cos(a + Math.PI) * r, y = Math.sin(a + Math.PI) * r * 0.9;
  return `<ellipse cx="${x}" cy="${y}" rx="14" ry="30" transform="rotate(${-70 + i * 22 + 90} ${x} ${y})" fill="${color}" fill-opacity="${0.35 + i * 0.07}"/>
    <ellipse cx="${-x}" cy="${y}" rx="14" ry="30" transform="rotate(${-(-70 + i * 22 + 90)} ${-x} ${y})" fill="${color}" fill-opacity="${0.35 + i * 0.07}"/>`;
}).join("");
const cup = (c) => `<g transform="translate(980 190)">
    <circle r="170" fill="${c}" fill-opacity=".1"/>${laurel(c)}
    <path d="M-70 -110 H70 V-40 a70 70 0 0 1 -140 0 Z" fill="${c}"/>
    <path d="M-70 -95 H-110 a40 40 0 0 0 40 60 M70 -95 H110 a40 40 0 0 1 -40 60" fill="none" stroke="${c}" stroke-width="12"/>
    <rect x="-14" y="25" width="28" height="45" fill="${c}"/><rect x="-60" y="70" width="120" height="26" rx="6" fill="${c}"/>
    <path d="M0 -90 l10 20 22 3 -16 15 4 22 -20 -10 -20 10 4 -22 -16 -15 22 -3 Z" fill="#0b0b0d" fill-opacity=".55"/>
  </g>`;
const titles = {
  "title-champion": frame({ color: "#f5b301", color2: "#fde68a", kicker: "ЧЕМПИОН СЕЗОНА", title: "ЧЕМПИОН", art: cup("#f5b301") }),
  "title-vice": frame({ color: "#cbd5e1", color2: "#94a3b8", kicker: "ВТОРОЕ МЕСТО СЕЗОНА", title: "ВИЦЕ-ЧЕМПИОН", art: cup("#cbd5e1") }).replace('font-size="104"', 'font-size="84"'),
  "title-third": frame({ color: "#d97706", color2: "#92400e", kicker: "ТРЕТЬЕ МЕСТО СЕЗОНА", title: "ПРИЗЁР", art: cup("#d97706") }),
  "title-constructors": frame({ color: "#f5b301", color2: "#dc2626", kicker: "КУБОК КОНСТРУКТОРОВ", title: "ЧЕМПИОНЫ", art: cup("#f5b301") }),
  "title-award": frame({ color: "#a78bfa", color2: "#f5b301", kicker: "НАГРАДА ЛИГИ", title: "ПРИЗНАНИЕ", art: cup("#a78bfa") }),
};
for (const [name, svg] of Object.entries(titles)) {
  await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(`${OUT}/${name}.png`);
  console.log(`${OUT}/${name}.png`);
}

// ---------- Квалификация ----------
await sharp(Buffer.from(frame({
  color: "#a855f7", color2: "#ec4899", kicker: "СТАРТОВАЯ РЕШЁТКА", title: "КВАЛИФИКАЦИЯ",
  art: `<g transform="translate(980 200)" fill="none" stroke-linecap="round">
      <circle r="130" stroke="#a855f7" stroke-width="12"/><circle r="130" stroke="#ec4899" stroke-width="12" stroke-dasharray="560 900" transform="rotate(-90)"/>
      <path d="M0 0 L0 -90" stroke="#fff" stroke-width="12"/><circle r="12" fill="#fff"/>
      <rect x="-24" y="-175" width="48" height="26" rx="6" fill="#fff"/>
      <text y="80" text-anchor="middle" font-family="${FONT}" font-size="40" font-weight="900" font-style="italic" fill="#fff" stroke="none">P1</text>
    </g>`,
}).replace('font-size="104"', 'font-size="84"'))).png({ compressionLevel: 9 }).toFile(`${OUT}/quali.png`);
console.log(`${OUT}/quali.png`);

// ---------- Лицензии: повышение и понижение ----------
const LIC = { bronze: ["#b45309", "BRONZE"], silver: ["#94a3b8", "SILVER"], gold: ["#eab308", "GOLD"], platinum: ["#e5e7eb", "PLATINUM"] };
const licCard = (c, name, up) => `<g transform="translate(985 200)">
    <circle r="165" fill="${c}" fill-opacity=".1"/>
    <g transform="rotate(-8)">
      <rect x="-150" y="-95" width="300" height="190" rx="20" fill="#0b0b0d" stroke="${c}" stroke-width="8"/>
      <rect x="-150" y="-95" width="300" height="52" rx="20" fill="${c}"/><rect x="-150" y="-63" width="300" height="20" fill="${c}"/>
      <text x="-128" y="-60" font-family="${FONT}" font-size="22" font-weight="900" fill="#0b0b0d" letter-spacing="3">IMF LICENCE</text>
      <circle cx="-95" cy="20" r="34" fill="${c}" fill-opacity=".3"/>
      <text x="-40" y="16" font-family="${FONT}" font-size="34" font-weight="900" font-style="italic" fill="#fff">${name}</text>
      <rect x="-40" y="34" width="150" height="10" rx="5" fill="#fff" fill-opacity=".3"/>
    </g>
    ${up
      ? `<g transform="translate(150 -120)"><circle r="44" fill="#22c55e"/><path d="M0 22 V-22 M-18 -4 L0 -22 L18 -4" stroke="#0b0b0d" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>`
      : `<g transform="translate(150 120)"><circle r="44" fill="#ef4444"/><path d="M0 -22 V22 M-18 4 L0 22 L18 4" stroke="#0b0b0d" stroke-width="10" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>`}
  </g>`;
const lic = {};
for (const k of ["silver", "gold", "platinum"]) {
  const [c, n] = LIC[k];
  lic[`license-up-${k}`] = frame({ color: c, color2: "#22c55e", kicker: "ПОВЫШЕНИЕ ЛИЦЕНЗИИ", title: n, art: licCard(c, n, true) });
}
for (const k of ["bronze", "silver", "gold"]) {
  const [c, n] = LIC[k];
  lic[`license-down-${k}`] = frame({ color: "#ef4444", color2: c, kicker: "ПОНИЖЕНИЕ ЛИЦЕНЗИИ", title: n, art: licCard(c, n, false) });
}
for (const [name, svg] of Object.entries(lic)) {
  await sharp(Buffer.from(name.endsWith("platinum") ? svg.replace('font-size="104"', 'font-size="92"') : svg)).png({ compressionLevel: 9 }).toFile(`${OUT}/${name}.png`);
  console.log(`${OUT}/${name}.png`);
}

// ---------- Пресс-релиз команды ----------
await sharp(Buffer.from(frame({
  color: "#e5e7eb", color2: "#dc2626", kicker: "ПРЕСС-СЛУЖБА КОМАНДЫ", title: "РЕЛИЗ",
  art: `<g transform="translate(985 200) rotate(-6)">
      <rect x="-140" y="-150" width="250" height="300" rx="14" fill="#fff" fill-opacity=".08" stroke="#fff" stroke-width="8"/>
      <rect x="-110" y="-115" width="150" height="22" rx="6" fill="#dc2626"/>
      ${[0, 1, 2, 3, 4, 5].map((i) => `<rect x="-110" y="${-70 + i * 32}" width="${190 - (i % 3) * 30}" height="12" rx="6" fill="#fff" fill-opacity=".45"/>`).join("")}
      <g transform="translate(95 95) rotate(14)"><rect x="-14" y="-110" width="28" height="150" rx="8" fill="#e5e7eb"/><path d="M-14 40 L0 70 L14 40 Z" fill="#dc2626"/></g>
    </g>`,
}))).png({ compressionLevel: 9 }).toFile(`${OUT}/press.png`);
console.log(`${OUT}/press.png`);
