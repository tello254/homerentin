// Pure helpers for room/property availability and the delayed re-list flow.
//
// Public visibility rules:
//   * A room is live only when verification = true and status = 'vacant'.
//   * An approved room being taken off the site is hidden immediately.
//   * An approved room returning as vacant keeps its non-vacant status until
//     go_live_at (90-120 minutes later), then pg_cron promotes it to vacant.
//   * An unapproved room can never be live until an admin approves it; once
//     approved while vacant it goes live immediately.
//   * is_verified is a separate manual premium badge and never affects
//     visibility or re-listing.
//   * A property is live only when approved and it has at least one live room.

import type { Property, Room } from './supabase';

export const RELIST_MIN_MINUTES = 90;
export const RELIST_MAX_MINUTES = 120;

export type PropertyLiveStatus = 'pending' | 'offline' | 'live';
export type RoomRelistState = 'live' | 'pending-approval' | 'scheduled' | 'hidden';

export type RoomAvailability = Pick<Room, 'status' | 'verification' | 'go_live_at'>;
export type PropertyAvailability = Pick<Property, 'verification' | 'pending_review'>;

export function isRoomLive(room: Pick<Room, 'status' | 'verification'>): boolean {
  return Boolean(room.verification) && room.status === 'vacant';
}

export function isRoomScheduledRelist(room: RoomAvailability): boolean {
  return Boolean(room.verification) && room.status !== 'vacant' && Boolean(room.go_live_at);
}

export function getRoomRelistState(room: RoomAvailability): RoomRelistState {
  if (!room.verification) return 'pending-approval';
  if (room.status === 'vacant') return 'live';
  if (room.go_live_at) return 'scheduled';
  return 'hidden';
}

export function getPropertyLiveStatus(
  property: PropertyAvailability,
  propertyRooms: Array<Pick<Room, 'status' | 'verification'>>
): PropertyLiveStatus {
  if (!property.verification) return 'pending';
  return propertyRooms.some(isRoomLive) ? 'live' : 'offline';
}

export interface PropertyStatusInfo {
  status: PropertyLiveStatus;
  label: 'Pending' | 'Offline' | 'Live';
  description: string;
  hasPendingEdits: boolean;
  liveRooms: number;
  scheduledRooms: number;
}

export function getPropertyStatus(
  property: PropertyAvailability,
  propertyRooms: RoomAvailability[]
): PropertyStatusInfo {
  const status = getPropertyLiveStatus(property, propertyRooms);
  const liveRooms = propertyRooms.filter(isRoomLive).length;
  const scheduledRooms = propertyRooms.filter(
    (room) => isRoomScheduledRelist(room) && room.status !== 'vacant'
  ).length;

  let description: string;
  if (status === 'pending') {
    description = 'Awaiting admin approval. The property page goes live once approved and it has an available approved room.';
  } else if (status === 'offline') {
    description = 'Property not live — no available approved room. It goes live automatically when an approved room becomes available.';
  } else {
    description = 'Live on HomeRentin. Renters can open this property page and see its available rooms.';
  }

  return {
    status,
    label: status === 'pending' ? 'Pending' : status === 'offline' ? 'Offline' : 'Live',
    description,
    hasPendingEdits: Boolean(property.verification && property.pending_review),
    liveRooms,
    scheduledRooms,
  };
}

export interface PropertyRoomStats {
  total: number;
  live: number;
  occupied: number;
  pendingApproval: number;
  scheduled: number;
  hidden: number;
}

export function getPropertyRoomStats(rooms: RoomAvailability[]): PropertyRoomStats {
  let live = 0;
  let occupied = 0;
  let pendingApproval = 0;
  let scheduled = 0;
  let hidden = 0;

  for (const room of rooms) {
    if (!room.verification) {
      pendingApproval += 1;
      if (room.status === 'occupied') occupied += 1;
      continue;
    }
    if (room.status === 'vacant') {
      live += 1;
      continue;
    }
    if (room.status === 'occupied') {
      occupied += 1;
    } else if (!room.go_live_at) {
      hidden += 1;
    }
    if (room.go_live_at) scheduled += 1;
  }

  return { total: rooms.length, live, occupied, pendingApproval, scheduled, hidden };
}

export function getPropertyCoverImage(
  property: Pick<Property, 'shared_images' | 'shared_images_pending'>,
  rooms: Array<Pick<Room, 'images'>> = []
): string | null {
  const shared = [...(property.shared_images ?? []), ...(property.shared_images_pending ?? [])]
    .map((image) => (image?.url || '').trim())
    .find(Boolean);
  if (shared) return shared;

  for (const room of rooms) {
    const roomImage = (room.images || [])
      .map((url) => (typeof url === 'string' ? url.trim() : ''))
      .find(Boolean);
    if (roomImage) return roomImage;
  }
  return null;
}

const parseTime = (value?: string | null): number | null => {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
};

export function getRoomRelistTimestamp(room: RoomAvailability): number | null {
  if (!isRoomScheduledRelist(room)) return null;
  return parseTime(room.go_live_at);
}

/** Earliest scheduled re-list time among the rooms, or null when none. */
export function getNextRelistTimestamp(rooms: RoomAvailability[]): number | null {
  let earliest: number | null = null;
  for (const room of rooms) {
    const time = getRoomRelistTimestamp(room);
    if (time === null) continue;
    if (earliest === null || time < earliest) earliest = time;
  }
  return earliest;
}

export function getRemainingRelistMs(room: RoomAvailability, now: number = Date.now()): number | null {
  const time = getRoomRelistTimestamp(room);
  return time === null ? null : time - now;
}

/** Formats a future duration such as "1h 32m" or "45m". */
export function formatCountdown(ms: number): string {
  const totalMinutes = Math.max(1, Math.ceil(ms / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  return `${minutes}m`;
}

/**
 * "Goes live in 1h 32m" while waiting, or "Goes live any minute now" once the
 * scheduled time has passed (pg_cron promotes due rooms every minute).
 */
export function formatRelistCountdown(
  goLiveAt: string | null | undefined,
  now: number = Date.now()
): string {
  const time = parseTime(goLiveAt);
  if (time === null) return 'Goes live shortly';
  const remaining = time - now;
  if (remaining <= 0) return 'Goes live any minute now';
  return `Goes live in ${formatCountdown(remaining)}`;
}

/** Local clock label such as "3:45 PM" for the scheduled re-list time. */
export function formatRelistClock(goLiveAt: string | null | undefined): string {
  const time = parseTime(goLiveAt);
  if (time === null) return '';
  try {
    return new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function countDueRelists(rooms: RoomAvailability[], now: number = Date.now()): number {
  return rooms.filter((room) => {
    const time = getRoomRelistTimestamp(room);
    return time !== null && time <= now;
  }).length;
}
