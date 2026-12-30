import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPhotoSearchQuery,
  extractBingImageUrls,
  extractCatalogProductsFromCode,
  inferDomainProductPhotoQueries,
  isCleanEditorialPhotoUrl,
  translateProductNameForPhotoSearch,
} from './studio-photo-search.ts';

test('isCleanEditorialPhotoUrl blocks watermarked stock domains and allows clean HTTPS photos', () => {
  assert.equal(isCleanEditorialPhotoUrl('https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=800'), true);
  assert.equal(isCleanEditorialPhotoUrl('https://m.media-amazon.com/images/I/61fJZu8p1FL._AC_SL1500_.jpg'), true);
  assert.equal(isCleanEditorialPhotoUrl('https://images.pexels.com/photos/34075323/pexels-photo-34075323.jpeg'), true);

  assert.equal(isCleanEditorialPhotoUrl('https://thumbs.dreamstime.com/b/watch.jpg'), false);
  assert.equal(isCleanEditorialPhotoUrl('https://static.vecteezy.com/system/resources/previews/1.jpg'), false);
  assert.equal(isCleanEditorialPhotoUrl('https://as2.ftcdn.net/v2/jpg/09/80/98/11/1000_F.jpg'), false);
  assert.equal(isCleanEditorialPhotoUrl('https://img.freepik.com/premium-photo/shoes.jpg'), false);
  assert.equal(isCleanEditorialPhotoUrl('https://example.com/icon.svg'), false);
  assert.equal(isCleanEditorialPhotoUrl('http://insecure.example.com/photo.jpg'), false);
});

test('extractBingImageUrls filters watermarked domains and prioritizes preferred hosts', () => {
  const sampleHtml = `
    murl&quot;:&quot;https://thumbs.dreamstime.com/b/bad.jpg&quot;
    murl&quot;:&quot;https://othercdn.example.com/photo.jpg&quot;
    murl&quot;:&quot;https://images.pexels.com/photos/1234/photo.jpeg&quot;
    murl&quot;:&quot;https://m.media-amazon.com/images/I/test.jpg&quot;
  `;
  const urls = extractBingImageUrls(sampleHtml);
  assert.equal(urls.length, 3);
  assert.ok(urls[0].includes('pexels.com') || urls[0].includes('media-amazon.com'));
  assert.equal(urls.some((u) => u.includes('dreamstime')), false);
});

test('buildPhotoSearchQuery strips Portuguese filler words and inferDomainProductPhotoQueries returns rich sets', () => {
  const q = buildPhotoSearchQuery('Fotografia editorial profissional em estúdio para auscultadores wireless');
  assert.match(q, /auscultadores wireless/i);
  assert.doesNotMatch(q, /\beditorial\b/i);

  const amazonQueries = inferDomainProductPhotoQueries('Cria uma loja inspirada na Amazon');
  assert.ok(amazonQueries.length >= 5);
  assert.equal(amazonQueries[0].key, 'hero');
  assert.ok(amazonQueries.some((item) => /headphones/i.test(item.query)));
});

test('translateProductNameForPhotoSearch maps Portuguese catalog items to crisp English queries', () => {
  assert.match(translateProductNameForPhotoSearch('Teclado Mecânico RGB'), /mechanical keyboard/i);
  assert.match(translateProductNameForPhotoSearch('Monitor 4K 27 polegadas'), /4k computer monitor/i);
  assert.match(translateProductNameForPhotoSearch('Cadeira Ergonómica Gamer'), /ergonomic office gaming chair/i);
  assert.match(translateProductNameForPhotoSearch('Lâmpada Inteligente Wi-Fi'), /smart wifi led lamp/i);
  assert.match(translateProductNameForPhotoSearch('Mochila para Laptop'), /laptop backpack/i);
});

test('extractCatalogProductsFromCode extracts product entries and skips non-product config', () => {
  const sampleCatalog = `
    export const CATEGORIES = [{ id: 'all', label: 'Todos' }];
    export const PRODUCTS = [
      { id: 1, name: 'Teclado Mecânico RGB', category: 'Periféricos', price: 120, imageKey: 'keyboard' },
      { id: 2, name: 'Monitor 4K 27 polegadas', category: 'Monitores', price: 450, image: STUDIO_ASSETS.monitor },
      { id: 3, name: 'Mochila para Laptop', category: 'Acessórios', price: 65, rating: 4.8 },
    ];
  `;
  const products = extractCatalogProductsFromCode(sampleCatalog);
  assert.equal(products.length, 3);
  assert.equal(products[0].name, 'Teclado Mecânico RGB');
  assert.equal(products[0].imageKey, 'keyboard');
  assert.equal(products[2].name, 'Mochila para Laptop');
});

