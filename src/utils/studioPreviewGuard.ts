/**
 * Shared navigation guard injected into sandboxed Studio preview srcDoc iframes.
 *
 * Inside an `<iframe srcdoc="...">`, clicking `<a href="/">`, `<a href="#section">`,
 * `<a href="/dashboard">`, `<a href="">`, or submitting an unhandled `<form>` resolves
 * against the parent Morph AI Browser URL and loads Morph's own loading screen
 * ("Morph AI Browser - A abrir...") right inside the Studio preview box.
 *
 * This guard keeps every app click/submit handler working normally while preventing
 * the iframe document from ever navigating away from the generated app.
 */

export const STUDIO_PREVIEW_NAV_GUARD_MARKER = 'data-morph-nav-guard';

export const STUDIO_PREVIEW_NAV_GUARD_SCRIPT = `<script ${STUDIO_PREVIEW_NAV_GUARD_MARKER}>
(function(){
  if (window.__morphPreviewNavGuardInstalled) return;
  window.__morphPreviewNavGuardInstalled = true;

  function findClosestAnchor(target){
    var node = target;
    while (node && node !== document && node !== window) {
      if (node.nodeType === 1 && String(node.tagName || '').toLowerCase() === 'a') {
        return node;
      }
      node = node.parentNode;
    }
    return null;
  }

  function isSameHostOrigin(urlStr){
    try {
      var assetBase = window.__MORPH_ASSET_BASE__;
      if (!assetBase) return false;
      var resolved = new URL(urlStr, assetBase);
      var host = new URL(assetBase);
      return resolved.origin === host.origin;
    } catch (e) {
      return false;
    }
  }

  function shouldBlockAnchorHref(rawHref, anchor){
    if (anchor && anchor.hasAttribute && anchor.hasAttribute('download')) return false;
    var href = String(rawHref === null || rawHref === undefined ? '' : rawHref).trim();
    if (!href) return true;
    var low = href.toLowerCase();
    if (
      low.indexOf('mailto:') === 0 ||
      low.indexOf('tel:') === 0 ||
      low.indexOf('javascript:') === 0 ||
      low.indexOf('data:') === 0 ||
      low.indexOf('blob:') === 0
    ) {
      return false;
    }
    // Any hash, root-relative, dot-relative, query, or plain filename URL would resolve against parent origin in srcdoc
    if (
      href.charAt(0) === '#' ||
      href.charAt(0) === '/' ||
      href.charAt(0) === '?' ||
      href.indexOf('./') === 0 ||
      href.indexOf('../') === 0 ||
      !/^[a-z][a-z0-9+.-]*:/i.test(href)
    ) {
      return true;
    }
    if (isSameHostOrigin(href)) return true;
    if (low.indexOf('http://') === 0 || low.indexOf('https://') === 0) return true;
    return false;
  }

  function handleHashScroll(rawHref){
    if (!rawHref || rawHref === '#') return;
    var id = rawHref.charAt(0) === '#' ? rawHref.slice(1) : rawHref;
    if (!id) return;
    try { id = decodeURIComponent(id); } catch (e) {}
    var target = document.getElementById(id);
    if (!target) {
      try {
        target = document.querySelector('[name="' + id.replace(/"/g, '') + '"]') ||
                 document.querySelector('[data-section="' + id.replace(/"/g, '') + '"]');
      } catch (e) {}
    }
    if (target && typeof target.scrollIntoView === 'function') {
      try { target.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { target.scrollIntoView(); }
    }
    try {
      window.dispatchEvent(new Event('hashchange'));
    } catch (e) {}
  }

  function safeTryPatchHistory(){
    if (!window.history) return;
    ['pushState', 'replaceState'].forEach(function(method){
      var orig = window.history[method];
      if (typeof orig !== 'function') return;
      window.history[method] = function(){
        try {
          return orig.apply(window.history, arguments);
        } catch (err) {
          // Opaque srcdoc iframes throw SecurityError on pushState/replaceState; never abort click handlers!
          try {
            window.dispatchEvent(new Event('popstate'));
          } catch (e2) {}
          return undefined;
        }
      };
    });
  }

  function safeTryPatchFormSubmit(){
    if (typeof HTMLFormElement === 'undefined' || !HTMLFormElement.prototype) return;
    var origSubmit = HTMLFormElement.prototype.submit;
    if (typeof origSubmit !== 'function') return;
    HTMLFormElement.prototype.submit = function(){
      try {
        var ev;
        if (typeof Event === 'function') {
          ev = new Event('submit', { bubbles: true, cancelable: true });
        } else {
          ev = document.createEvent('Event');
          ev.initEvent('submit', true, true);
        }
        this.dispatchEvent(ev);
      } catch (e) {}
      // Intentionally do NOT fall through to native submit, which reloads parent Morph origin inside srcdoc
      return undefined;
    };
  }

  safeTryPatchHistory();
  safeTryPatchFormSubmit();

  // Capture click listener prevents native iframe navigation even if an app handler calls stopPropagation() or throws
  window.addEventListener('click', function(e){
    var anchor = findClosestAnchor(e.target);
    if (!anchor) return;
    if (!anchor.hasAttribute('href')) return;
    var rawHref = anchor.getAttribute('href');
    if (!shouldBlockAnchorHref(rawHref, anchor)) return;
    e.preventDefault();

    var trimmed = String(rawHref || '').trim();
    if (trimmed.charAt(0) === '#') {
      // Wait one tick so any app click listener finishes updating DOM before scrolling
      setTimeout(function(){ handleHashScroll(trimmed); }, 0);
    }
  }, true);

  // Bubble submit listener blocks native form reload if app did not preventDefault() or threw before calling it
  window.addEventListener('submit', function(e){
    if (!e.defaultPrevented) {
      e.preventDefault();
    }
  }, false);

  // Bubble click safety net for any dynamically adjusted anchor target
  window.addEventListener('click', function(e){
    if (e.defaultPrevented) return;
    var anchor = findClosestAnchor(e.target);
    if (anchor && anchor.hasAttribute('href') && shouldBlockAnchorHref(anchor.getAttribute('href'), anchor)) {
      e.preventDefault();
    }
  }, false);
})();
</script>`;

export function isHrefBlockedFromSrcdocNavigation(href: string, assetBase?: string): boolean {
  const trimmed = String(href ?? '').trim();
  if (!trimmed) return true;
  const low = trimmed.toLowerCase();
  if (
    low.startsWith('mailto:') ||
    low.startsWith('tel:') ||
    low.startsWith('javascript:') ||
    low.startsWith('data:') ||
    low.startsWith('blob:')
  ) {
    return false;
  }
  if (
    trimmed.startsWith('#') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('?') ||
    trimmed.startsWith('./') ||
    trimmed.startsWith('../') ||
    !/^[a-z][a-z0-9+.-]*:/i.test(trimmed)
  ) {
    return true;
  }
  if (assetBase) {
    try {
      if (new URL(trimmed).origin === new URL(assetBase).origin) return true;
    } catch {
      // ignore invalid URL
    }
  }
  return low.startsWith('http://') || low.startsWith('https://');
}

export function injectStudioPreviewNavGuard(html: string): string {
  const input = String(html || '');
  if (!input) return input;
  if (input.includes(STUDIO_PREVIEW_NAV_GUARD_MARKER)) return input;
  if (/<head[^>]*>/i.test(input)) {
    return input.replace(/<head([^>]*)>/i, `<head$1>\n${STUDIO_PREVIEW_NAV_GUARD_SCRIPT}`);
  }
  return `${STUDIO_PREVIEW_NAV_GUARD_SCRIPT}\n${input}`;
}
