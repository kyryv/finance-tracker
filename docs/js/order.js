// Changing the order of a list: drag the handle (mouse or finger), or use the arrow keys on it.
// The rows around the moved one change places; the moved row itself stays in the page, so touch is not interrupted.
export function sortable(list, moved) {
  const ids = () => [...list.children].map((li) => li.dataset.id);
  const middle = (li) => { const r = li.getBoundingClientRect(); return r.top + r.height / 2; };
  const tell = (li) => moved(li.querySelector('input')?.value ?? '', ids().indexOf(li.dataset.id) + 1, list.children.length);

  list.addEventListener('keydown', (e) => {
    const grip = e.target.closest('.grip'), li = grip?.closest('li');
    if (!li || !['ArrowUp', 'ArrowDown'].includes(e.key)) return;
    e.preventDefault();
    const other = e.key === 'ArrowUp' ? li.previousElementSibling : li.nextElementSibling;
    if (!other) return;
    if (e.key === 'ArrowUp') li.after(other); else li.before(other);
    li.scrollIntoView({ block: 'nearest' });
    tell(li);
  });
  list.addEventListener('pointerdown', (e) => {
    const grip = e.target.closest('.grip'), li = grip?.closest('li');
    if (!li || e.button) return;
    e.preventDefault(); grip.focus({ preventScroll: true });
    const before = ids().join(), box = list.closest('dialog') || document.scrollingElement;
    let y = e.clientY;
    const place = () => {
      let o;
      while ((o = li.previousElementSibling) && y < middle(o)) li.after(o);
      while ((o = li.nextElementSibling) && y > middle(o)) li.before(o);
    };
    const move = (ev) => { if (ev.pointerId === e.pointerId) { y = ev.clientY; place(); } };
    // Near the edge the list scrolls by itself
    const roll = setInterval(() => {
      const r = box.getBoundingClientRect(), by = y < r.top + 50 ? -7 : y > r.bottom - 50 ? 7 : 0;
      if (by) { box.scrollTop += by; place(); }
    }, 16);
    const end = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      clearInterval(roll); li.classList.remove('moving');
      for (const n of ['pointerup', 'pointercancel']) document.removeEventListener(n, end);
      document.removeEventListener('pointermove', move);
      if (ids().join() !== before) tell(li);
    };
    li.classList.add('moving');
    document.addEventListener('pointermove', move);
    for (const n of ['pointerup', 'pointercancel']) document.addEventListener(n, end);
  });
}
