import { Clock3, Eye, EyeOff, Pencil } from 'lucide-react';
import { getPropertyStatus, type RoomAvailability } from '@/lib/propertyStatus';
import type { Property } from '@/lib/supabase';

interface PropertyStatusBadgeProps {
  property: Pick<Property, 'verification' | 'pending_review'>;
  rooms: RoomAvailability[];
  /** Also show an "Edits pending" badge when approved-property edits await review. */
  showPendingEdits?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

const badgeBase =
  'inline-flex shrink-0 items-center gap-1 rounded-full border font-semibold leading-none';

/**
 * Primary property status is always one of:
 *   Pending  — property page itself is not approved yet
 *   Offline  — approved, but has no live (approved + vacant) room
 *   Live     — approved and has at least one live room
 * An approved property with edits awaiting review can additionally show
 * "Edits pending" without ever hiding the Offline status.
 */
const PropertyStatusBadge = ({
  property,
  rooms,
  showPendingEdits = true,
  size = 'sm',
  className = '',
}: PropertyStatusBadgeProps) => {
  const info = getPropertyStatus(property, rooms);
  const sizing = size === 'md' ? 'px-2.5 py-1 text-xs' : 'px-2 py-0.5 text-[10px]';
  const iconClass = size === 'md' ? 'h-3.5 w-3.5' : 'h-3 w-3';

  const tone =
    info.status === 'live'
      ? 'border-green-200 bg-green-50 text-green-700'
      : info.status === 'offline'
        ? 'border-slate-200 bg-slate-100 text-slate-700'
        : 'border-amber-200 bg-amber-50 text-amber-700';

  const Icon = info.status === 'live' ? Eye : info.status === 'offline' ? EyeOff : Clock3;

  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      <span
        className={`${badgeBase} ${sizing} ${tone}`}
        title={info.description}
        aria-label={`Property status: ${info.label}. ${info.description}`}
      >
        <Icon className={iconClass} />
        {info.label}
      </span>
      {showPendingEdits && info.hasPendingEdits && (
        <span
          className={`${badgeBase} ${sizing} border-amber-200 bg-amber-50 text-amber-700`}
          title="New property details, rules or shared photos were submitted and are waiting for admin review."
        >
          <Pencil className={iconClass} />
          Edits pending
        </span>
      )}
    </span>
  );
};

export default PropertyStatusBadge;
