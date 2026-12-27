// One tooltip for mouse, touch, and keyboard. Keep its full bounds on the
// same side of a hinge as the control that opened it.
export function helpTips(root) {
  const tip = root.querySelector('#tip');
  let owner = null,
    pinned = false;
  const hide = () => {
    if (!owner) return;
    owner.setAttribute('aria-expanded', 'false');
    owner.removeAttribute('aria-describedby');
    owner = null;
    pinned = false;
    tip.hidden = true;
    tip.removeAttribute('data-pinned');
  };
  const position = () => {
    if (!owner?.isConnected) return hide();
    const box = owner.getBoundingClientRect(),
      css = getComputedStyle(root);
    const px = (k) => parseFloat(css.getPropertyValue('--' + k)) || 0;
    let left = px('left'),
      top = px('top'),
      right = root.clientWidth - px('right'),
      bottom = root.clientHeight - px('btm');
    const first = px('first-panel'),
      end = first + px('fold-gap');
    if (root.dataset.fold === 'book') {
      if (box.left < first) right = first;
      else left = end;
    }
    if (root.dataset.fold === 'table') {
      if (box.top < first) bottom = first;
      else top = end;
    }
    const gap = 10;
    tip.style.width = Math.max(0, Math.min(right - left - 2 * gap, 328)) + 'px';
    const x = Math.max(
      left + gap,
      Math.min(box.left + (box.width - tip.offsetWidth) / 2, right - tip.offsetWidth - gap),
    );
    const y =
      box.top - tip.offsetHeight - gap >= top + gap
        ? box.top - tip.offsetHeight - gap
        : Math.min(box.bottom + gap, bottom - tip.offsetHeight - gap);
    tip.style.left = x + 'px';
    tip.style.top = Math.max(top + gap, y) + 'px';
  };
  const show = (button, keep = false) => {
    if (owner !== button) hide();
    owner = button;
    pinned = keep;
    tip.textContent = button.dataset.help;
    tip.hidden = false;
    tip.toggleAttribute('data-pinned', keep);
    button.setAttribute('aria-describedby', 'tip');
    button.setAttribute('aria-expanded', 'true');
    position();
  };
  root.addEventListener('pointerover', (e) => {
    const el = e.target.closest('[data-help]');
    if (el && e.pointerType === 'mouse' && !pinned) show(el);
  });
  root.addEventListener('pointerout', (e) => {
    if (!pinned && owner?.contains(e.target) && !owner.contains(e.relatedTarget)) hide();
  });
  root.addEventListener('focusin', (e) => {
    if (e.target.matches('[data-help]:focus-visible') && !pinned) show(e.target);
  });
  root.addEventListener('focusout', (e) => {
    if (e.target === owner) hide();
  });
  root.addEventListener(
    'pointerdown',
    (e) => {
      if (owner && !owner.contains(e.target) && !tip.contains(e.target)) hide();
    },
    true,
  );
  tip.addEventListener('click', (e) => {
    e.stopPropagation();
    hide();
  });
  root.addEventListener('scroll', hide, true);
  window.addEventListener('resize', hide);
  return {
    hide,
    open: () => !!owner,
    toggle: (button) => (owner === button && pinned ? hide() : show(button, true)),
  };
}
