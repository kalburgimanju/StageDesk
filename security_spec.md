# StageDesk Security Specification

## 1. Data Invariants
1. User profiles (`/users/{userId}`) contain PII (`email`) and may only be read or written by the matching authenticated, email-verified user (`request.auth.uid == userId`). No list queries are permitted on `/users`.
2. Every `/webinars/{webinarId}` document is strictly scoped to its `ownerId == request.auth.uid`. `ownerId` and `createdAt` are immutable after creation.
3. Every subcollection document (`modules`, `slides`, `recordings`) enforces the Master Gate by checking that the parent `/webinars/{webinarId}` document exists and its `ownerId == request.auth.uid`.
4. All document IDs (`userId`, `webinarId`, `moduleId`, `slideId`, `recordingId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
5. Every string field enforces explicit `.size()` boundaries matching `firebase-blueprint.json`. Every array enforces strict `.size()` limits and first-element type validation when non-empty.
6. All timestamps (`createdAt`, `updatedAt`) are verified against `request.time`.
7. No shadow/unknown fields are accepted on `create` (`hasAll` + `hasOnly`) or `update` (`affectedKeys().hasOnly(...)`).
8. List queries on `/webinars` enforce `resource.data.ownerId == request.auth.uid` on the server side.

## 2. The Dirty Dozen Adversarial Payloads
1. **Unauthenticated Webinar Read**: `GET /webinars/w1` with `auth == null` -> `PERMISSION_DENIED`.
2. **Cross-Tenant PII Read**: `GET /users/victimUid` with `auth.uid == attackerUid` -> `PERMISSION_DENIED`.
3. **Unverified Email Write**: `CREATE /webinars/w1` with `email_verified == false` -> `PERMISSION_DENIED`.
4. **Owner Spoofing**: `CREATE /webinars/w1` with `ownerId: "victimUid"` while `auth.uid == "attackerUid"` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection**: `CREATE /webinars/w1` containing extra field `isAdmin: true` -> `PERMISSION_DENIED`.
6. **Immutable Owner Swap**: `UPDATE /webinars/w1` attempting to modify `ownerId` -> `PERMISSION_DENIED`.
7. **Timestamp Forgery**: `CREATE /webinars/w1` with client-provided `createdAt` not equal to `request.time` -> `PERMISSION_DENIED`.
8. **ID Poisoning**: `CREATE /webinars/bad$id%20with%20spaces` -> `PERMISSION_DENIED`.
9. **Resource Exhaustion String**: `CREATE /webinars/w1` with 20,000-char `title` -> `PERMISSION_DENIED`.
10. **Unbounded Pillars Array**: `CREATE /webinars/w1` with 50 items in `pillars` -> `PERMISSION_DENIED`.
11. **Orphan Subcollection Write**: `CREATE /webinars/nonexistent/slides/s1` -> `PERMISSION_DENIED`.
12. **Blanket List Scrape**: `LIST /webinars` without `ownerId == auth.uid` filter -> `PERMISSION_DENIED`.
