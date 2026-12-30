// The top of every window: its title and a cross to close it, always in the same place.
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
// The title gets the focus, so that Enter does not close the window by accident and no keyboard opens on a phone.
export const windowTop = (title) => `<header class="win"><h2 tabindex="-1" autofocus>${esc(title)}</h2><button type="button" class="icon" data-close aria-label="Close">${CROSS}</button></header>`;
// The cross does the same as Escape: a window with unsaved choices can still ask first.
export function closable(dialog) {
  dialog.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]') && dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
  });
}
