// Pure helpers for the admin dashboard metric pages and ordering.

export const ADMIN_DASHBOARD_PAGE_ORDER = [
  'total',
  'available',
  'apartments',
  'verified',
  'unverified',
  'properties',
  'single',
  'bedsitter',
] as const;

export type AdminDashboardPage = (typeof ADMIN_DASHBOARD_PAGE_ORDER)[number];
export type AdminRoomPage = Exclude<AdminDashboardPage, 'properties'>;

export interface DashboardRoomLike {
  room_type?: string | null;
  status?: string | null;
  /** Admin approval/publication gate. */
  verification?: boolean | null;
  /** Manually controlled premium Verified badge. */
  is_verified?: boolean | null;
}

/** Whether a room belongs on a room-metric page (property rooms included). */
export function roomMatchesDashboardPage(
  room: DashboardRoomLike,
  page: AdminRoomPage
): boolean {
  switch (page) {
    case 'total':
      return true;
    case 'available':
      return room.status === 'vacant';
    case 'apartments':
      return room.room_type === 'apartment';
    case 'verified':
      return Boolean(room.is_verified);
    case 'unverified':
      return !room.is_verified;
    case 'single':
      return room.room_type === 'single';
    case 'bedsitter':
      return room.room_type === 'bedsitter';
    default:
      return false;
  }
}

export interface OrderableDashboardRoom {
  id: string;
  verification: boolean;
  position?: number | null;
}

/**
 * Moves one room between two positions on a visible dashboard page.
 *
 * `allRoomsSorted` is the full pending-first list, while `visibleRooms` is the
 * current metric/search subset in the same display order. Rooms outside the
 * visible subset keep their relative order. Returns null for invalid moves,
 * including any move that would cross the pending/approved boundary.
 */
export function reorderRoomsOnDashboard<T extends OrderableDashboardRoom>(
  allRoomsSorted: T[],
  visibleRooms: T[],
  sourceIndex: number,
  destinationIndex: number
): T[] | null {
  if (sourceIndex === destinationIndex) return null;
  const moved = visibleRooms[sourceIndex];
  const destination = visibleRooms[destinationIndex];
  if (!moved || !destination || moved.id === destination.id) return null;
  // Pending rooms must stay above approved rooms.
  if (Boolean(moved.verification) !== Boolean(destination.verification)) return null;

  const fullOrder = [...allRoomsSorted];
  const movedIndex = fullOrder.findIndex((room) => room.id === moved.id);
  if (movedIndex === -1) return null;
  fullOrder.splice(movedIndex, 1);

  const destinationIndexInFull = fullOrder.findIndex((room) => room.id === destination.id);
  if (destinationIndexInFull === -1) return null;

  // Moving down lands after the destination room; moving up lands before it.
  const insertAt =
    sourceIndex < destinationIndex
      ? destinationIndexInFull + 1
      : destinationIndexInFull;
  fullOrder.splice(insertAt, 0, moved);
  return fullOrder;
}
