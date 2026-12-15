// Finds a Chromium to run headless checks with: $CHROME, a Playwright download, or an installed browser.
const fs = require('fs'), os = require('os'), path = require('path');

function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const found = [];
  const walk = (dir, depth) => {
    let names = []; try { names = fs.readdirSync(dir); } catch (e) { return; }
    for (const n of names) {
      const p = path.join(dir, n);
      if (/^(chrome-headless-shell|headless_shell|chrome|Chromium)$/.test(n)) { try { if (fs.statSync(p).isFile()) found.push(p); } catch (e) { /* unreadable */ } }
      else if (depth > 0 && !n.startsWith('.')) { try { if (fs.statSync(p).isDirectory()) walk(p, depth - 1); } catch (e) { /* unreadable */ } }
    }
  };
  for (const cache of [path.join(os.homedir(), 'Library/Caches/ms-playwright'), path.join(os.homedir(), '.cache/ms-playwright')]) walk(cache, 5);
  found.sort((a, b) => (/headless/.test(b) - /headless/.test(a)) || b.localeCompare(a));   // headless shell first, newest first
  const installed = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  const pick = found.concat(installed).find(p => fs.existsSync(p));
  if (!pick) throw new Error('No Chromium found. Set CHROME=/path/to/chrome, or run: npx playwright install chromium-headless-shell');
  return pick;
}

module.exports = { findChrome };
