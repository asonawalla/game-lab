// Screenshot of the debug build in headless Chromium.
// Usage: node tools/shot.js <name> [query] [virtual ms] [WxH]      ->  build/<name>.png
//   node tools/shot.js title
//   node tools/shot.js act2 "t=run&col=262&gap=90&ff=2"            start at a level column, fast-forward 2 s
//   node tools/shot.js finale "t=rec&ff=86"                        replay the bot recording for 86 s
// Query hooks live at the bottom of src/game.js (t=run|desk|saved|intro|rec, col, gap, freeze, ff, win, au, touch).
const { execFileSync } = require('child_process');
const path = require('path');
const { findChrome } = require('./chrome');
const [name = 'shot', query = '', ms = '1500', size = '1280x720'] = process.argv.slice(2);
const build = path.join(__dirname, '..', 'build'), file = path.join(build, name + '.png');
execFileSync(findChrome(), ['--headless', '--mute-audio', '--disable-gpu', '--hide-scrollbars', '--window-size=' + size.replace('x', ','), '--autoplay-policy=no-user-gesture-required',
  '--virtual-time-budget=' + ms, '--screenshot=' + file, 'file://' + path.join(build, 'debug.html') + (query ? '?' + query : '')], { stdio: 'ignore' });
console.log(file);
