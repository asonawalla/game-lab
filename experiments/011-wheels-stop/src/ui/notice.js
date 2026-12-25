// What the game has to say about itself, on a page of its own: no 3D, no picture, an error, a window that is too small, a picture to look at. And what it says about the records.
import { h } from './dom.js';
import { button } from './kit.js';
import { WINDOWS } from './shape.js';

const KEPT = 'Your records are saved.', NOT_KEPT = 'This browser does not save records, so they are lost with a reload.';
export const NOTICES = {
  webgl: { title: 'This browser cannot draw 3D', text: 'Turn on hardware acceleration in the browser settings, or use the current Chrome, Edge, Firefox or Safari.' },
  context: { title: 'The picture has stopped', text: 'The game is paused. The picture should come back in a few seconds.', late: 'Reload to bring it back.', records: true },
  error: { title: 'The game has stopped', text: 'Reload to start it again.', records: true },
  small: { title: 'This window is too small', text: `Make it at least ${WINDOWS[0].join(' by ')} pixels, or zoom out.`, hands: 'Turn or unfold the phone.', dismiss: 'Continue anyway' },
};
/** What a notice says. wait: it may still mend itself. kept: the records are on the disk. Only what is so is said. Pure. */
export function noticeText(kind, { hands = false, wait = false, kept = true } = {}) {
  const n = NOTICES[kind]; return [(hands && n.hands) || (!wait && n.late) || n.text, !wait && n.records && (kept ? KEPT : NOT_KEPT)].filter(Boolean).join(' ');
}
export function noticeScreen(kind, { onDismiss, onReload, detail, wait, kept, hands }) {
  const n = NOTICES[kind], go = n.dismiss ? button(n.dismiss, onDismiss, { kind: 'primary' }) : !wait && button('Reload', onReload || (() => location.reload()), { kind: 'primary' });
  return h('section', { class: 'notice', role: 'alertdialog', 'aria-label': n.title }, h('h2', {}, n.title), h('p', {}, noticeText(kind, { hands, wait, kept })), detail && h('p', { class: 'detail' }, detail), go);
}

/** A picture that the page around us does not let out as a file: here it is to look at, and the browser has a menu for it. */
export function pictureScreen(url, close, hands) {
  const img = h('img', { alt: 'The picture from the replay' }), text = h('p', {}, hands ? 'Hold a finger on the picture to save it.' : 'Right-click the picture to save it.');
  img.addEventListener('error', () => { text.textContent = 'This page cannot show the picture. Open the game in its own tab.'; img.remove(); }); img.src = url;
  return h('section', { class: 'notice picture', 'aria-label': 'Picture' }, img, h('div', { class: 'under' }, text, button('Close', close)));
}

// ------------------------------------------------------------------------------------------------ records
const SAVE_NOTES = { none: 'This browser does not save records. They last until you close the page.', broken: 'Your saved records could not be read. New ones begin now.', backup: 'Your newest records were damaged. These are from the last good copy.' };
/** {id, text} when the records could not be read or cannot be kept and that has not been said yet, else null. The second may turn out in the middle of a session: the disk is full, or saving is refused. */
export function saveNote(progress, told) {
  const id = progress.persistent === false ? 'none' : progress.loadedFrom; return SAVE_NOTES[id] && !told.has(id) ? { id, text: SAVE_NOTES[id] } : null;
}
export const WEEK_NOTE = 'Safari deletes your records after a week without a visit. The game on your Home Screen keeps them, and starts with new ones.';
/** As soon as there is something to lose, and only once. */
export const weekDue = (ctx) => { const p = ctx.progress; return ctx.hands && p.persistent !== false && p.data.stats.landings > 0 && !p.data.seen.week && ctx.ask('recordsExpire') === true; };
