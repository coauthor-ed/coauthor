import { ProgressStore } from './ProgressStore.js';
import { DeviceRole, resolveUser, consoleSwitchCheck } from './deviceRole.js';
import { ParentLock, lockView } from './parentLock.js';

// AppShell calls getCurrentUser() more than once at boot (its own
// connectedCallback, plus the initial route-changed dispatch) — both before
// either write below has landed, on a fresh install. Without this lock, both
// calls independently see zero profiles and each mints its own auto-created
// row, orphaning one of them the moment OnboardingFlow._finalize() only
// finds and upgrades the other. Module-level (this file has one instance
// per page) rather than IndexedDB-transactional — good enough for the
// same-tab race that actually happens; a genuinely separate tab/reload
// racing at the same instant is a far rarer edge case not worth a real
// compare-and-set for.
let _autoCreatePromise = null;

/**
 * Authentication Service interacting with IndexedDB
 */
export const AuthService = {
  /**
   * True for a profile made as "College or adult" at onboarding
   * (profile.learner === 'adult'). Such a learner is their own grown-up: no
   * parental gate, and "Progress and settings" instead of "Parent area".
   * Deliberately not inferred from a missing grade: an auto-created profile
   * (a shared link opened before onboarding) has no grade either.
   */
  isAdult(profile) {
    return profile?.learner === 'adult';
  },

  /**
   * Backfills `personId` (a stable, name-free identity, separate from
   * `profileId` — see the bookshelf/identity-groundwork sprint) onto a
   * profile row minted before this field existed. Additive field, no
   * migration needed. Centralized here rather than at each call site since
   * every path through getCurrentUser() below needs it exactly once, lazily,
   * the first time that profile is loaded after this shipped.
   */
  async _ensurePersonId(profile) {
    if (profile.personId) return profile;
    const personId = 'pn_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
    const updated = { ...profile, personId };
    await ProgressStore.put('profiles', updated);
    return updated;
  },

  /**
   * What this device is for: 'learner' (default) or 'console' (a parent's
   * device that follows its children; parent-device design sec 6.2). This
   * service and AppShell's route resolution are the only readers.
   */
  async getDeviceRole() {
    return DeviceRole.get();
  },

  async isConsole() {
    return (await DeviceRole.get()) === 'console';
  },

  /**
   * The active profile when it is still the unnamed placeholder
   * (autoCreated) on a learner device that is not a teaching phone, else
   * null. The name prompts (D49: parent area entry, shelf card) ask only then.
   * Never creates a profile.
   */
  async unnamedProfile() {
    if (await this.isConsole()) return null;
    const [teach, done, active] = await Promise.all(['teach_mode', 'onboarding_complete', 'active_profile']
      .map((k) => ProgressStore.get('meta', k).catch(() => null)));
    if (teach?.value && !done?.value) return null;
    const profiles = await ProgressStore.getAll('profiles').catch(() => []);
    const p = (active?.value && profiles.find((x) => x.profileId === active.value)) || (profiles.length === 1 ? profiles[0] : null);
    return p && p.autoCreated ? p : null;
  },

  /**
   * Upgrades the unnamed placeholder (autoCreated) in place with real
   * fields (name, grade, learner, look), or mints a profile when there is
   * none. One profile, never a second: progress written under the
   * placeholder's id stays with it. Marks onboarding complete. Used by
   * OnboardingFlow and the name step (ui/components/NameStep.js).
   */
  async upgradeProfile(fields = {}) {
    const existing = (await ProgressStore.getAll('profiles')).find((p) => p.autoCreated);
    // Math.random-based, never crypto.randomUUID (undefined on plain HTTP).
    const profileId = existing?.profileId || ('p_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7));
    const personId = existing?.personId || ('pn_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9));
    const row = {
      ...existing,
      ...fields,
      profileId,
      personId,
      createdAt: existing?.createdAt ?? Date.now(),
      autoCreated: false,
    };
    await ProgressStore.put('profiles', row);
    await ProgressStore.put('meta', { key: 'active_profile', value: profileId });
    await ProgressStore.put('meta', { key: 'onboarding_complete', value: true });
    return row;
  },

  /**
   * Whether the parent area asks for the press-and-hold gate here. An adult
   * learner is their own grown-up (no gate). A console opens it straight
   * away unless the parent kept the gate ("Keep the hold gate on this device").
   */
  async parentGateNeeded(user) {
    if (await this.isConsole()) return DeviceRole.keepGate();
    return !this.isAdult(user);
  },

  /**
   * Everything the parent area needs to know about this device in one read:
   * { console, adult, gate, lock, locked }. adult: the active learner is
   * their own grown-up (never on a console, which has no learner of its
   * own). lock: parentLock.js lockView (sec 6.4); locked: the area opens
   * only with a console's approval or the recovery code (this session not
   * opened yet). A lock that fell back (no console for 30 days) is the gate.
   */
  async parentAreaMode(user) {
    const asConsole = await this.isConsole();
    const adult = !asConsole && this.isAdult(user);
    const pairing = (await ProgressStore.get('meta', 'sync_pairing').catch(() => null))?.value || null;
    const lock = lockView({ lock: await ParentLock.get(), pairing, now: Date.now(), adult, console: asConsole });
    const locked = lock.mode === 'elsewhere' && !ParentLock.sessionOpen;
    const gate = lock.mode === 'elsewhere' ? false : await this.parentGateNeeded(user);
    return { console: asConsole, adult, gate, lock, locked };
  },

  async keepGate() { return DeviceRole.keepGate(); },
  async setKeepGate(on) { return DeviceRole.setKeepGate(on); },

  /**
   * The parent area picked a child. On a console that child is the active
   * learner (courses added in Discover go to their shelf); on a learner
   * device it changes nothing (looking at a sibling never switches learner).
   */
  async selectChild(profileId) {
    if (!profileId || !(await this.isConsole())) return;
    await ProgressStore.put('meta', { key: 'active_profile', value: profileId });
  },

  /**
   * Whether this learner device may become a console, and why not
   * (deviceRole.js consoleSwitchCheck). Returns { ok, blockers, drop }.
   */
  async consoleSwitchCheck() {
    const db = await ProgressStore.getDB();
    const profiles = (await db.getAll('profiles')).filter((p) => p && p.profileId);
    const seen = await DeviceRole.seen();
    const pairing = (await ProgressStore.get('meta', 'sync_pairing').catch(() => null))?.value;
    // answerSummaries: compacted answers (P-143); a child with only those still has progress
    const stores = ['lessonProgress', 'testAttempts', 'questionAttempts', 'answerSummaries', 'calibrationEvents', 'xpEvents'].filter((s) => db.objectStoreNames.contains(s));
    const children = [];
    for (const profile of profiles) {
      const rows = {};
      for (const s of stores) {
        // eslint-disable-next-line no-await-in-loop
        rows[s] = await db.getAllFromIndex(s, 'by_profile', profile.profileId).catch(() => []);
      }
      children.push({ profile, rows, seen: profile.personId ? seen[profile.personId] || null : null });
    }
    return consoleSwitchCheck({ paired: !!pairing, children });
  },

  /**
   * Switch this device's role (Settings, behind the gate). To 'console' only
   * when consoleSwitchCheck() is ok; this device's own empty learners are
   * removed in the same transaction. Back to 'learner' is always allowed.
   * The caller reloads the app afterwards.
   */
  async setDeviceRole(role) {
    if (role !== 'console') {
      await DeviceRole.set('learner');
      // No child here at all: the learner device starts at onboarding.
      if (!(await ProgressStore.getAll('profiles')).length) await ProgressStore.delete('meta', 'onboarding_complete').catch(() => {});
      return { ok: true };
    }
    const check = await this.consoleSwitchCheck();
    if (!check.ok) return check;
    const db = await ProgressStore.getDB();
    const tx = db.transaction(['profiles', 'meta'], 'readwrite');
    const active = (await tx.objectStore('meta').get('active_profile'))?.value;
    const writes = check.drop.map((pid) => tx.objectStore('profiles').delete(pid));
    if (check.drop.includes(active)) writes.push(tx.objectStore('meta').delete('active_profile'));
    writes.push(tx.objectStore('meta').put({ key: 'device_role', value: 'console' }));
    writes.push(tx.objectStore('meta').put({ key: 'onboarding_complete', value: true }));
    await Promise.all([...writes, tx.done]);
    DeviceRole.reset();
    return check;
  },

  /**
   * Returns the currently authenticated user profile asynchronously: the
   * active profile, else the first one. With none at all, a learner device
   * makes the unnamed placeholder below; a console returns null (it never
   * owns a learner: its children arrive only through a merge).
   */
  async getCurrentUser() {
    const activeProfileMeta = await ProgressStore.get('meta', 'active_profile');
    const db = await ProgressStore.getDB();
    const decision = resolveUser({
      role: await DeviceRole.get(),
      activeId: activeProfileMeta?.value || null,
      profiles: await db.getAll('profiles'),
    });
    if (decision.profile) {
      const p = await this._ensurePersonId(decision.profile);
      const key = p.profileId || p.id || 'default_student';
      return { ...p, profileId: key, id: key };
    }
    if (decision.none) return null;

    // No profiles yet. This used to return an ephemeral, never-persisted
    // {profileId: 'default_student', ...} object — a literal shared by
    // every device that hasn't onboarded yet. AppShell's route-changed
    // handler allows a handful of "direct content" routes (a shared lesson
    // link, a module deep-link) to bypass onboarding entirely, so a family
    // that opens such a link before onboarding wrote real progress under
    // that shared literal; once they *did* onboard, OnboardingFlow minted a
    // fresh p_... id with no connection to it, stranding the work
    // permanently (cross-device-sync sprint, Stage 1 — "the default_student
    // first-run trap"). Auto-creating and persisting a real profile here,
    // on first touch, means there is never a moment where a real write
    // lands under a shared non-profile id: from the very first lesson/test
    // interaction, this device already owns exactly one real profileId.
    // `autoCreated: true` lets OnboardingFlow._finalize() find and *upgrade*
    // this same row (name/grade added) instead of minting a second,
    // disconnected profile when the family does go through onboarding.
    if (!_autoCreatePromise) {
      _autoCreatePromise = (async () => {
        const profileId = 'p_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
        const personId = 'pn_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
        const profile = {
          profileId,
          personId,
          name: 'Student',
          role: 'student',
          autoCreated: true,
          createdAt: Date.now(),
        };
        await ProgressStore.put('profiles', profile);
        await ProgressStore.put('meta', { key: 'active_profile', value: profileId });
        return profile;
      })();
    }
    const profile = await _autoCreatePromise;
    return { ...profile, id: profile.profileId };
  }
};
