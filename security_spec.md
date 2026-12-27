# Security Specification — Syria 3D Interactive Map

## 1. Data Invariants
1. Every `House` and `Business` document MUST belong to one of the 8 active Syrian governorates (`damascus`, `rif-dimashq`, `aleppo`, `homs`, `hama`, `idlib`, `tartus`, `latakia`).
2. `Business` creation, editing, and deletion is strictly restricted to verified Admin (`sereina1211@gmail.com`) via Firebase Google Sign-In and requires an atomic `BusinessOrder` document (`existsAfter(/databases/$(database)/documents/businessOrders/$(businessId))`).
3. `createdAt` and `updatedAt` MUST match `request.time` on creation, and `createdAt` and `ownerUid` are immutable on updates.
4. `BusinessOrder` contains contact phone info and is strictly readable only by verified Admin.
5. `SiteConfig` (`/siteConfig/main`) is publicly readable via `get` and writable only by verified Admin.
6. `AdStat` (`/adStats/{businessId}`):
   - Has strict schema (`businessId`, `viewsCount`, `entriesCount`, `whatsappClicks`, `instagramClicks`, `updatedAt`).
   - `get` is permitted for a valid `businessId` matching `existing().businessId` (or Admin); `list` is Admin-only.
   - Public `create` may only initialize counters at `0` or a single counter at `1` (sum `<= 1`).
   - Public `update` may only modify counter fields + `updatedAt == request.time`, keeping `businessId` immutable and incrementing strictly by `+1` across a single counter per write (`sum diff == 1`).
   - Verified Admin may reset or delete `AdStat` records.
7. Document IDs MUST satisfy `^[a-zA-Z0-9_\-]+$` and length `<= 128`.

## 2. Dirty Dozen+ Attack Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated create or update on `/businesses/b1`
2. Ghost field injection: extra `isVerified: true` field on `/houses/h1` or `/adStats/b1`
3. Invalid governorateId (`"paris"`) on `/houses/h1`
4. Client-forged `createdAt` / `updatedAt` timestamp != `request.time`
5. Oversized `instagramHandle` (> 60 chars) on `/houses/h1`
6. Oversized `photoDataUrl` (> 280,000 chars) on `/businesses/b1`
7. Fake $0 commercial plan (`planAmountUsd: 0`) on `/businesses/b1`
8. Business create without atomic `BusinessOrder` in same batch
9. Non-admin reading `/businessOrders/o1` or listing `/adStats`
10. Non-admin decrementing `/adStats/b1` `viewsCount` or inflating `viewsCount` by `+100`
11. Non-admin creating `/adStats/b1` with mismatched `businessId` or `viewsCount: 500`
12. Mutating immutable `ownerUid` or `createdAt` on `/businesses/b1` update
