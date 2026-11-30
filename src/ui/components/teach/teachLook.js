import { LookManager } from '../../../core/LookManager.js';
import { EventBus } from '../../../core/EventBus.js';

/**
 * Teach is the adult parent-area language on every device, whatever look the
 * active profile chose (P-141 09#14). The parent area gets that language from
 * the plain look an adult profile has; a teacher on a School student phone
 * would get Quill. So a Teach screen holds the plain look, no gamification,
 * the same way a course holds its own look: LookManager's course slot while
 * mounted, cleared on leaving (AppShell also clears it on every route that is
 * not a course). A repeated route event clears it without a remount, so the
 * hold re-applies on look:changed.
 */
const TEACH_LOOK = { look: 'plain', gamification: false };
let holders = 0;

function hold() { LookManager.setCourse(TEACH_LOOK); }
function onLook({ look } = {}) {
  if (holders > 0 && look !== TEACH_LOOK.look) queueMicrotask(() => { if (holders > 0) hold(); });
}

/** Call from connectedCallback. */
export function holdTeachLook() {
  holders += 1;
  if (holders === 1) EventBus.on('look:changed', onLook);
  hold();
}

/** Call from disconnectedCallback. */
export function releaseTeachLook() {
  if (holders === 0) return;
  holders -= 1;
  if (holders > 0) return;
  EventBus.off('look:changed', onLook);
  LookManager.setCourse(null);
}
