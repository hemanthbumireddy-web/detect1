# TRACE Security Specification & Dirty Dozen Threat Model

## 1. Data Invariants
1. **Identity Integrity**: Every user-owned document (`users`, `reports`, `report_secrets`, `notifications`) must bind its owner field (`uid`, `userId`, `actorId`) strictly to `request.auth.uid`.
2. **Private Clue Isolation**: `report_secrets/{reportId}` is readable, creatable, and updatable ONLY by the creator of that report (`existing().userId == request.auth.uid`). Public `list` on `report_secrets` is strictly forbidden.
3. **Bilateral Party Access**: `matches`, `verifications`, `recoveries`, and `recoveries/{id}/events` are accessible ONLY to the two matched parties (`lostUserId`/`claimantId` and `foundUserId`/`finderId`).
4. **No Self-Declared Verification**: A claimant cannot update `reviewStatus` to `'verified'`; only `finderId` may transition a verification to `'verified'` or `'rejected'`, and terminal states (`verified`, `rejected`) cannot be mutated afterward.
5. **No Orphaned Workflows**: Every `match` must reference existing `lostReportId` and `foundReportId`; every `verification` and `recovery` must reference an existing `matchId`; every `recovery/events` entry must verify membership via `get()` on its parent `recovery`.
6. **Temporal Integrity & Strict Keys**: `createdAt` and `updatedAt` must equal `request.time`; `createdAt` and owner IDs are immutable after creation; every write uses `hasAll`/`hasOnly` or `affectedKeys().hasOnly()`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Shadow Field Injection on Report**: Creating `/reports/r1` with an extra `isVerifiedByAdmin: true` field -> **Rejected** (`keys().hasOnly(...)`).
2. **Identity Spoofing on Report**: Creating `/reports/r2` with `userId: "victim_uid"` while authenticated as `"attacker_uid"` -> **Rejected** (`incoming().userId == request.auth.uid`).
3. **ID Poisoning**: Creating `/reports/invalid$id..with_spaces_or_1kb` -> **Rejected** (`isValidId()` regex + size check).
4. **PII Scraping on Users**: Calling `list` or `get` on `/users/other_uid` -> **Rejected** (`isOwner(userId)` only, `list: if false`).
5. **Private Clue Exfiltration**: Reading `/report_secrets/r1` as a non-owner authenticated user -> **Rejected** (`existing().userId == request.auth.uid`).
6. **Self-Verification Bypass**: Claimant updating `/verifications/v1` with `{ reviewStatus: "verified" }` -> **Rejected** (only `finderId` can set `verified`/`rejected`).
7. **Terminal State Reversal**: Finder updating `/verifications/v1` from `verified` back to `rejected` -> **Rejected** (terminal lock).
8. **Orphaned Match Creation**: Creating `/matches/m1` pointing to a nonexistent `foundReportId` -> **Rejected** (`exists(...)` parent check).
9. **Unauthorized Match Read**: Third-party user calling `get` or `list` on `/matches/m1` -> **Rejected** (`lostUserId == uid || foundUserId == uid`).
10. **Recovery Event Injection**: Non-party user writing to `/recoveries/rec1/events/e1` -> **Rejected** (Master Gate `get()` on parent recovery).
11. **Timestamp Forgery**: Creating a report with backdated `createdAt` instead of `request.time` -> **Rejected** (`incoming().createdAt == request.time`).
12. **Unbounded Array / Payload Exhaustion**: Submitting 100 strings in `aiTags` or a 50KB description -> **Rejected** (`size()` guards on all strings and lists).
