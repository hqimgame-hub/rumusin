# Security Specification — Rumusin Firestore Rules

## 1. Data Invariants
1. **Strict Ownership & PII Isolation**: Every document under `/users/{userId}` and its subcollections (`categories`, `formulas`, `history`) belongs strictly to `userId == request.auth.uid` with `request.auth.token.email_verified == true`. No cross-user read, list, create, update, or delete is allowed for standard users.
2. **Exclusive Verified Admin Access**: Only the designated administrator account (`request.auth.token.email.lower() == 'hqim.game@gmail.com'` with `request.auth.token.email_verified == true`) may list or inspect `/users` and user subcollections for administrative monitoring. Unverified tokens matching the email string are strictly rejected.
3. **Parent Existence (Master Gate)**: Subcollection writes under `/users/{userId}/categories`, `/users/{userId}/formulas`, and `/users/{userId}/history` require that `/users/{userId}` exists (`exists(...)`) and `ownerId == request.auth.uid == userId`.
4. **Referential Integrity**: Creating or updating a `CustomFormula` requires `categoryId` to reference an existing category document under `/users/{userId}/categories/{categoryId}` owned by `userId`.
5. **Immortal & Server-Verified Timestamps**: `uid`, `ownerId`, and `createdAt` are immutable once created. All `createdAt` (on create) and `updatedAt` (on create/update) fields must equal `request.time`.
6. **Bounded Payloads & Strict Schemas**: Every string has explicit `.size()` bounds; every array (`variables`, `inputs`) has `.size() <= 20` and element type checks; every document write enforces `keys().hasAll(...) && keys().hasOnly(...)` on create and `affectedKeys().hasOnly(...)` on update.

## 2. The "Dirty Dozen" + Admin Adversarial Payloads
1. **Cross-User Profile Read/Write**: Non-admin User B attempts `get`/`list`/`update` on `/users/userA`. Expected: `PERMISSION_DENIED`.
2. **Unverified Email Bypass**: User A with `email_verified: false` attempts to create `/users/userA`. Expected: `PERMISSION_DENIED`.
3. **Admin Email Spoofing (Unverified)**: Attacker with `email: "hqim.game@gmail.com"` and `email_verified: false` attempts `list` on `/users`. Expected: `PERMISSION_DENIED`.
4. **UID Spoofing on Create**: User B creates `/users/userB/formulas/f1` with `ownerId: "userA"`. Expected: `PERMISSION_DENIED`.
5. **Shadow Ghost Field Injection**: User A creates a formula including extra field `isAdmin: true`. Expected: `PERMISSION_DENIED`.
6. **Path Variable ID Poisoning**: User A writes `/users/userA/categories/!invalid$id...` (or 1.5KB ID). Expected: `PERMISSION_DENIED`.
7. **Orphaned Formula (Non-Existent Category)**: User A creates a formula with `categoryId: "non_existent_cat"`. Expected: `PERMISSION_DENIED`.
8. **Timestamp Tampering on Create**: User A creates a history record with backdated `createdAt` instead of `request.time`. Expected: `PERMISSION_DENIED`.
9. **Immutable Field Mutation on Update**: User A updates a formula trying to change `ownerId` or `createdAt`. Expected: `PERMISSION_DENIED`.
10. **Value Type Poisoning on Update**: User A updates formula `name` with boolean `true` or a 500-char string (`maxLength: 100`). Expected: `PERMISSION_DENIED`.
11. **Unbounded Array Exhaustion**: User A creates a formula with 25 items in `variables` (`max 20`). Expected: `PERMISSION_DENIED`.
12. **Invalid Enum Value**: User A updates `/users/userA` with `theme: "neon-purple"` or `angleUnit: "grad"`. Expected: `PERMISSION_DENIED`.
13. **Blanket List Query Scraping**: Non-admin User B queries `/users` or `/users/userA/history` via `list`. Expected: `PERMISSION_DENIED`.
