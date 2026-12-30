import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STUDIO_PREVIEW_NAV_GUARD_MARKER,
  injectStudioPreviewNavGuard,
  isHrefBlockedFromSrcdocNavigation,
} from './studioPreviewGuard';

test('blocks hash, root-relative, empty, relative, query, and external links from navigating srcdoc iframe', () => {
  assert.equal(isHrefBlockedFromSrcdocNavigation(''), true);
  assert.equal(isHrefBlockedFromSrcdocNavigation('#'), true);
  assert.equal(isHrefBlockedFromSrcdocNavigation('#ofertas'), true);
  assert.equal(isHrefBlockedFromSrcdocNavigation('/'), true);
  assert.equal(isHrefBlockedFromSrcdocNavigation('/dashboard'), true);
  assert.equal(isHrefBlockedFromSrcdocNavigation('./produtos.html'), true);
  assert.equal(isHrefBlockedFromSrcdocNavigation('../home'), true);
  assert.equal(isHrefBlockedFromSrcdocNavigation('?tab=orders'), true);
  assert.equal(isHrefBlockedFromSrcdocNavigation('index.html'), true);
  assert.equal(isHrefBlockedFromSrcdocNavigation('https://example.com'), true);
  assert.equal(
    isHrefBlockedFromSrcdocNavigation('https://app.example.com/chat', 'https://app.example.com'),
    true
  );
});

test('allows safe non-navigating protocols', () => {
  assert.equal(isHrefBlockedFromSrcdocNavigation('mailto:test@example.com'), false);
  assert.equal(isHrefBlockedFromSrcdocNavigation('tel:+351912345678'), false);
  assert.equal(isHrefBlockedFromSrcdocNavigation('javascript:void(0)'), false);
  assert.equal(isHrefBlockedFromSrcdocNavigation('data:text/plain;base64,YQ=='), false);
  assert.equal(isHrefBlockedFromSrcdocNavigation('blob:https://example.com/123'), false);
});

test('injectStudioPreviewNavGuard injects once inside head or prepends when no head exists', () => {
  const html = '<!doctype html><html><head><title>App</title></head><body><a href="/">Home</a></body></html>';
  const once = injectStudioPreviewNavGuard(html);
  assert.ok(once.includes(STUDIO_PREVIEW_NAV_GUARD_MARKER));
  assert.ok(once.indexOf(STUDIO_PREVIEW_NAV_GUARD_MARKER) < once.indexOf('<title>'));

  const twice = injectStudioPreviewNavGuard(once);
  assert.equal(twice, once);

  const fragment = '<div><a href="#x">X</a></div>';
  const guardedFragment = injectStudioPreviewNavGuard(fragment);
  assert.ok(guardedFragment.startsWith(`<script ${STUDIO_PREVIEW_NAV_GUARD_MARKER}>`));
});
