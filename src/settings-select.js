/* Linea desktop settings selects. Keep real controls; replace only the popup. */
(function () {
  'use strict';
  const dialog = document.getElementById('bgDlg');
  if (!dialog || !window.PointerEvent || !document.body) return;
  let state = null, menu = null, nextId = 0, raf = 0, lastPointer = null;
  const root = document.documentElement;
  const mobile = () => root.classList.contains('mobile') || window.lnApp?.mobile === true;
  const getSelect = e => e instanceof Element ? e.closest('#bgDlg select:not([multiple])') : null;
  const selectable = s => s && !mobile() && !s.matches(':disabled') && s.size <= 1 && s.options.length > 0;
  const visible = s => s.isConnected && !dialog.hidden && s.getClientRects().length > 0;

  function makeMenu() {
    if (menu) return menu;
    menu = document.createElement('div');
    menu.id = 'lnSettingsSelectMenu';
    menu.className = 'lnSettingsSelectMenu';
    menu.setAttribute('role', 'listbox');
    menu.setAttribute('aria-label', 'Options');
    menu.hidden = true;
    document.body.append(menu);
    menu.addEventListener('pointerdown', e => {
      if (e.target.closest('.lnSettingsSelectOption') && e.button === 0) e.preventDefault();
    });
    menu.addEventListener('pointermove', e => {
      const row = e.target.closest('.lnSettingsSelectOption');
      if (row && state) selectActive(Number(row.dataset.index), false);
    });
    menu.addEventListener('click', e => {
      const row = e.target.closest('.lnSettingsSelectOption');
      if (row && state) { e.preventDefault(); commit(Number(row.dataset.index)); }
    });
    return menu;
  }

  function restore(s, name, value) {
    if (value === null) s.removeAttribute(name);
    else s.setAttribute(name, value);
  }
  function close(focus = false) {
    if (!state) return;
    const { select, prior } = state;
    state = null;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (menu) {
      if (typeof menu.hidePopover === 'function') { try { menu.hidePopover(); } catch {} }
      menu.hidden = true;
      menu.replaceChildren();
      menu.removeAttribute('popover');
    }
    select.classList.remove('lnSettingsSelectOpen');
    for (const [name, value] of Object.entries(prior)) restore(select, name, value);
    if (focus && visible(select) && !select.disabled) select.focus({ preventScroll: true });
  }
  function position() {
    if (!state) return;
    const s = state.select;
    if (!visible(s) || !selectable(s)) { close(); return; }
    const r = s.getBoundingClientRect();
    const w = document.documentElement.clientWidth, h = document.documentElement.clientHeight;
    const gap = 6, pad = 10, bottom = h - pad - r.bottom - gap, top = r.top - pad - gap;
    const below = bottom >= Math.min(220, menu.scrollHeight + 2) || bottom >= top;
    const space = Math.max(0, below ? bottom : top);
    if (r.bottom < pad || r.top > h - pad || space < 40) { close(); return; }
    const width = Math.ceil(Math.min(Math.max(r.width, 160), w - 2 * pad));
    menu.style.width = width + 'px';
    menu.style.maxHeight = Math.floor(Math.min(310, space)) + 'px';
    menu.style.left = Math.round(Math.max(pad, Math.min(r.left, w - pad - width))) + 'px';
    menu.style.top = below
      ? Math.round(r.bottom + gap) + 'px'
      : Math.max(pad, Math.round(r.top - gap - menu.offsetHeight)) + 'px';
    menu.dataset.direction = below ? 'down' : 'up';
  }
  function requestPosition() {
    if (!state || raf) return;
    raf = requestAnimationFrame(() => { raf = 0; position(); });
  }
  function enabledIndex(i) {
    return state && state.rows.has(i) && !state.rows.get(i).disabled;
  }
  function selectActive(i, scroll = true) {
    if (!enabledIndex(i)) return;
    if (state.active !== i) {
      state.rows.get(state.active)?.classList.remove('is-active');
      state.active = i;
      const row = state.rows.get(i);
      row.classList.add('is-active');
      state.select.setAttribute('aria-activedescendant', row.id);
    }
    if (scroll) {
      const row = state.rows.get(i);
      const m = menu.getBoundingClientRect(), r = row.getBoundingClientRect();
      if (r.top < m.top + 4) menu.scrollTop -= m.top + 4 - r.top;
      else if (r.bottom > m.bottom - 4) menu.scrollTop += r.bottom - m.bottom + 4;
    }
  }
  function step(delta) {
    let i = state.enabled.indexOf(state.active);
    i = (i + delta + state.enabled.length) % state.enabled.length;
    selectActive(state.enabled[i]);
  }
  function commit(i) {
    if (!enabledIndex(i)) return;
    const s = state.select, different = s.selectedIndex !== i;
    s.selectedIndex = i;
    close(true);
    if (different) {
      s.dispatchEvent(new Event('input', { bubbles: true }));
      s.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  function open(s) {
    if (!selectable(s) || !visible(s)) return false;
    if (state?.select === s) { close(true); return true; }
    close();
    const enabled = [], rows = new Map();
    const frag = document.createDocumentFragment(), list = makeMenu();
    let count = 0, group = null;
    for (let i = 0; i < s.options.length; i++) {
      const o = s.options[i], g = o.parentElement?.tagName === 'OPTGROUP' ? o.parentElement : null;
      if (o.hidden || g?.hidden) continue;
      if (g && g !== group) {
        const h = document.createElement('div');
        h.className = 'lnSettingsSelectGroup';
        h.setAttribute('role', 'presentation');
        h.textContent = g.label;
        frag.append(h);
      }
      group = g;
      const row = document.createElement('div');
      row.className = 'lnSettingsSelectOption';
      row.id = 'lnSettingsSelectRow-' + (++nextId);
      row.dataset.index = i;
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(i === s.selectedIndex));
      row.disabled = o.disabled || !!g?.disabled;
      row.setAttribute('aria-disabled', String(row.disabled));
      if (!row.disabled) enabled.push(i);
      const label = document.createElement('span');
      label.textContent = o.label;
      const mark = document.createElement('span');
      mark.className = 'lnSettingsSelectCheck';
      mark.setAttribute('aria-hidden', 'true');
      row.append(label, mark);
      frag.append(row);
      rows.set(i, row);
      count++;
    }
    if (!enabled.length || !count) return false;
    const prior = {};
    for (const name of ['aria-controls','aria-expanded','aria-activedescendant']) prior[name] = s.getAttribute(name);
    state = { select: s, rows, enabled, active: -1, prior, typed: '', typedAt: 0 };
    list.replaceChildren(frag);
    list.hidden = false; list.scrollTop = 0;
    list.style.maxHeight = '310px';
    list.style.top = '0px'; list.style.left = '0px';
    if (typeof list.showPopover === 'function') {
      list.setAttribute('popover', 'manual');
      try { list.showPopover(); } catch { list.removeAttribute('popover'); }
    }
    s.classList.add('lnSettingsSelectOpen');
    s.setAttribute('aria-controls', list.id);
    s.setAttribute('aria-expanded', 'true');
    const label = (s.getAttribute('aria-label') || [...(s.labels?.[0]?.childNodes || [])].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ').trim() || 'Options');
    list.setAttribute('aria-label', label);
    s.focus({ preventScroll: true });
    position();
    if (!state) return false;
    selectActive(enabled.includes(s.selectedIndex) ? s.selectedIndex : enabled[0]);
    return true;
  }

  document.addEventListener('pointerdown', e => {
    const s = getSelect(e.target);
    if (selectable(s) && e.button === 0) {
      // Suppress the Windows native popup on pointer activation.
      if (open(s)) { e.preventDefault(); lastPointer = s; setTimeout(() => { if (lastPointer === s) lastPointer = null; }, 800); }
      return;
    }
    if (state && !menu.contains(e.target)) close();
  }, true);
  document.addEventListener('click', e => {
    const s = getSelect(e.target);
    if (selectable(s)) {
      if (lastPointer === s) { lastPointer = null; e.preventDefault(); return; }
      if (e.detail === 0 && open(s)) e.preventDefault();
    } else if (state && !menu.contains(e.target)) close();
  }, true);
  document.addEventListener('focusin', e => {
    if (state && e.target !== state.select && !menu.contains(e.target)) close();
  }, true);
  document.addEventListener('keydown', e => {
    const s = getSelect(e.target);
    if (state && e.target === state.select) {
      // Escape must not reach the global settings/dialog shortcut.
      if (e.key === 'Tab') { close(); return; }
      if (e.key === 'Escape' || e.key === 'F4' || (e.altKey && e.key === 'ArrowUp')) close(true);
      else if (e.key === 'Enter' || e.key === ' ') commit(state.active);
      else if (e.key === 'ArrowDown') step(1);
      else if (e.key === 'ArrowUp') step(-1);
      else if (e.key === 'Home') selectActive(state.enabled[0]);
      else if (e.key === 'End') selectActive(state.enabled.at(-1));
      else if (e.key === 'PageDown' || e.key === 'PageUp') {
        const i = state.enabled.indexOf(state.active) + (e.key === 'PageDown' ? 7 : -7);
        selectActive(state.enabled[Math.max(0, Math.min(state.enabled.length - 1, i))]);
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const now = performance.now(), char = e.key.toLocaleLowerCase();
        state.typed = now - state.typedAt > 750 ? char : state.typed + char;
        state.typedAt = now;
        let needle = state.typed;
        if ([...needle].every(c => c === char)) needle = char;
        const start = state.enabled.indexOf(state.active);
        const ordered = state.enabled.slice(start + 1).concat(state.enabled.slice(0, start + 1));
        let idx = ordered.find(i => state.select.options[i].label.toLocaleLowerCase().startsWith(needle));
        if (idx === undefined && needle.length > 1) {
          state.typed = char;
          idx = ordered.find(i => state.select.options[i].label.toLocaleLowerCase().startsWith(char));
        }
        if (idx !== undefined) selectActive(idx);
      } else return;
      e.preventDefault(); e.stopImmediatePropagation();
    } else if (selectable(s) && ['ArrowDown','ArrowUp','Enter',' ','F4'].includes(e.key) && !e.ctrlKey && !e.metaKey) {
      if (open(s)) { e.preventDefault(); e.stopImmediatePropagation(); }
    }
  }, true);
  document.addEventListener('change', e => {
    if (state && e.target === state.select) close(true);
  }, true);
  document.addEventListener('scroll', e => {
    if (state && !menu.contains(e.target)) requestPosition();
  }, true);
  window.addEventListener('resize', requestPosition);
  window.addEventListener('blur', () => close());
  new MutationObserver(() => {
    if (state && (!visible(state.select) || mobile() || state.select.matches(':disabled'))) close();
    else requestPosition();
  }).observe(dialog, { attributes: true, subtree: true, attributeFilter: ['hidden','disabled','class'] });
  new MutationObserver(() => { if (mobile()) close(); else requestPosition(); })
    .observe(root, { attributes: true, attributeFilter: ['class'] });
})();
