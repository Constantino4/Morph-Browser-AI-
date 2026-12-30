import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canSendBrowserNotification,
  getEffectiveSitePermission,
  getMicrophoneBlockedMessage,
  isMicrophoneBlocked,
  toChromiumBlockedPermissionKeys,
  toChromiumGrantedPermissions,
} from './sitePermissions.ts';

test('getEffectiveSitePermission defaults to ask and respects explicit settings', () => {
  assert.equal(getEffectiveSitePermission(undefined, 'microphone'), 'ask');
  assert.equal(getEffectiveSitePermission({ microphone: 'block' }, 'microphone'), 'block');
  assert.equal(getEffectiveSitePermission({ microphone: 'allow' }, 'microphone'), 'allow');
  assert.equal(isMicrophoneBlocked({ microphone: 'block' }), true);
  assert.equal(isMicrophoneBlocked({ microphone: 'ask' }), false);
  assert.equal(isMicrophoneBlocked({ microphone: 'allow' }), false);
  assert.match(getMicrophoneBlockedMessage(), /Microfone/i);
});

test('canSendBrowserNotification respects both notificationsEnabled and sitePermissions.notifications', () => {
  assert.equal(canSendBrowserNotification({ notificationsEnabled: true, sitePermissions: {} }), true);
  assert.equal(canSendBrowserNotification({ notificationsEnabled: false, sitePermissions: { notifications: 'allow' } }), false);
  assert.equal(canSendBrowserNotification({ notificationsEnabled: true, sitePermissions: { notifications: 'block' } }), false);
  assert.equal(canSendBrowserNotification({ notificationsEnabled: true, sitePermissions: { notifications: 'allow' } }), true);
});

test('toChromiumGrantedPermissions and toChromiumBlockedPermissionKeys map Settings keys accurately', () => {
  const perms = {
    microphone: 'block' as const,
    camera: 'allow' as const,
    location: 'allow' as const,
    notifications: 'block' as const,
    clipboard: 'allow' as const,
  };
  assert.deepEqual(toChromiumGrantedPermissions(perms).sort(), [
    'camera',
    'clipboard-read',
    'clipboard-write',
    'geolocation',
  ]);
  assert.deepEqual(toChromiumBlockedPermissionKeys(perms), ['microphone', 'notifications']);
});
