// Entry point: hands the page to the game. The static shell in index.html reports anything that goes wrong before the menu is up.
import { createApp } from './game/app.js';
import { installDebug } from './game/debug.js';

const app = createApp({ canvas: document.getElementById('view'), uiRoot: document.getElementById('ui') });
installDebug(app);
app.boot();
