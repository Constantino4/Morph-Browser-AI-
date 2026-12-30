import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractPreferredUrlFromBrowsing,
  isRealWebUrl,
  resolveTargetTabForVisualizar,
} from './browserTabFocus.ts';

test('isRealWebUrl accepts only http(s) URLs and rejects internal blank/search URLs', () => {
  assert.equal(isRealWebUrl('https://www.amazon.com.br/gp/bestsellers/'), true);
  assert.equal(isRealWebUrl('http://example.com'), true);
  assert.equal(isRealWebUrl('about:blank'), false);
  assert.equal(isRealWebUrl('about:search?q=test'), false);
  assert.equal(isRealWebUrl(''), false);
  assert.equal(isRealWebUrl(undefined), false);
});

test('resolveTargetTabForVisualizar prefers exact URL match over blank active tab', () => {
  const tabs = [
    { id: 'tab_1', url: 'about:blank', title: 'Nova Aba' },
    { id: 'tab_2', url: 'https://www.amazon.com.br/gp/bestsellers/', title: 'Amazon' },
    { id: 'tab_3', url: 'https://github.com/', title: 'GitHub' },
  ];
  assert.equal(
    resolveTargetTabForVisualizar({
      tabs,
      activeTabId: 'tab_1',
      preferredUrl: 'https://www.amazon.com.br/gp/bestsellers',
    }),
    'tab_2'
  );
  assert.equal(
    resolveTargetTabForVisualizar({
      tabs,
      activeTabId: 'tab_1',
      preferredUrl: 'https://amazon.com.br/dp/123',
    }),
    'tab_2'
  );
});

test('resolveTargetTabForVisualizar falls back to most recent real web tab when active tab is blank', () => {
  const tabs = [
    { id: 'tab_1', url: 'about:blank', title: 'Nova Aba' },
    { id: 'tab_2', url: 'https://example.org', title: 'Example' },
    { id: 'tab_3', url: 'https://www.youtube.com/watch?v=123', title: 'YouTube' },
  ];
  assert.equal(
    resolveTargetTabForVisualizar({ tabs, activeTabId: 'tab_1' }),
    'tab_3'
  );
});

test('resolveTargetTabForVisualizar keeps active tab if it already points to a real URL', () => {
  const tabs = [
    { id: 'tab_1', url: 'https://example.org', title: 'Example' },
    { id: 'tab_2', url: 'https://github.com', title: 'GitHub' },
  ];
  assert.equal(
    resolveTargetTabForVisualizar({ tabs, activeTabId: 'tab_1' }),
    'tab_1'
  );
});

test('extractPreferredUrlFromBrowsing prioritizes waitingForUser URL then latest step URL', () => {
  assert.equal(
    extractPreferredUrlFromBrowsing({
      waitingForUser: { url: 'https://www.amazon.com.br/ap/signin' },
      steps: [{ url: 'https://www.amazon.com.br/' }],
    }),
    'https://www.amazon.com.br/ap/signin'
  );
  assert.equal(
    extractPreferredUrlFromBrowsing({
      steps: [
        { url: 'about:blank' },
        { url: 'https://pt.wikipedia.org/wiki/Angola' },
      ],
    }),
    'https://pt.wikipedia.org/wiki/Angola'
  );
});
