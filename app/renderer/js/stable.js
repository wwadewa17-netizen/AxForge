"use strict";
/* AxForge — flicker-free rendering.
   setHTML(el, html): writes markup into an element ONLY when it really changed.
   - same markup  -> nothing is touched (no node is rebuilt, no image reloads, no animation restarts)
   - only new items were appended at the end (e.g. "Show more") -> just the new items are added
   - anything else -> normal replace. */
function setHTML(el, html) {
  if (!el) return false;
  html = String(html == null ? '' : html);
  const prev = el._sh;
  if (prev === html && el._sn === el.childNodes.length) return false;
  if (prev && prev.length < html.length && html.startsWith(prev) && el._sn === el.childNodes.length && html.charAt(prev.length) === '<') {
    el.insertAdjacentHTML('beforeend', html.slice(prev.length));
  } else {
    el.innerHTML = html;
  }
  el._sh = html; el._sn = el.childNodes.length;
  return true;
}
/* sets textContent only when different (avoids needless text-node swaps) */
function setText(el, txt) { if (el && el.textContent !== txt) el.textContent = txt; }
