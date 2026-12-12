export const ROOMS_UPDATED_EVENT = 'homerentin:rooms-updated';

/** Tells mounted filters/pages that a room was added or changed. */
export function notifyRoomsUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(ROOMS_UPDATED_EVENT));
  }
}
