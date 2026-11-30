/**
 * toolBelt.js - the tool belt (Q-135a S4; fun spec mechanic 7). Pure.
 * Problem types are tools. As the learner picks the right tool unprompted,
 * the prompt fades: full (2) -> hint only (1) -> "in your hand" (0). A wrong
 * pick brings it back. Fading is on evidence only.
 *
 * Authored (module or lesson):  tools: [{ id, label:{en}, asks:{en} }]
 * Events (kind 'plan'), data: { beltId, tool (id the problem needs), picked, right, prompted }
 */
export const HINT_AT = 2;   // consecutive right picks -> hint only
export const HAND_AT = 4;   // consecutive right picks -> in hand

export function promptLevel(streak) { return streak >= HAND_AT ? 0 : streak >= HINT_AT ? 1 : 2; }

/** @returns {Array<{id, label?, asks?, streak, uses, level, inHand}>} in authored order (uses = times a problem needed this tool). */
export function belt(tools, events, beltId) {
  const rows = (events || []).filter((e) => e && e.kind === 'plan' && e.data && e.data.tool && (beltId == null || e.data.beltId === beltId))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  return (tools || []).map((t) => {
    let streak = 0, uses = 0;
    for (const e of rows) if (e.data.tool === t.id) { uses++; streak = e.data.right ? streak + 1 : 0; }
    const level = promptLevel(streak);
    return { ...t, streak, uses, level, inHand: level === 0 };
  });
}

/** The 'plan' event data for one pick. */
export const pickData = (beltId, tool, picked, level) => ({ beltId, tool, picked, right: tool === picked, prompted: level > 0 });
