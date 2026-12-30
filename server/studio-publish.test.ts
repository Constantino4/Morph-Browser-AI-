import test from 'node:test';
import assert from 'node:assert/strict';
import {
  slugifyAppTitle,
  isValidPublishedSlug,
  extractAppRoutesFromFiles,
  sanitizeAnalyticsEvent,
  aggregateAnalytics,
  injectPublishedRuntimeBridges,
  stripSrcdocOnlyNavGuard,
  PUBLISH_ANALYTICS_MARKER,
} from './studio-publish';

test('slugifyAppTitle normalizes Portuguese accents, spaces, and short titles', () => {
  assert.equal(slugifyAppTitle('Minha Loja de Calçado & Moda!'), 'minha-loja-de-calcado-moda');
  const shortSlug = slugifyAppTitle('AI');
  assert.equal(isValidPublishedSlug(shortSlug), true);
});

test('isValidPublishedSlug rejects traversal and invalid characters', () => {
  assert.equal(isValidPublishedSlug('minha-loja-1'), true);
  assert.equal(isValidPublishedSlug('../etc'), false);
  assert.equal(isValidPublishedSlug('a/b'), false);
  assert.equal(isValidPublishedSlug('-bad-start'), false);
  assert.equal(isValidPublishedSlug('UPPER'), false);
  assert.equal(isValidPublishedSlug('a'), false);
});

test('extractAppRoutesFromFiles discovers hash and data-route multi-page routes', () => {
  const routes = extractAppRoutesFromFiles({
    'index.html': '<a href="#/produtos">Produtos</a><button data-view="definicoes">Def</button>',
    'src/router.js': "const routes = { '#/': home, '#/carrinho': cart, '#/clientes': clients };",
  });
  assert.ok(routes.includes('#/'));
  assert.ok(routes.includes('#/produtos'));
  assert.ok(routes.includes('#/carrinho'));
  assert.ok(routes.includes('#/clientes'));
  assert.ok(routes.includes('#/definicoes'));
});

test('sanitizeAnalyticsEvent validates types and truncates fields safely', () => {
  assert.equal(sanitizeAnalyticsEvent({ slug: '../bad', type: 'pageview' }), null);
  assert.equal(sanitizeAnalyticsEvent({ slug: 'loja-ok', type: 'evil' }), null);

  const ok = sanitizeAnalyticsEvent({
    slug: 'loja-ok',
    type: 'click',
    visitorId: 'v_abc123!@#',
    page: '#/produtos',
    label: '  Adicionar   ao   Carrinho  ',
  });
  assert.ok(ok);
  assert.equal(ok.slug, 'loja-ok');
  assert.equal(ok.event.type, 'click');
  assert.equal(ok.event.visitorId, 'v_abc123');
  assert.equal(ok.event.label, 'Adicionar ao Carrinho');
});

test('aggregateAnalytics computes views, unique visitors, clicks, errors, and 7-day trend', () => {
  const now = Date.UTC(2026, 11, 29, 12, 0, 0);
  const stats = aggregateAnalytics(
    [
      { type: 'pageview', ts: now, visitorId: 'v1', page: '#/' },
      { type: 'route_change', ts: now + 1000, visitorId: 'v1', page: '#/produtos' },
      { type: 'pageview', ts: now - 86_400_000, visitorId: 'v2', page: '#/' },
      { type: 'click', ts: now + 2000, visitorId: 'v1', page: '#/produtos', label: 'Comprar' },
      { type: 'click', ts: now + 3000, visitorId: 'v2', page: '#/produtos', label: 'Comprar' },
      { type: 'form_submit', ts: now + 4000, visitorId: 'v1', page: '#/checkout', label: '#checkout-form' },
      { type: 'error', ts: now + 5000, visitorId: 'v2', page: '#/checkout', message: 'Boom' },
    ],
    now
  );

  assert.equal(stats.totalViews, 3);
  assert.equal(stats.uniqueVisitors, 2);
  assert.equal(stats.totalClicks, 2);
  assert.equal(stats.totalFormSubmits, 1);
  assert.equal(stats.totalErrors, 1);
  assert.equal(stats.topPages[0].page, '#/');
  assert.equal(stats.topPages[0].views, 2);
  assert.equal(stats.topClicks[0].label, 'Comprar');
  assert.equal(stats.topClicks[0].count, 2);
  assert.equal(stats.dailyViews.length, 7);
  assert.equal(stats.recentErrors[0].message, 'Boom');
});

test('injectPublishedRuntimeBridges adds analytics beacon once and strips srcdoc-only guard', () => {
  const compiled =
    '<!doctype html><html><head><script data-morph-nav-guard>/*x*/</script><title>Demo</title></head><body>Hi</body></html>';
  const stripped = stripSrcdocOnlyNavGuard(compiled);
  assert.equal(stripped.includes('data-morph-nav-guard'), false);

  const published = injectPublishedRuntimeBridges(stripped, 'minha-app');
  assert.equal(published.includes(PUBLISH_ANALYTICS_MARKER), true);
  assert.equal(injectPublishedRuntimeBridges(published, 'minha-app'), published);
});
