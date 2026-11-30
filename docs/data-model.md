# Data Model: IndexedDB Schema

**Database name:** `CoAuthor`
**Access layer:** `src/core/ProgressStore.js` (wraps vendored `idb`)
**Schema owner:** any change here requires a matching file in `src/core/migrations/` — see §12.

This document is the source of truth for object stores, keys, indexes, and record shapes.
`ProgressStore.js` and `AnalyticsStore.js` must not diverge from this file; if they do, this file
is out of date and should be corrected first.

> **Rewritten 2026-09-23** (cross-device-sync sprint, Stage 1) against the actual migration files
> and `ProgressStore.js`/`AuthService.js`/`LessonEngine.js`/`TestEngine.js` source, not the prior
> version of this doc — which had drifted to the point of describing an `enrollments` store shape
> that didn't match what later shipped, a `profiles` shape (`displayName`/`avatarId`/`board`/
> `language`/`pinRequired`) nothing has ever written, and a `testAttempts` shape (`courseId`/
> `startedAt`/`submittedAt`/`durationMs`/`score`/`flaggedForReview`/`diagnosticFor`) that also
> doesn't exist in code. Every store below was checked against its migration file and at least one
> real reader/writer.

---

## 1. Versioning

IndexedDB databases have a single integer `version`. Every schema change (new store, new index, a
keyPath change) bumps this version and adds one numbered file to `src/core/migrations/`, wired
into `migrationRunner.js`'s `MIGRATIONS` array. A plain field added to an existing record needs no
migration (invariant 5 only covers stores/indexes/keyPaths).

```js
// src/core/ProgressStore.js
import { openDB } from 'idb';
import { runMigrations } from './migrations/migrationRunner.js';

const DB_VERSION = 15; // bump on every schema change

async getDB() {
  if (!dbPromise) {
    dbPromise = openDB('CoAuthor', DB_VERSION, {
      async upgrade(db, oldVersion, newVersion, tx) {
        await runMigrations(db, tx, oldVersion, newVersion);
      },
    });
  }
  return dbPromise;
}
```

Current version: **15**. Migration files, in order: `001-initial.js` (`profiles`,
`lessonProgress`, `testAttempts`, `sessionSnapshots`, `analyticsEvents`, `pinCredentials`, `meta`),
`002-gamification.js` (`xpEvents`), `003-semantic-attempts.js` (`semanticAttempts`),
`004-course-sources.js` (`courseSources`), `005-course-source-aggregators.js`
(`courseSourceAggregators`), `006-default-course-source-state.js`
(`courseSourceRemovedDefaults`), `007-xp-source-key.js` (`xpEvents.by_source` index),
`008-practice-tests.js` (`practiceTests`), `009-dedup-practice-test-questions.js` (data cleanup,
no schema change), `010-course-notes.js` (`courseNotes`), `011-enrollments.js` (`enrollments`), `012-question-attempts.js` (`questionAttempts`), `013-feedback.js` (`feedback`), `014-calibration-events.js` (`calibrationEvents`), `015-teacher-assignments.js` (`teacherAssignments`, `classSlips`).

---

## 2. Store: `profiles`

One record per child profile on this device. `OnboardingFlow.js`'s `_finalize()` and
`AuthService.js`'s auto-create path (see its own comment on the "default_student first-run trap"
this replaces) are the only writers.

| Property | Type | Notes |
|---|---|---|
| `profileId` | `string` (**keyPath**) | `'p_' + Date.now().toString(36) + Math.random()...` — not a UUID. `crypto.randomUUID` is undefined on this app's plain-HTTP origin |
| `personId` | `string` | Stable, name-free identity separate from `profileId` (a device-local surrogate key) — for a future cross-device merge to key on. Backfilled lazily via `AuthService._ensurePersonId()` for any profile minted before this field existed |
| `name` | `string` | |
| `grade` | `number \| null` | `null` for a "College or adult" profile (no class) |
| `learner` | `'school' \| 'adult'` (optional) | Set at onboarding. `'adult'` ("College or adult") skips the parental hold gate and labels the parent area "Progress and settings" (`AuthService.isAdult`). Never inferred from a missing grade: auto-created profiles have none either. Absent = school behaviour |
| `look` | `string` (optional) | `quill` or `plain`; the look outside any open course (`LookManager.setProfile`). Absent on older profiles = follow `site.json` |
| `avatar` | `string` | An emoji, not an asset reference |
| `role` | `'student'` | Only set on the auto-created fallback row; onboarded profiles omit it |
| `autoCreated` | `boolean` | `true` only on a row `AuthService.getCurrentUser()` minted before onboarding ever ran (e.g. a shared lesson link opened pre-onboarding). `OnboardingFlow._finalize()` finds and upgrades this same row in place — set to `false` — rather than minting a second, disconnected profile |
| `createdAt` | `number` (epoch ms) | |

**Indexes:** none — profile count per device is small.

```js
db.createObjectStore('profiles', { keyPath: 'profileId' });
```

---

## 3. Store: `lessonProgress`

Tracks the resume position within a lesson, per child. Written by `LessonEngine._saveProgress()`
(debounced, in-progress) and `_complete()` (final).

| Property | Type | Notes |
|---|---|---|
| `profileId` | `string` | Part of compound key |
| `lessonId` | `string` | Part of compound key; the content path of the lesson JSON |
| `currentIndex` | `number` | Resume pointer, linear mode — index into `lesson.blocks[]` |
| `currentNodeId` | `string \| null` | Resume pointer, flow mode |
| `currentStep` | `number` | Resume pointer within the current block (progressive-disclosure beat) |
| `completed` | `boolean` | |
| `completedAt` | `number \| null` | |
| `lastUpdated` | `number` (epoch ms) | Set on every save, including `_complete()` — omitting it there used to erase it exactly when the record mattered (cross-device-sync sprint, Stage 1) |
| `lastAccessedAt` | `number` (epoch ms) | Same value as `lastUpdated` today; a separate field because it's what HomeDashboard's Continue Learning rail sorts by (bookshelf sprint) — kept distinct in case the two meanings ever diverge (e.g. a future read-only "view" that shouldn't count as an edit) |
| `timeSpentMs` | `number` | Wall-clock time in this session, not cumulative across sessions |
| `bundleId` | `string \| null` | Derived from the lessonId path `courses/<bundleId>/...`; null if not derivable |
| `moduleId` | `string \| null` | Module the lesson was opened from, if known; previous value kept otherwise |
| `chapterId` | `string \| null` | From the lesson JSON |
| `topicIds` | `string[]` | From the lesson JSON (legacy singular `topicId` becomes `[topicId]`); `[]` if absent |
| `currentBlockId` | `string \| null` | `id` (or `blockRef`) of `lesson.blocks[currentIndex]`; resume prefers it over `currentIndex` when still present, so inserting a slide earlier does not shift the resume point |
| `spineIndex` | `number` | Spine + detours (Q-135a S2): same as `currentIndex`, the fork slide while in a detour |
| `detour` | `{ref, index} \| null` | The open detour (ref as authored in the fork `paths`); resume lands at its first block |
| `backStack` | `number[]` | Spine indexes to pop back to (one deep today) |
| `seenDetours` | `string[]` | Detour refs entered; practice adds their questions once seen |
| `compressed` / `expanded` | `string[]` | Block ids a passed module check compressed / whose challenge was failed (slide back); a compressed id also puts its challenge in practice at high priority |
| `forksTaken` | `string[]` | Fork keys (spine entry ids) already fired; a fork fires once per lesson |

All additive, no migration. Fork outcomes are `calibrationEvents` rows (`kind: fork`).

Writers merge over the previously stored record, so unknown fields survive.

`ProgressStore.put()` is a whole-record `db.put`, so every field must be written on every save —
anything omitted is deleted.

**Keying:** compound key `[profileId, lessonId]`.

```js
const store = db.createObjectStore('lessonProgress', { keyPath: ['profileId', 'lessonId'] });
store.createIndex('by_profile', 'profileId');
```

**Query patterns:**
- Resume a specific lesson: `store.get([profileId, lessonId])`
- All lessons a child has touched (HomeDashboard's progress rings + Continue rail):
  `store.index('by_profile').getAll(profileId)`

---

## 4. Store: `testAttempts`

One record per completed or in-progress test attempt, including practice tests (`testId` prefixed
`practice:`). Written by `TestEngine.saveProgress()` (debounced, in-progress) and `submit()`
(final).

| Property | Type | Notes |
|---|---|---|
| `profileId` | `string` | Part of compound key |
| `attemptId` | `string` | `` `attempt-${Date.now()}-${random}` `` |
| `testId` | `string` | Matches a content test's id, or `` practice:<practiceTestId> `` |
| `seed` | `number` | PRNG seed used for question sampling/shuffling |
| `currentIndex` | `number` | Resume pointer. After a sync merge of one attempt answered on two devices it is the first unanswered position (Q-104 D55) |
| `answers` | `Record<position, unknown>` | Keyed by the question's *position* in the test (`this.currentIndex` as a string), not its content id — a bank-pooled practice test can draw the same question id twice from different bundles, and keying by id would let one answer overwrite the other's |
| `answeredAt` | `Record<position, number> \| undefined` | Epoch ms each answer was last changed (same keys as `answers`). Added Q-104 D55, no migration (additive): a sync merge of one open attempt keeps, per position, the later answer. Absent on older rows |
| `items` | `object[] \| undefined` | Practice-walk rows only (`run-<runId>`, testId `practice-run:<planId>`), while unfinished: the walk's frozen question list (questionKey, bundleId, ref, id, chapterId, topicId, tier, ...), so the walk resumes with the same questions here or on another device (Q-104 D55). Rows from before D55 have none and are never resumed |
| `results` | `object \| undefined` | Set on `submit()` only — per-question scoring output |
| `totalScore` / `maxScore` | `number \| undefined` | Set on `submit()` only |
| `completedAt` | `number \| null` | `null`/absent while in progress |
| `lastUpdated` | `number` (epoch ms) | Set on every save, including the final `submit()` write — omitting it there used to erase it exactly when the record mattered (cross-device-sync sprint, Stage 1) |
| `lastAccessedAt` | `number` (epoch ms) | Same reasoning as `lessonProgress`'s own field — feeds the Continue Learning rail's "paused test" entries |

**Keying:** compound key `[profileId, attemptId]`, since a child can retake the same test (a
retake deletes the prior *completed* attempt — see `TestEngine.js`).

**Sync (Q-104 D55):** in-progress rows travel too. Join rules (`mergeRules.js`): a completed row
always beats an open one (finished on one device = finished everywhere); two open copies of one
attempt union `answers` per position by (`answeredAt`, canonical value), `currentIndex` = first
unanswered, `lastUpdated`/`lastAccessedAt` max. An attempt with a retake tombstone is removed (§11). `TestEngine` never reopens a pointed-to attempt that
has `completedAt`. Merges are only applied on a menu/dashboard route, never under an open test or walk.

```js
const store = db.createObjectStore('testAttempts', { keyPath: ['profileId', 'attemptId'] });
store.createIndex('by_profile', 'profileId');
store.createIndex('by_profile_test', ['profileId', 'testId']);
```

**Query patterns:**
- Resume in-progress attempt: `store.get([profileId, attemptId])`
- All attempts at a given test: `store.index('by_profile_test').getAll([profileId, testId])`
- All attempts for ParentDashboard rollups / HomeDashboard's completed/paused lookups:
  `store.index('by_profile').getAll(profileId)`

**Known defect (not yet fixed):** descriptive question plugins (`fuzzy-descriptive@1`,
`semantic-descriptive@1/2`, `structured-descriptive@1`) emit `question:interaction`;
`TestEngine.js` was still listening for `interaction:question` until the cross-device-sync sprint
fixed the emit side — verify this hasn't regressed before trusting `answers` completeness for
those question types.

---

## 5. Store: `enrollments`

Per-profile scoping for which registered course bundles a student sees on their bookshelf —
replaces the old device-global "every registered source visible to every profile" behavior.
Added by the bookshelf/discover/identity-groundwork sprint (migration 011). Written by
`ProgressStore.enroll()`/`unenroll()`/`touchLastAccessed()`/`enrollAllProfiles()`.

| Property | Type | Notes |
|---|---|---|
| `profileId` | `string` | Part of compound key |
| `courseId` | `string` | Part of compound key — a bundleId |
| `status` | `'active' \| 'archived'` | `unenroll()` soft-deletes (archives) rather than hard-deleting — a hard delete would let a future sync import silently resurrect the row from another device's copy |
| `enrolledAt` | `number` (epoch ms) | Preserved across re-enrolls |
| `lastAccessedAt` | `number \| null` (epoch ms) | |
| `rev` | `number` | Incremented on every write — sync-forward-compat, not consumed by anything yet |
| `updatedAt` | `number` (epoch ms) | Sync-forward-compat |
| `deviceId` | `string \| null` | This install's id (`DeviceIdentity.js`) — sync-forward-compat |
| `source` | `string` | Optional — e.g. `'discover'`, `'course-sources-panel'`, `'backfill'`, `'sync'` (Q-104 D55: added when a course from another device was added here by sync (D61: automatically); only for children that already had enrollment rows; also when a merge brings rows to a child who had none here, that child gets an active row for every course registered here, so the shelf never narrows: `keepShelf()` in `mergeRules.js`) |

A profile with **zero** enrollment rows at all is treated as enrolled in everything (never
filtered) — this covers every profile that existed before this store shipped, and any brand-new
one before it's touched Discover. `HomeDashboard.js` backfills real rows for such a profile once,
gated by a `meta` flag `enrollments_backfilled_<profileId>`.

**Keying:** compound key `[profileId, courseId]`.

```js
const store = db.createObjectStore('enrollments', { keyPath: ['profileId', 'courseId'] });
store.createIndex('by_profile', 'profileId');
```

**Note:** this is the only store carrying `rev`/`updatedAt`/`deviceId` — the seven pre-existing
stores are deliberately *not* retrofitted with them; that belongs to the (separate, not yet built)
cross-device-sync merge engine's own future work.

---

## 5b. Store: `questionAttempts`

Append-only history, one row per graded answer. Added in migration 012. Written by
`LessonEngine._recordAttempt()` (on each Check, via `question:graded`) and `TestEngine._computeResults({record:true})`
(on submit; `practice:<id>` tests get `source: 'practice'`). Failures are reported through ErrorReporter and never
break the session. Included in data export/import (the panel exports every store).

| Property | Type | Notes |
|---|---|---|
| `profileId` | `string` | Part of key |
| `attemptKey` | `string` | Part of key; `${Date.now()}-${Math.random()...}` (no crypto: plain http) |
| `questionKey` | `string` | `${bundleId}::${questionRef or id}` |
| `bundleId`, `questionRef`, `questionId`, `chapterId`, `topicId` | `string \| null` | bundleId null for bundle-less content |
| `source` | `'lesson' \| 'test' \| 'practice'` | |
| `sourceId` | `string` | lessonId or testId |
| `correct` | `boolean` | |
| `score`, `maxScore` | `number` | |
| `firstTry` | `boolean` | Lessons: first verdict for that question this session; tests: true |
| `at` | `string` (ISO) | |

Key `[profileId, attemptKey]`; indexes `by_profile`, `by_profile_question` (`[profileId, questionKey]`),
`by_profile_chapter` (`[profileId, chapterId]`). API: `ProgressStore.recordQuestionAttempt(row)`,
`listQuestionAttempts(profileId, {questionKey?, chapterId?, since?, limit?})`.

---

## 5c. Store: `feedback`

Learner "Tell us" flags on a lesson slide, kept locally until a parent sends them. Added in migration 013.
Written via `FeedbackService.submit()`; read by the parent outbox. No learner name is stored or ever put in
output. `text` is plain text: every renderer must escape it (invariant 6). Included in data export/import
(the panel exports every store), **without `shots`**: Blobs do not survive JSON, so backups keep the text
only, and readers drop any non-Blob shot (`FeedbackService.cleanShots`).

Q-131 (feedback pack) added the optional `context` and `shots` fields and the `'general'` kind and
`'file'` via. They are additive fields on the same rows, with no new store or index, so there is no
migration. Rows saved before Q-131 simply lack them.

| Property | Type | Notes |
|---|---|---|
| `profileId` | `string` | Part of key; never included in sent output |
| `feedbackId` | `string` | Part of key; `${Date.now()}-${Math.random()...}` |
| `bundleId`, `lessonId`, `blockId`, `blockRef` | `string \| null` | |
| `beatIndex` | `number \| null` | |
| `beatExcerpt` | `string` | First 160 chars of the beat's plain text |
| `kind` | `'typo' \| 'confusing' \| 'wrong' \| 'broken' \| 'idea' \| 'general'` | `general` = a comment on the whole lesson (`lessonId` set) or the whole course (`lessonId` null) |
| `text` | `string` | At most 1000 chars, control characters stripped |
| `context` | `object \| null` | Optional. The view at flag time: `{mode: 'text'\|'narrated'\|'focus'\|null, lessonMode, look, theme: 'light'\|'dark'\|null, viewport: 'WxH', browser}` (browser family only, no version) |
| `shots` | `{type: 'image/jpeg', w, h, blob: Blob}[]` | Optional, at most 3. Re-encoded through a canvas at pick time (max 1280 px, JPEG 0.8, no EXIF). Dismissing a row clears it; `setFeedbackShots` replaces it |
| `contentVersion` | `string \| null` | Manifest version |
| `engineVersion` | `string` | From `engineVersion.js` |
| `createdAt` | `string` (ISO) | |
| `status` | `'draft' \| 'sent' \| 'dismissed'` | |
| `sentAt` | `string \| null` (ISO) | |
| `sentVia` | `'github' \| 'email' \| 'copy' \| 'file' \| null` | `file` = sent as a feedback pack (shared or saved) |

Key `[profileId, feedbackId]`; indexes `by_profile`, `by_profile_bundle` (`[profileId, bundleId]`). API:
`ProgressStore.addFeedback(row)`, `listFeedback(profileId, {status?, bundleId?})`,
`updateFeedbackStatus(profileId, feedbackId, status, via)`, `setFeedbackShots(profileId, feedbackId, shots)`,
`deleteFeedback(profileId, feedbackId)`; higher level in `src/core/FeedbackService.js`. The outbox's
"Send as a file" builds a feedback pack (`src/core/feedbackPack.js`): one self-contained .html with an
inert `application/json` block (`format: 'coauthor-feedback-pack'`, `version: 1`), never `profileId` or a
learner name. Authors unpack it with the kit's `tools/feedback-inbox.mjs`.

---

## 5d. Store: `calibrationEvents`

One append-only row per metacognitive act (Q-135a, migration 014): a POE guess, a stake on an answer, an `ask`
beat tap, a fork taken, a self-mark, a plan, a module check. Written ONLY through `src/core/metacog/calibration.js`
(`Calibration.record`, `Calibration.list`); plugins emit, core writes. Never edited or deleted. Never feeds XP.
Syncs like `questionAttempts`: union by `[profileId, eventKey]`, same-key rows join by canonical order.

| Property | Type | Notes |
|---|---|---|
| `profileId` | `string` | Part of key |
| `eventKey` | `string` | Part of key; `${Date.now()}-${Math.random()...}` (no crypto: plain-http runtime) |
| `kind` | `string` | Open list: `poe`, `mcq`, `ask`, `fork`, `confidence`, `self-mark`, `chain`, `plan`, `check`. A new kind needs no migration |
| `at` | `string` (ISO) | |
| `bundleId`, `lessonId`, `subject`, `chapterId`, `ref` | `string` (each optional) | `ref` = the block/question the act was on |
| `data` | `object` | Free JSON of plain values, per kind (see the header of `calibration.js`) |

Key `[profileId, eventKey]`; indexes `by_profile`, `by_profile_kind` (`[profileId, kind]`).

Shapes written by Q-135a S3 (all in `data`):
- `fork`, `phase: 'enter'` (detour arm) or `'skip'` (control arm): `{ forkId, signal, path, arm: 'detour'|'control', rejoin, phase, questionKey }`. `questionKey` is the `questionAttempts` key of the graded spine question, so a later practice re-ask can be matched to the arm (`core/metacog/measure.js`). The arm is `assignArm(profileId, bundle|lesson|forkKey)` (`core/metacog/arms.js`): seeded, about half each, never for a learner-chosen chip.
- `check`: `{ moduleId, phase: 'entry'|'end', score, total, goal?, guess?, compress? }`. `compress` (entry only) is the map `{ lessonRef: [spine ids] }` a pass unlocked; `LessonSession` reads the newest entry event for the module and hands the lesson's ids to `LessonEngine.init({ compress })`.
- Q-135c (P-045) kinds, shapes in `calibration.js`'s header: `reason`, `recall`, `rate`, `probe` (incl. `kind: 'pivot'` from evidence-board), `examiner`, `world`, `break-it`, `grid`, `evidence`, `vote` (never scored), `theory`. `theory` `{ phase: 'held'|'retired', misconception, questionKey, questionId?, via }` feeds the Museum of retired theories (`core/metacog/museum.js`): held on a tagged wrong first pick, retired only by a right practice re-ask of the same questionKey 2+ days later. Card text comes from the bundle's optional `misconceptions.json`, never from this store.

---

## 5e. Stores: `answerSummaries` and `answerDays`

Added in migration 016 (P-143, `docs/practice-record-cleanup.md` steps 2-3). Compaction folds
`questionAttempts` rows older than the watermark into these, then deletes the raw rows
(`src/core/practice/compact.js`). Field lists are `SUMMARY_FIELDS` and `DAY_FIELDS` in
`src/core/practice/history.js`. Both are per profile, indexed `by_profile`, and synced.

`answerSummaries`, key `[profileId, questionKey]`, one row per question:

| Property | Type | Notes |
|---|---|---|
| `profileId`, `questionKey` | `string` | Key |
| `before` | `string` (YYYY-MM-DD) | Rows of this question before this day are folded in |
| `n` | `number` | Rows folded |
| `bundleId`, `chapterId` | `string \| null` | |
| `box`, `seen`, `lastCorrect`, `lastTryAt`, `lastAt` | | Spaced-repetition state at the fold |
| `missDay`, `learnedDay` | `string` | Day of the last miss / of first learned |
| `practiceRight`, `tailPlans`, `pft`, `pch` | | Counters used by the planner and badges |

`answerDays`, key `[profileId, day]`, one row per folded local day:

| Property | Type | Notes |
|---|---|---|
| `profileId`, `day` | `string` | Key |
| `n`, `right`, `firstTries`, `firstTryRight` | `number` | Counts for the day |
| `runs` | `Record<runId, facts>` | Run facts (Lamp Trail) |
| `sources` | `object` | Counts per `source` |

Watermark: meta `answers_before_<profileId>` (see §9), the first day of the month of today - 90,
raised only by a valid synced value and never later than today - 60.

---

## 6. Store: `sessionSnapshots`

Declared in migration 001. **Unused** — confirmed zero reads/writes anywhere in `src/` (verified
during the cross-device-sync sprint's codebase audit). Kept in the schema only because removing an
object store needs its own migration for no functional benefit; do not build against this without
first confirming it's still genuinely dead.

```js
db.createObjectStore('sessionSnapshots', { keyPath: ['profileId', 'sessionId'] });
```

---

## 7. Store: `analyticsEvents`

Append-only raw event log. Written by `AnalyticsStore.logEvent(profileId, eventName, payload)`.

| Property | Type | Notes |
|---|---|---|
| `id` | `number` (autoincrement, **keyPath**) | Not stable across devices — a future sync import must re-key this per-device (`deviceId`, `localId`), never copy it verbatim |
| `profileId` | `string` | |
| `eventName` | `string` | Not `type` — matches `AnalyticsStore.logEvent()`'s actual parameter name |
| `payload` | `Record<string, unknown>` | Event-specific fields, kept small — never free text/PII |
| `timestamp` | `number` (epoch ms) | |

```js
const store = db.createObjectStore('analyticsEvents', { keyPath: 'id', autoIncrement: true });
store.createIndex('by_profile_time', ['profileId', 'timestamp']);
```

**Privacy constraint:** `payload` must never contain free-text answers or PII.

---

## 8. Store: `pinCredentials`

Declared in migration 001. **Unused** — `Hasher.js` (the only code that would read/write this) is
imported nowhere in `src/`, and the parental gate is `<parental-gate-hold>` (press-and-hold), not a
PIN. Kept in the schema for the same reason as `sessionSnapshots` above. Do not build a PIN-based
identity scheme against this without first re-confirming it's still dead — see the bookshelf
sprint's own note declining to build "the dormant PIN infra" for exactly this reason.

```js
db.createObjectStore('pinCredentials', { keyPath: 'owner' });
```

---

## 9. Store: `meta`

Small key-value store for schema/app bookkeeping — not domain data.

| Property | Type | Notes |
|---|---|---|
| `key` | `string` (**keyPath**) | |
| `value` | `unknown` | |

```js
db.createObjectStore('meta', { keyPath: 'key' });
```

Known keys:
- `schemaVersion` — mirrors `DB_VERSION`, written by the migration runner after a successful upgrade
- `active_profile` — the currently-selected `profileId`
- `deviceId` — this install's id (`DeviceIdentity.js`). **Must not travel** during any future
  cross-device import
- `onboarding_complete` — boolean. **Must not travel** during any future import
- `answers_before_<profileId>` — practice-history watermark W (YYYY-MM-DD, §5e). Synced by max; a value later than today - 60 is ignored. Written by `compact.js`
- `streak_<profileId>` — `{ streak, lastActive }`, written by `ProgressStore.touchStreak()`. **Must
  travel** (rewritten by profileId) during any future import, or a streak can't resume on another
  device
- `active_<profileId>_<testId>` — pointer to an in-progress test attempt, written by
  `TestEngine.js`. Does not travel as such: since Q-104 D55 the receiving device recomputes it inside
  the merge transaction (`activePointers()` in `mergeRules.js`: the open attempt with most answers,
  then latest `lastUpdated`, then attemptId; dropped when it points at a completed attempt).
  A practice test gets one like any other (P-055: its definition travels, so it resumes on the other
  device); `practice:auto-*` (old plan tests) and `practice-run:` get none
- `enrollments_backfilled_<profileId>` — one-time backfill gate, see §5
- `parent_settings_<profileId>` — what the parent set for this child (`src/core/parentSettings.js`):
  `{ goalMins, eyeRest, practice, updatedAt?: { <field>: epoch ms } }`. `updatedAt` (P-056, additive)
  holds when each field was last changed; save through `editSettings()` so only changed fields get a
  time. **Travels** (P-056, §11): per field the newest wins, remapped by profileId
- `deleted_attempt:<profileId>:<attemptId>` — tombstone of a finished attempt that a retake deleted
  (P-056, `src/core/sync/metaRows.js`): `{ profileId, attemptId, testId, completedAt?, deletedAt }`.
  Written in the same transaction as the delete, kept. **Travels** (§11)
- `sync_links` — `{ remotePersonId: localProfileId }`: which child on another device is which child
  here, chosen once by a parent on the first merge (Q-104, `src/core/sync/SyncFileService.js`).
  Device-local; its content travels only as the `personIds` list of an exported profile
- `sync_merged_once` — ISO time of this device's first merge (a safety backup downloads before it)
- `sync_pairing` — the "Sync with another device" group this device belongs to (Q-104 step 3,
  `src/core/sync/pairingState.js`): `{ v, groupId, secret (32-byte hex), epoch, members: { deviceId:
  { name, since, lastSeen } }, sticky: { tier, relay } | null, decisions, autoStart, createdAt }`. The room
  name and the connection-note password are derived from `secret`; forgetting a device rotates it and bumps
  `epoch`. Key/value row, so no migration. Device-local: **must not travel** in a sync file or backup
  import (a restored backup must not join another household's room)
- `sync_courses` — courses that came from a paired device or a merged sync file (Q-104 D61,
  `src/core/sync/courseAutoAdd.js`): `{ added: [{ bundleId, title, from, at }] (newest first, at most 30),
  pending: { bundleId: { bundleId, title, sourceUrl, via?, from, fromDevice, reason: 'local' | 'unreachable'
  | 'different' | 'newer', firstAt, lastTryAt, tries } } }`. `added` feeds the home note and limits sync
  enrolment to courses this device added by sync; `pending` is retried (30 s after app open, then at most
  every 10 min). Device-local, does not travel
- `sync_courses_seen_<profileId>` — time this child closed the home note "New on your shelf" (D61)
- `device_role` — `'console'` on a parent's device (parent-device design sec 6.2,
  `src/core/deviceRole.js`); missing means a learner device. A console owns no learner: AuthService never
  makes the placeholder there, and AppShell sends lesson, test, practice and home routes to `#/parent`.
  Written by the console onboarding merge (same transaction) or the Settings switch. Key/value row, no
  migration. Device-local: never synced, never restored from a backup
- `console_keep_gate` — `true` keeps the press-and-hold gate on a console (default off). Device-local
- `sync_child_seen` — `{ personId: { deviceId, deviceName, via: 'peer' | 'file', at } }`: when rows for
  that child last came from another device, and from which one (the parent area's "Last synced with ..."
  line, sec 6.1). Written inside `SyncFileService.apply`'s merge transaction, or alone when an exchange
  brought no rows. Device-local, does not travel
- `parent_area_here` — on a child's (learner) device: missing means the hold gate (default), or
  `{ mode: 'elsewhere', consoleId, consoleName, codeHash, salt, setAt }`: the parent area is kept on that
  parent's device (parent-device design sec 6.4, `src/core/parentLock.js`). It opens with that device's live
  approval or the recovery code, whose SHA-256 (salted, pure-JS noble, so plain http works) is the only copy
  kept here. If no console of the sync group was seen for 30 days, or sync was left, the gate comes back by
  itself. Not used for adults or on a console. Device-local
- `parent_lock_offered` — `{ consoleId: epoch ms }`: the one-time offer "Keep the parent area only on X?"
  was answered. Device-local
- `console_lock_codes` — on a console: `{ deviceId: { code, deviceName, at } }`, the recovery code each
  child device sent (ctl `lock-code`), shown under that device's entry. Device-local, never synced

---

## 10. Store: `courseNotes`

Small per-profile scratch space so one lesson block can save a free-text response and a
*different* block — possibly in a different lesson or module, possibly a different course bundle
entirely — can read it back later. Deliberately separate from `lessonProgress` (resume pointers
only, §3) and `analyticsEvents` (§7 forbids free text in its payload).

| Property | Type | Notes |
|---|---|---|
| `profileId` | `string` (**keyPath**, part 1) | |
| `bundleId` | `string` (**keyPath**, part 2) | Scopes the key so two bundles can each use a plain `noteKey` without colliding |
| `noteKey` | `string` (**keyPath**, part 3) | Author-chosen (`reflection@1` block's `saveResponseAs`/`showSavedNote`) |
| `text` | `string` | The learner's saved response, verbatim |
| `savedAt` | `number` (epoch ms) | |
| `otherVersions` | `{ text, savedAt }[]` (optional) | Set only by a cross-device merge (Q-104): the texts that lost to a newer one, newest first, at most 5. A later `saveNote()` drops it |

```js
const courseNotes = db.createObjectStore('courseNotes', { keyPath: ['profileId', 'bundleId', 'noteKey'] });
courseNotes.createIndex('by_profile', 'profileId');
```

Written by `ProgressStore.saveNote()`, read by `ProgressStore.getNote()` — a later `put`
overwrites the prior value; there is only ever one "current" answer, not a history.

---

## 11. Other stores (gamification, sources, practice tests)

Documented in less depth here since they're stable and rarely a source of confusion — see the
named migration file for the authoritative shape.

- **`xpEvents`** (migration 002, `by_source` index added in 007) — `{ id (autoincrement), profileId,
  points, reason, sourceKey, timestamp }`. `sourceKey` names the achievement, not the moment, so
  `ProgressStore.awardXP()` can dedupe against replaying an already-rewarded lesson/question.
- **`semanticAttempts`** (migration 003) — per-rubric-point coaching analytics for
  `semantic-descriptive@1/2`. Keyed `[profileId, attemptId]`, indexes `by_profile` and
  `by_profile_question`.
- **`courseSources`** (migration 004) — one row per registered remote course bundle, keyed
  `bundleId`: `{ bundleId, origin: 'remote', baseUrl, sourceUrl, isDefault, manifest, addedAt }`, plus
  `viaAggregator: { url, bundleManifestId }` when it came through a bundle-manifest, and (D61, additive)
  `via: 'sync'` when a paired device's list or a merged sync file added it.
  Q-109 (no migration, additive): `manifestCheck: { at, ok, bustUrl, reason? }`, the last app-open
  re-read of the manifest (`src/core/manifestRefresh.js`); `manifest` is replaced in place when that
  re-read gives the same bundleId and no newer engine requirement.
- **`courseSourceAggregators`** (migration 005) — one row per registered bundle-manifest.json,
  keyed `bundleManifestId`.
- **`courseSourceRemovedDefaults`** (migration 006) — tombstone, keyed `url`: a source the
  user explicitly removed, so `seedDefaults()` never silently re-adds it. Since Q-104 D61 (no migration,
  additive fields) every parent removal is recorded, not only defaults: `{ url, bundleId, kind: 'source',
  isDefault, removedAt }` for a course, `{ url, bundleManifestId, kind: 'aggregate', isDefault, removedAt }`
  for an aggregator. Sync never re-adds a removed course (matched by bundleId, or by URL for old rows
  without one) or aggregator. A hand add (`addSource`/`commitBundleManifest` without `via: 'sync'`, not a
  default) deletes the matching rows. Courses removed before D61 that were not defaults have no row. The model
  `enrollments.status: 'archived'` (§5) follows for the same reason.
- **`practiceTests`** (migration 008) — a parent/child-built test definition, keyed
  `[profileId, practiceTestId]`. Attempts against it are ordinary `testAttempts` rows with
  `testId: practice:<practiceTestId>`, not a separate store.
  Row: `{ profileId, practiceTestId, createdAt, updatedAt, title, source, criteria, durationMinutes,
  questions, courseTitles? }`. `courseTitles` (P-055, additive) is `{ bundleId: title }`, so a device
  without the course can name it.
  - **Assignment rows (P-141, no migration):** a homework link becomes a `practiceTests` row
    `practiceTestId: 'asg-<id>'` (deterministic: opening the link twice resumes), `source: 'assignment'`,
    `criteria: { kind: 'assignment', id, seed, by, date, part, who: { name, roll } }`. `TestEngine` seeds
    from `criteria.seed`. Questions are `{type:'fixed', ref, bundleId, weight}` for bank refs, or the built
    plugin JSON plus `_inline: true, bundleId: null, weight` for a teacher's own. An `_inline` question
    writes no `questionAttempts` and no `calibrationEvents` row, and a row with any `_inline` question does
    not travel in sync (`travelling()`); a refs-only assignment row travels like any practice test.
    Code: `src/core/assignment/`.
  - **Sync (P-055, no migration, no format or protocol change):** in `SYNC_STORES`, keyed
    `profileId|practiceTestId`, remapped like every other store. The newest whole row wins
    (`updatedAt`, else `createdAt`, then canonical value).
  - **Delete:** `deletePracticeTest()` writes a tombstone
    `{ profileId, practiceTestId, createdAt, updatedAt, deletedAt }` with no title or questions. A
    tombstone beats every live copy, whatever the clocks say (ids are never reused and tests are never
    edited in place). `listPracticeTests()` hides tombstones; **any new reader must do the same** or
    read through it. Tombstones are kept.
  - **Old plan rows** (`criteria.auto`, ids `auto-daily-*`/`auto-weekly-*`, no writer any more) never
    travel and are hard-deleted: two devices built different questions under one id.
  - **Incoming rows are checked** (`cleanPracticeTest` in `mergeRules.js`), because `TestEngine` fetches
    each `ref` and lays the descriptor over the fetched question. Only `fixed` questions with a path
    inside a course are taken; descriptor fields other than `type, ref, bundleId, weight, _qtype,
    chapterId, topicId` are stripped. **A new descriptor field must be added there or it is lost in sync.**
  - **Course not on this device:** the shelf card names it and does not start the test.
  - **A device on an older app** ignores the store in both sync files and live sync. It neither gets
    nor sends tests until it updates. A test it hard-deleted before updating can come back from the
    other device. A backup holding tombstones, restored on an older app, shows them as empty tests.
- **`teacherAssignments`** and **`classSlips`** (migration 015, P-141 Teach, spec A11 + 3.5) - teacher
  data, not child data. Keyed by `ownerId` (always `'teacher'`, `TEACHER_OWNER` in `ProgressStore.js`),
  never by `profileId`: a Teach device needs no child profile, and a family phone can hold both.
  **Device-local: not in `IDB_SYNC_STORES`, never in a backup file** (`TEACHER_STORES` in the migration
  file; `DataExportImportPanel` and `SyncDevicesPanel` skip them on export and import). The teacher
  exports class data as CSV/JSON from Teach.
  - `teacherAssignments`: keyPath `['ownerId','assignmentId']`, index `by_owner`. Row `{ ownerId,
    assignmentId, createdAt, updatedAt, title, wire, link, status: 'draft'|'sent', parts?, archivedAt?,
    share?, sentAt?, items? }`. `wire` is the assignment definition (spec 3.1, the link's content);
    `link` the last sent link (or the first part's); `parts` `[{ id, n, of, link }]` when it was split
    (A12); `items` the builder's own list (question text, bank title) so a saved draft reopens without
    refetching. Archive = `archivedAt` (hidden from the list; slips still point at it). Helpers:
    `ProgressStore.listTeacherAssignments / getTeacherAssignment / putTeacherAssignment /
    archiveTeacherAssignment`.
  - `classSlips`: keyPath `['ownerId','slipKey']`, index `by_owner_assignment ['ownerId','assignmentId']`.
    Row `{ ownerId, slipKey, assignmentId, name, normName, roll, date, try, m[], x[], longText{}, code,
    codeOk, adjusted{ qIndex: marks }, via: 'paste'|'scan'|'link', receivedAt, kept: true }`,
    `slipKey = assignmentId|normName|roll|try`. Written by the class view (WP4). Helpers:
    `ProgressStore.listClassSlips / putClassSlip`.
  - Meta (no migration): `teach_pin` `{ hash, salt, setAt }` (optional 4-digit PIN guarding Teach,
    hashed with the vendored pure-JS SHA-256 `sha256hex` from `core/sync/syncKeys.js`, salted, not
    `crypto.subtle`), `teach_mode` `true` once "I teach or tutor" was picked in onboarding, and
    `teach_by` (the last "From" name typed). Every `teach_*` meta row is left out of a backup file and
    skipped on restore (`DataExportImportPanel`), and none is in `META_STORES`.
- **Meta rows that sync (P-056, no migration, no format or protocol change):** `parentSettings` and
  `deletedAttempts` are lists in a snapshot and in `SYNC_STORES`, but meta rows on the device
  (`metaRows.js`). Use `IDB_SYNC_STORES` for transactions and `getAll`; `SYNC_STORES` has both lists.
  - **Parent settings:** per field, the newest `updatedAt` wins; a value with no time loses to a timed
    one; between two with no time the non-default wins (an old save wrote the other fields' defaults).
  - **Retake tombstone:** always wins. The merge removes the attempt it names (the only delete a merge
    makes) and never puts it back; its `completedAt` still counts as that test's last finish for
    resume pointers. So a retake also removes the old score on the parent's device. If the same attempt
    was still open or was submitted later on a second device, that copy goes too.
  - **Not covered:** an attempt deleted before P-056 has no tombstone and can come back once.
  - **A device on an older app** drops both lists. It keeps its own settings and attempts until it
    updates, and cannot bring a tombstoned attempt back on an updated device.


---

## 12. Migrations

`src/core/migrations/migrationRunner.js` runs numbered migration modules inside `idb`'s
`upgrade(db, oldVersion, newVersion, tx)` callback, `async` (awaited in turn) so a data-walking
migration can `await` requests against `tx` without its failure silently vanishing:

```js
// src/core/migrations/migrationRunner.js
import { migration001 } from './001-initial.js';
// ... one import per migration ...
import { migration011 } from './011-enrollments.js';
import { migration012 } from './012-question-attempts.js';
import { migration013 } from './013-feedback.js';
import { migration014 } from './014-calibration-events.js';
import { migration015 } from './015-teacher-assignments.js';
import { migration016 } from './016-answer-history.js';

const MIGRATIONS = [
  { version: 1, run: migration001 },
  // ...
  { version: 11, run: migration011 },
  { version: 12, run: migration012 },
  { version: 13, run: migration013 },
  { version: 14, run: migration014 },
  { version: 15, run: migration015 },
  { version: 16, run: migration016 },
];

export async function runMigrations(db, tx, oldVersion, newVersion) {
  for (const { version, run } of MIGRATIONS) {
    if (version > oldVersion && version <= newVersion) {
      await run(db, tx, oldVersion, newVersion);
    }
  }
  await tx.objectStore('meta').put({ key: 'schemaVersion', value: newVersion });
}
```

**Rules for future migrations:**
- Never mutate an existing migration file once it has shipped — add a new numbered one.
- If a field's meaning changes (not just added), the migration must backfill/transform existing
  records via a cursor over the old store, not just declare the new index.
- A plain additive field on an existing record needs no migration at all (see `lessonProgress`'s
  `lastAccessedAt`, added without one).

---

## 13. Storage size considerations

- `analyticsEvents` and `semanticAttempts` are the only meaningfully-unbounded-growth stores
  today (one row per event / per question view respectively) — neither has automated pruning yet.
  A live-device audit (cross-device-sync sprint, §2.1) found ~300 `semanticAttempts` rows for one
  child after normal use; fine at that scale, worth revisiting if it becomes a support issue.
- `navigator.storage.persist()` is called on app boot (`src/app.js`) but only actually runs once
  the origin is a secure context (HTTPS) — on today's plain-HTTP LAN deployment it's a no-op, and a
  refusal is now surfaced as a toast rather than only logged (cross-device-sync sprint, Stage 3).
- Practice rows (Lamp Trail runs, 2-minute checks, their `questionAttempts`) grow without bound
  too. Abandoned runs and checks are removed after 21 days (`src/core/practice/cleanup.js`, with
  sync tombstones). Answer history older than 90 days is folded into `answerSummaries` and
  `answerDays` (§5e) and the raw rows are deleted. Both stores sync: summaries merge by max of
  `[before, n]`, days by `[n, run fact count, canonical]`, the watermark by max; an incoming row
  below `max(summary.before, watermark)` is dropped, and any bound later than today - 60 is
  ignored (clock guard). Backup import joins these rows, never plain put. `xpEvents` and
  `calibrationEvents` are not compacted. Decisions: `docs/practice-record-cleanup.md`.

---

## 14. Sync-relevant gaps (for future work, not present state)

**Update 2026-11-16 (Q-104):** the merge engine exists: `src/core/sync/mergeRules.js` (pure, per-store
rules) and `SyncFileService.js` ("Send to another device" / "Merge from another device" in the parent
area's Backup and restore). It needs no schema change: rules use the fields stores already have, and the
profile links live in `meta.sync_links`. The gaps below still hold for anything outside its store set.

Documented here so a future cross-device-sync implementation doesn't have to re-derive them:

- No store besides `enrollments` carries `rev`/`deviceId`/a dirty flag.
- Deletions are hard deletes with no tombstone, except `courseSourceRemovedDefaults`,
  `enrollments.status: 'archived'`, `practiceTests.deletedAt` (P-055) and the retake tombstone
  meta `deleted_attempt:<pid>:<attemptId>` (P-056).
- Per-child stores and keys that do not travel yet, though they may need to: `semanticAttempts`,
  `feedback`, and meta `collection:<bundle>:<pid>`, `practice_ui_<pid>`
  (audit 2026-11-22, November plan QUEUE "P-055 leftovers").
- Timestamp field naming is inconsistent across stores (`lastUpdated` vs. `updatedAt` vs.
  `addedAt`) — a real merge engine would need to normalize this or read each store's own
  convention explicitly.
- `profileId` is a **device-local surrogate key**, not a person identity — `personId` (§2) is the
  field a future merge would key people on instead. See
  `docs/sprints/completed/cross-device-sync-and-public-deployment.md` §6.4 for the full identity
  analysis; that work is parked, not built, as of this writing.
