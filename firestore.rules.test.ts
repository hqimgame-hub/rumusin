/**
 * Security Rule Verification Suite — Adversarial Payloads
 * Mirrors the invariants enforced in firestore.rules and firebase-blueprint.json.
 */

export interface DirtyDozenTestCase {
  id: number;
  name: string;
  targetPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email?: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
  enforcedBy: string;
}

export const DIRTY_DOZEN_CASES: DirtyDozenTestCase[] = [
  {
    id: 1,
    name: 'Cross-user profile read by non-admin',
    targetPath: '/users/userA',
    operation: 'get',
    auth: { uid: 'userB', email: 'userb@example.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isOwner(userId) || isAdmin() rejects non-owner non-admin users',
  },
  {
    id: 2,
    name: 'Unverified email bypass on profile creation',
    targetPath: '/users/userA',
    operation: 'create',
    auth: { uid: 'userA', email: 'fake@example.com', email_verified: false },
    payload: { uid: 'userA', email: 'fake@example.com' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isVerifiedUser() enforces request.auth.token.email_verified == true',
  },
  {
    id: 3,
    name: 'Admin email spoofing with unverified token',
    targetPath: '/users',
    operation: 'list',
    auth: { uid: 'attacker1', email: 'hqim.game@gmail.com', email_verified: false },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isAdmin() requires isVerifiedUser() (email_verified == true) before email check',
  },
  {
    id: 4,
    name: 'Owner UID spoofing on formula creation',
    targetPath: '/users/userB/formulas/f1',
    operation: 'create',
    auth: { uid: 'userB', email: 'userb@example.com', email_verified: true },
    payload: { ownerId: 'userA', categoryId: 'cat1', name: 'Spoof', expression: 'F = m * a' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isValidFormula() enforces data.ownerId == userId && data.ownerId == request.auth.uid',
  },
  {
    id: 5,
    name: 'Shadow ghost field injection',
    targetPath: '/users/userA/formulas/f1',
    operation: 'create',
    auth: { uid: 'userA', email: 'usera@example.com', email_verified: true },
    payload: { ownerId: 'userA', categoryId: 'cat1', name: 'Ok', expression: 'y = x + 1', isAdmin: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isValidFormula() enforces data.keys().hasOnly([...])',
  },
  {
    id: 6,
    name: 'Path variable ID poisoning',
    targetPath: '/users/userA/categories/invalid$id!space',
    operation: 'create',
    auth: { uid: 'userA', email: 'usera@example.com', email_verified: true },
    payload: { ownerId: 'userA', name: 'Bad ID' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isValidId(categoryId) rejects non-[a-zA-Z0-9_-] or >128 chars',
  },
  {
    id: 7,
    name: 'Orphaned formula referencing non-existent category',
    targetPath: '/users/userA/formulas/f_orphan',
    operation: 'create',
    auth: { uid: 'userA', email: 'usera@example.com', email_verified: true },
    payload: { ownerId: 'userA', categoryId: 'missing_cat', name: 'Orphan', expression: 'y = 2*x' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'exists(/databases/.../categories/$(incoming().categoryId)) check on create',
  },
  {
    id: 8,
    name: 'Backdated timestamp tampering on history create',
    targetPath: '/users/userA/history/h1',
    operation: 'create',
    auth: { uid: 'userA', email: 'usera@example.com', email_verified: true },
    payload: { ownerId: 'userA', createdAt: '2020-01-01T00:00:00Z' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().createdAt == request.time',
  },
  {
    id: 9,
    name: 'Immutable ownerId mutation on formula update',
    targetPath: '/users/userA/formulas/f1',
    operation: 'update',
    auth: { uid: 'userA', email: 'usera@example.com', email_verified: true },
    payload: { ownerId: 'userB' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().ownerId == existing().ownerId && affectedKeys().hasOnly([...])',
  },
  {
    id: 10,
    name: 'Value type & size poisoning on category update',
    targetPath: '/users/userA/categories/c1',
    operation: 'update',
    auth: { uid: 'userA', email: 'usera@example.com', email_verified: true },
    payload: { name: 'X'.repeat(200) },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isValidCategory() enforces data.name is string && data.name.size() <= 60',
  },
  {
    id: 11,
    name: 'Unbounded variables array exhaustion',
    targetPath: '/users/userA/formulas/f_big',
    operation: 'create',
    auth: { uid: 'userA', email: 'usera@example.com', email_verified: true },
    payload: { ownerId: 'userA', variables: new Array(25).fill({ name: 'x' }) },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'isValidFormula() enforces data.variables.size() <= 20',
  },
  {
    id: 12,
    name: 'Invalid enum value on user preferences update',
    targetPath: '/users/userA',
    operation: 'update',
    auth: { uid: 'userA', email: 'usera@example.com', email_verified: true },
    payload: { theme: 'neon-purple', angleUnit: 'grad' },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: "isValidUserProfile() enforces theme in ['light', 'dark'] and angleUnit in ['deg', 'rad']",
  },
  {
    id: 13,
    name: 'Non-admin list query on /users collection',
    targetPath: '/users',
    operation: 'list',
    auth: { uid: 'userB', email: 'userb@example.com', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
    enforcedBy: 'allow list on /users/{userId} requires isAdmin()',
  },
];
