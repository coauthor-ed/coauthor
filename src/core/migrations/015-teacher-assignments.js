/**
 * P-141 (spec 3.5, A11): two device-local stores for Teach. Teacher data is
 * not child data: both are keyed by ownerId (always 'teacher' for now), not
 * profileId. They are never synced (not in IDB_SYNC_STORES) and never go
 * into a backup file (DataExportImportPanel / SyncDevicesPanel skip
 * TEACHER_STORES); the teacher exports them as CSV/JSON files instead.
 *
 *   teacherAssignments  [ownerId, assignmentId]  by_owner
 *     { ownerId, assignmentId, createdAt, updatedAt, wire, link,
 *       status: 'draft'|'sent', parts?, archivedAt?, share? }
 *   classSlips          [ownerId, slipKey]       by_owner_assignment [ownerId, assignmentId]
 *     { ownerId, slipKey, assignmentId, name, normName, roll, date, try,
 *       m[], x[], longText{}, code, codeOk, adjusted{}, via, receivedAt, kept }
 *
 * Pure schema setup: creates two new stores, touches no existing one.
 */
export const TEACHER_STORES = ['teacherAssignments', 'classSlips'];

export function migration015(db) {
  if (!db.objectStoreNames?.contains?.('teacherAssignments')) {
    const a = db.createObjectStore('teacherAssignments', { keyPath: ['ownerId', 'assignmentId'] });
    a.createIndex('by_owner', 'ownerId');
  }
  if (!db.objectStoreNames?.contains?.('classSlips')) {
    const s = db.createObjectStore('classSlips', { keyPath: ['ownerId', 'slipKey'] });
    s.createIndex('by_owner_assignment', ['ownerId', 'assignmentId']);
  }
}
