# Security Specification — Morph AI Browser Firestore

## 1. Data Invariants
1. **Strict Ownership & Email Verification**: Every document under `/users/{userId}` and its subcollections (`workspace`, `messages`, `backgroundJobs`, `plugins`, `phoneNotifications`, `memoryNotes`, `routines`, `browserPrefs`, `bookmarks`, `browsingHistory`, `credentialVault`, `sessionVault`, `codeProjects`, `codeProjects/{projectId}/files`) is owned strictly by `userId == request.auth.uid` with `request.auth.token.email_verified == true`.
2. **PII & Secret Isolation**: User email/profile reside exclusively in `/users/{userId}` (`list` disabled). Sensitive bridge/Telegram tokens never persist in Firestore and stay strictly server-side; `/users/{userId}/plugins/{pluginId}` stores only non-secret user preferences, slash shortcuts, site rules, and public endpoint URLs. `/users/{userId}/credentialVault/{credId}` and `/users/{userId}/sessionVault/{vaultId}` store strictly server-side AES-256-GCM encrypted envelopes (`ciphertext`, `iv`, `authTag`) and never plaintext secrets. Incognito browsing never persists to `browsingHistory` or `sessionVault`. `/users/{userId}/codeProjects/{projectId}` and `/files/{fileId}` store user/agent-authored project metadata, source files, and execution summaries strictly per verified owner.
3. **Master Gate Relational Sync**: All subcollections under `/users/{userId}/...` verify parent user profile existence via `exists(/databases/$(database)/documents/users/$(userId))` on create/update (with `existsAfter` support for batched initial registration), and `codeProjects/{projectId}/files` additionally verifies parent `codeProjects/{projectId}` existence (`exists` or `existsAfter`).
4. **Strict Keys & Immutable Identity/Temporal Fields**: Every `create` verifies both `hasAll` and `hasOnly`. Every `update` is decomposed into action branches gated by `affectedKeys().hasOnly(...)` after `isValid[Entity](incoming())`, preserving immutable `uid`/`userId`/`id`/`projectId` and `createdAt` while requiring `updatedAt == request.time`.
5. **Bounded Arrays & Strings (No DoW / 1MB Overflow)**: All strings enforce `.size() <= MAX` bounds. Arrays (`tabs <= 15`, `historyTopics <= 25`, `timelineSteps <= 30`, `rssFeeds <= 15`, `shortcuts <= 25`, `siteRules <= 40`, `enabledExtensions <= 20`, `homeShortcuts <= 20`) and numeric ranges (`intervalMinutes` 5..10080, `ciphertext <= 16000` for credentials and `<= 500000` for sessions, `code <= 260000` for codeProjects, `path <= 180` and `content <= 260000` for codeProjects files) enforce strict caps and type checks.

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Write**: Writing `/users/u1` without `request.auth`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` attempting to create `/users/u1`.
3. **Cross-User PII Read (`get`)**: User `u2` reading `/users/u1`.
4. **Blanket User List Scraping**: Any user executing `list` on `/users`.
5. **Identity Spoofing on Profile**: User `u1` creating `/users/u1` with `uid: "u2"`.
6. **Shadow Field Injection on Profile**: User `u1` creating `/users/u1` with extra ghost field `isAdmin: true`.
7. **Invalid Path ID Poisoning**: Creating `/users/u1/messages/bad$id/..` failing `isValidId()`.
8. **Timestamp Forgery on Create**: Creating `/users/u1/workspace/state` with client-supplied `createdAt` != `request.time`.
9. **Immutable Owner Tampering on Update**: Updating `/users/u1/workspace/state` changing `userId` or `createdAt`.
10. **Unbounded Array Exhaustion**: Creating `/users/u1/workspace/state` with 16+ tabs (`tabs.size() > 15`) or `plugins/pro` with 41+ `siteRules` or 26+ `shortcuts`.
11. **Oversized String Exhaustion**: Creating `/users/u1/messages/m1` with `content.size() > 32000`, `/users/u1/memoryNotes/n1` with `content.size() > 8000`, or `/users/u1/bookmarks/b1` with `url.size() > 2048`.
12. **Cross-User Query Scraping (`list`)**: User `u2` querying `/users/u1/messages`, `/users/u1/bookmarks`, `/users/u1/browsingHistory`, or `/users/u1/browserPrefs`.
