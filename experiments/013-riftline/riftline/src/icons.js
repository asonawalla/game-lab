const paths = {
  down: '<path d="m5 9 7 7 7-7" stroke-width="2.5"/>',
  pause: '<path d="M5 4h5v16H5zm9 0h5v16h-5z" fill="currentColor" stroke="none"/>',
  sound:
    '<path d="m12 3-7 6H2v6h3l7 6z" fill="currentColor" stroke="none"/><path d="M16 8q4 4 0 8m3-11q7 7 0 14"/>',
  mute: '<path d="m12 3-7 6H2v6h3l7 6z" fill="currentColor" stroke="none"/><path d="m16 9 6 6m-6 0 6-6"/>',
  settings:
    '<path fill-rule="evenodd" fill="currentColor" stroke="none" d="m9.6 1-.7 2.7-2 .9L4.4 3.3 1.3 8l2.2 2-.2 2.1L1 14l2.4 4.9 2.9-.9 1.8 1.2.5 2.9 5.4.2.9-2.8 2-1 2.5 1.3 3.1-4.5-2.1-2 .2-2.3L23 9.2l-2.4-5-3 .9-1.8-1.2L15 1zm2.4 6a4.8 4.8 0 1 0 0 9.6A4.8 4.8 0 0 0 12 7Z"/>',
  star: '<path d="m12 1.5 3.25 6.6 7.25 1.05-5.25 5.12 1.24 7.23L12 18.08 5.5 21.5l1.24-7.23L1.5 9.15l7.25-1.06z" stroke="none" fill="currentColor"/>',
  lock: '<rect x="4" y="10" width="16" height="12" rx="2" fill="currentColor" stroke="none"/><path d="M7 10V7a5 5 0 0 1 10 0v3" stroke-width="2.6"/>',
  arrow: '<path d="M15 5 8 12l7 7" stroke-width="3"/>',
  right: '<path d="m9 5 7 7-7 7" stroke-width="3"/>',
  close: '<path d="m5 5 14 14M5 19 19 5" stroke-width="2.8"/>',
  supply:
    '<g stroke-width=".5" stroke="#062516"><path d="M2 21 5 7 10 3 14 16Z" fill="#15bf53"/><path d="m3 19 8-12 9-6 1 8-8 12-9 2Z" fill="#57f973"/><path d="M20 1 16 11 4 23l9-2 8-12Z" fill="#08a33c"/><path d="M4 21 11 7l9-6-6 9Z" fill="#c0ffac"/><path d="m13 21 5-7 5-3-1 7Z" fill="#36d759"/></g>',
  time: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.3" stroke-width="2.8"/>',
  trooper:
    '<circle cx="12" cy="7" r="4" fill="currentColor"/><path fill="currentColor" d="m4 20 1-5 5-2h4l5 2 1 5z"/>',
};
export const icon = (name, style = '') =>
  '<svg aria-hidden="true" class="ico ' +
  style +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">' +
  (paths[name] || '') +
  '</svg>';

// Custom single-color lettering with open angles at small sizes.
export const wordmark = `<svg class="wordmark" role="img" aria-label="Riftline" viewBox="0 0 326 70">
  <g fill="currentColor" fill-rule="evenodd" transform="translate(10 3) skewX(-8)">
    <path d="M0 0h49l8 8v27l-10 8 13 21H40L27 44h-9v20H0V16l18 10v4h21V14H0Z"/>
    <path d="M65 0h16v12H65zm0 17h16v47H65z"/>
    <path d="M91 64V30h-6V17h6V8l8-8h27v12h-17l-2 2v3h16v13h-16v34Z"/>
    <path d="M133 8h16v9h14v13h-14v19l2 2h12v13h-22l-8-8V30h-6V17h6zM170 0h16v64h-16zM193 0h16v12h-16zm0 17h16v47h-16z"/>
    <path d="M216 17h37l8 8v39h-16V32l-2-2h-11v34h-16Z"/>
    <path d="M267 25l8-8h29l8 8v21h-29v4l2 2h27v12h-37l-8-8Zm16 10h14v-4l-2-2h-10l-2 2Z"/>
  </g>
</svg>`;
