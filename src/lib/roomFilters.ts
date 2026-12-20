// Pure helpers for the property page's room type and price dropdowns.
// Price bands are built from the actual room prices uploaded for the
// property, never from fixed site-wide ranges.

export const ROOM_TYPE_LABELS: Record<string, string> = {
  bedsitter: 'Bedsitter',
  single: 'Single',
  apartment: 'Apartment',
  studio: 'Studio',
  shared: 'Shared',
};

export interface PriceBandOption {
  id: string;
  label: string;
  /** Inclusive lower bound, or null for no minimum. */
  min: number | null;
  /** Inclusive upper bound, or null for no maximum. */
  max: number | null;
}

export const ALL_PRICES_BAND: PriceBandOption = {
  id: 'all',
  label: 'All prices',
  min: null,
  max: null,
};

export interface RoomFilterable {
  room_type?: string | null;
  price: number | string | null | undefined;
}

const positivePrices = (rooms: Array<Pick<RoomFilterable, 'price'>>): number[] => {
  const seen = new Set<number>();
  for (const room of rooms) {
    const price = Number(room.price);
    if (Number.isFinite(price) && price > 0) seen.add(price);
  }
  return Array.from(seen).sort((a, b) => a - b);
};

export function formatKes(value: number): string {
  const amount = Number(value);
  return `KES ${(Number.isFinite(amount) ? amount : 0).toLocaleString('en-KE')}`;
}

export function formatPriceBandLabel(min: number, max: number): string {
  if (min === max) return formatKes(min);
  return `KES ${Number(min).toLocaleString('en-KE')} – ${Number(max).toLocaleString('en-KE')}`;
}

/**
 * Build price dropdown options from the rooms actually uploaded for a property.
 *
 * - No priced rooms: only "All prices".
 * - One price: "All prices" plus that exact price.
 * - Two or more prices: the sorted price list is split into up to three
 *   contiguous groups (using actual prices at the group edges), and each
 *   group becomes one inclusive band. Every room falls into exactly one band.
 */
export function buildPriceBands(rooms: Array<Pick<RoomFilterable, 'price'>>): PriceBandOption[] {
  const prices = positivePrices(rooms);
  if (prices.length === 0) return [ALL_PRICES_BAND];

  const groups: number[][] = [];
  if (prices.length <= 2) {
    for (const price of prices) groups.push([price]);
  } else {
    const cut1 = Math.ceil(prices.length / 3);
    const cut2 = Math.ceil((2 * prices.length) / 3);
    groups.push(prices.slice(0, cut1));
    groups.push(prices.slice(cut1, cut2));
    groups.push(prices.slice(cut2));
  }

  const bands = groups
    .filter((group) => group.length > 0)
    .map((group) => {
      const min = group[0];
      const max = group[group.length - 1];
      return {
        id: `price-${min}-${max}`,
        label: formatPriceBandLabel(min, max),
        min,
        max,
      } satisfies PriceBandOption;
    });

  return [ALL_PRICES_BAND, ...bands];
}

export function matchesPriceBand(price: number | string | null | undefined, band: PriceBandOption): boolean {
  if (band.min === null && band.max === null) return true;
  const value = Number(price);
  if (!Number.isFinite(value)) return false;
  if (band.min !== null && value < band.min) return false;
  if (band.max !== null && value > band.max) return false;
  return true;
}

export function roomTypeLabel(type: string | null | undefined): string {
  const key = (type || '').trim();
  if (!key) return 'Other';
  return ROOM_TYPE_LABELS[key] || key.charAt(0).toUpperCase() + key.slice(1);
}

export interface RoomTypeOption {
  value: string;
  label: string;
}

/**
 * Room type dropdown options, limited to the types present in this property.
 * Known types keep their familiar order; any custom types are appended
 * alphabetically.
 */
export function getRoomTypeOptions(rooms: Array<Pick<RoomFilterable, 'room_type'>>): RoomTypeOption[] {
  const present = new Set<string>();
  for (const room of rooms) {
    const type = (room.room_type || '').trim();
    if (type) present.add(type);
  }

  const known = Object.keys(ROOM_TYPE_LABELS).filter((type) => present.has(type));
  const extras = Array.from(present)
    .filter((type) => !ROOM_TYPE_LABELS[type])
    .sort((a, b) => a.localeCompare(b));

  return [...known, ...extras].map((type) => ({ value: type, label: roomTypeLabel(type) }));
}

export function filterRoomsByTypeAndPrice<T extends RoomFilterable>(
  rooms: T[],
  roomType: string,
  priceBand: PriceBandOption
): T[] {
  return rooms.filter(
    (room) =>
      (roomType === 'all' || room.room_type === roomType) &&
      matchesPriceBand(room.price, priceBand)
  );
}
