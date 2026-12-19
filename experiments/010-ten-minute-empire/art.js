/* Drawn things: coin portraits and small icons, all as SVG strings.
   Portraits follow the real coinage: laurel wreaths, then sun-ray crowns in the third century, then jewelled
   diadems from Constantine on. Beards arrive with Hadrian and go out again with Constantine. */

const HEAD = 'M40 93C43 84 41 76 36 70C29 62 26 52 28 42C30 28 41 19 54 19C64 19 70 26 71 35L72 41C72 43 71 44 72 46L79 56C80 58 78 60 75 60C74 62 76 63 76 65C76 66 74 67 73 67.5C75 68.5 76 70 74 72C73 73 75 75 75 77C75 81 71 84 66 83C62 82 60 81 58 82C56 86 58 90 61 94Z';
const JOWL = 'M40 93C43 84 41 76 36 70C29 62 26 52 28 42C30 28 41 19 54 19C64 19 70 26 71 35L72 41C72 43 71 44 72 46L80 57C81 59 78 61 75 60C74 62 76 63 76 65C76 66 74 67 73 67.5C75 68.5 76 70 74 72C73 73 76 75 76 78C76 83 72 86 67 87C66 89 64 91 66 95Z';
const HAIR = 'M71 35C68 33 66 38 63 36C61 40 59 38 57 42C56 46 54 46 53 50C52 56 49 62 45 68C42 72 38 72 36 70C29 62 26 52 28 42C30 28 41 18 54 18C64 18 70 26 71 35Z';
const BEARD = 'M51 55C54 61 57 66 63 68.5C67 70 70 67 73 67.5C75 68.5 76 70 74 72C77 74 78 78 75.5 81C71 87 63 86.500 57.5 82.5C51 77 48 67 51 55Z';

/* points along the brow-to-nape line that crowns sit on */
const BAND = [[70, 32], [63, 28], [55, 27], [47, 29], [40, 34], [35, 42], [33, 51]];

function coin(look = 'w', size = 48, silver = 98) {
  const t = 1 - (silver - 2) / 96, mix = (a, b) => a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',');
  const hi = mix([247, 247, 244], [244, 190, 140]), mid = mix([200, 202, 205], [196, 122, 74]), low = mix([128, 132, 140], [118, 62, 36]), ink = mix([62, 64, 74], [64, 30, 18]);
  const has = c => look.includes(c), id = `c${look}${Math.round(silver)}`;
  const leaf = (x, y, r) => `<ellipse cx="${x}" cy="${y}" rx="5.4" ry="2.2" transform="rotate(${r} ${x} ${y})"/>`;
  let crown = '';
  if (has('w')) crown = `<g fill="rgb(${hi})" stroke="rgb(${ink})" stroke-width=".9">${BAND.map(([x, y], i) => { const r = [-60, -20, 5, 28, 50, 72, 88][i]; return leaf(x + 1, y - 3, r - 28) + leaf(x - 1, y + 2, r + 28); }).join('')}</g><path d="M33 54C28 58 29 64 23 67M34 56C32 62 33 66 29 72" fill="none" stroke="rgb(${ink})" stroke-width="1.8"/>`;
  if (has('r')) crown = `<g fill="rgb(${hi})" stroke="rgb(${ink})" stroke-width="1"><path d="M68 28L76 14L62 25ZM61 25L63 9L53 24ZM52 24L48 8L44 27ZM43 28L34 14L37 34ZM36 35L23 26L32 43Z"/><path d="M71 31C62 24 46 22 38 32C34 37 33 44 32 51L36 52C37 45 38 40 42 36C49 28 61 29 70 35Z"/></g>`;
  if (has('d')) crown = `<path d="M71 31C62 24 46 22 38 32C34 37 33 44 32 51" fill="none" stroke="rgb(${ink})" stroke-width="7"/><path d="M71 31C62 24 46 22 38 32C34 37 33 44 32 51" fill="none" stroke="rgb(${hi})" stroke-width="4.6"/>${BAND.slice(1).map(([x, y], i) => `<circle cx="${x - (i > 2 ? 2 : 0)}" cy="${y - (i < 3 ? 1.6 : 0)}" r="1.5" fill="rgb(${ink})"/>`).join('')}<circle cx="69" cy="30" r="3.6" fill="rgb(${hi})" stroke="rgb(${ink})" stroke-width="1.2"/><path d="M32 52C27 56 28 62 22 65M33 54C31 60 32 64 28 70" fill="none" stroke="rgb(${ink})" stroke-width="1.8"/>`;
  const body = has('c') ? JOWL : HEAD;
  return `<svg class="coin" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true"><defs><radialGradient id="${id}" cx=".36" cy=".3" r=".8"><stop offset="0" stop-color="rgb(${hi})"/><stop offset=".55" stop-color="rgb(${mid})"/><stop offset="1" stop-color="rgb(${low})"/></radialGradient></defs>
<path d="M50 2C64 1 79 8 88 20C97 31 99 47 96 60C92 75 82 88 68 94C54 100 37 98 24 91C11 83 3 69 2 54C1 38 7 22 19 12C28 5 38 2 50 2Z" fill="url(#${id})" stroke="rgb(${ink})" stroke-width="2"/>
<circle cx="50" cy="50" r="43" fill="none" stroke="rgb(${ink})" stroke-width="2.4" stroke-dasharray=".1 5.2" stroke-linecap="round" opacity=".55"/>
<g transform="translate(1.8 1.8)" opacity=".45"><path d="${body}" fill="rgb(${ink})"/></g><path d="${body}" fill="rgb(${hi})" stroke="rgb(${ink})" stroke-width="1.5" stroke-linejoin="round"/>
<path d="${HAIR}" fill="rgb(${mid})" stroke="rgb(${ink})" stroke-width="1.1"/><path d="M58 22C50 24 44 30 40 38M50 22C42 26 36 33 34 42M62 27C56 29 50 34 47 41M44 44C42 52 40 58 38 64M49 46C48 53 45 60 42 66" fill="none" stroke="rgb(${ink})" stroke-width="1" opacity=".6"/>
${has('b') ? `<path d="${BEARD}" fill="rgb(${mid})" stroke="rgb(${ink})" stroke-width="1.1"/><path d="M54 63C55 69 58 74 61.5 78.500M59 68C60 73 63 77 66.500 81M65 71C65.500 75 68 78 71 79.500" fill="none" stroke="rgb(${ink})" stroke-width="1" opacity=".6"/>` : ''}
<path d="M53 50C56 48 58 51 57 55C56 58 54 59 52 57" fill="rgb(${hi})" stroke="rgb(${ink})" stroke-width="1.2"/><path d="M64 43C66 41.500 69 41.500 71 42.500" fill="none" stroke="rgb(${ink})" stroke-width="1.6"/><path d="M65 47.500C67 46 69 46.500 70 47.500C68.500 49 66.500 49 65 47.500Z" fill="rgb(${ink})"/>${crown}</svg>`;
}

/* small icons, drawn in currentColor on a 24 grid */
const ICON = {
  army: '<path d="M11 2h2v20h-2z"/><path d="M4 6h16v8.500l-2.700-1.700-2.600 1.700-2.700-1.700-2.700 1.700-2.600-1.700L4 14.500z"/>',
  march: '<path d="M3 10.500h11V6l8 6-8 6v-4.500H3z"/>',
  wall: '<path d="M2 4h4v3h3V4h6v3h3V4h4v7H2zM2 12.500h9V16H2zM12.500 12.500H22V16h-9.500zM2 17.500h5V21H2zM8.500 17.500h7V21h-7zM17 17.500h5V21h-5z"/>',
  city: '<path d="M12 2l10 6v2H2V8z"/><path d="M4 11h3v8H4zM10.500 11h3v8h-3zM17 11h3v8h-3zM2 20h20v2H2z"/>',
  yes: '<path d="M3 3h18v18H3z"/><path d="M7 12.500l3.500 3.500L17 8.500" fill="none" stroke="var(--slab)" stroke-width="2.600"/>',
  no: '<path d="M4 4h16v16H4z" fill="none" stroke="currentColor" stroke-width="2"/>',
  close: '<path d="M5.500 5.500l13 13M18.500 5.500l-13 13" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round"/>',
  pause: '<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>',
  play: '<path d="M6 3l15 9-15 9z"/>',
  loud: '<path d="M3 9h4l6-5v16l-6-5H3z"/><path d="M16 8c2 2.500 2 5.500 0 8M19 5c4 4 4 10 0 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  mute: '<path d="M3 9h4l6-5v16l-6-5H3z"/><path d="M16 9l6 6M22 9l-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
};
const icon = (name, size = 20) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="currentColor" aria-hidden="true">${ICON[name]}</svg>`;
