import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  Building2,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Copy,
  Eye,
  EyeOff,
  Home,
  Loader2,
  Lock,
  MapPin,
  Pencil,
  Plus,
  Share2,
  Trash2,
  UserCog,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import RoomImage from '@/components/RoomImage';
import RoomEditModal from '@/components/RoomEditModal';
import PropertyFormModal from '@/components/PropertyFormModal';
import PropertyStatusBadge from '@/components/PropertyStatusBadge';
import SharedFacilitiesGallery from '@/components/SharedFacilitiesGallery';
import {
  isMissingMigrationError,
  managerApi,
  parseManagerRole,
  propertiesApi,
  roomsApi,
  userApi,
  type ManagerRole,
  type Property,
  type Room,
} from '@/lib/supabase';
import {
  countDueRelists,
  formatCountdown,
  formatRelistClock,
  formatRelistCountdown,
  getNextRelistTimestamp,
  getPropertyCoverImage,
  getPropertyRoomStats,
  getPropertyStatus,
  getRoomRelistState,
  isRoomScheduledRelist,
} from '@/lib/propertyStatus';
import { copyToClipboard, shareLink, siteUrl } from '@/lib/share';
import {
  describePropertyPendingSummary,
  getPropertyPendingSummary,
} from '@/lib/propertyChanges';

interface ManagerDashboardProps {
  userPhone: string;
  username?: string;
  userId?: string;
}

const statusStyles: Record<string, string> = {
  vacant: 'bg-green-50 text-green-700 border-green-200',
  occupied: 'bg-red-50 text-red-700 border-red-200',
  pending: 'bg-amber-50 text-amber-700 border-amber-200',
  maintenance: 'bg-orange-50 text-orange-700 border-orange-200',
};

const statusLabels: Record<string, string> = {
  vacant: 'Available',
  occupied: 'Unavailable',
  maintenance: 'Maintenance',
  pending: 'Pending',
};

const phoneKey = (value: string) => (value || '').replace(/\D/g, '').slice(-9);

const legacyRoleKey = (phone: string) => `homerentin-manager-role:${phoneKey(phone)}`;

const readLegacyRole = (phone: string): ManagerRole | null => {
  try {
    const saved = localStorage.getItem(legacyRoleKey(phone));
    return saved === 'sourcer' || saved === 'owner' ? saved : null;
  } catch {
    return null;
  }
};

const ManagerDashboard = ({ userPhone, username = '', userId = '' }: ManagerDashboardProps) => {
  const [role, setRole] = useState<ManagerRole | null>(null);
  const [roleLoading, setRoleLoading] = useState(true);
  const [roleError, setRoleError] = useState<string | null>(null);
  const [savingRole, setSavingRole] = useState<ManagerRole | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Ticks while a room is waiting to re-list, so countdowns stay live.
  const [now, setNow] = useState(() => Date.now());

  // Property page modal
  const [propertyFormOpen, setPropertyFormOpen] = useState(false);
  const [editingProperty, setEditingProperty] = useState<Property | null>(null);
  const [selectedProperty, setSelectedProperty] = useState<Property | null>(null);

  // Add-room flow
  const [commissionOpen, setCommissionOpen] = useState(false);
  const [standaloneRoomOpen, setStandaloneRoomOpen] = useState(false);
  const [propertyRoomFormId, setPropertyRoomFormId] = useState<string | null>(null);

  // Attach existing room to a property
  const [attachOpen, setAttachOpen] = useState(false);

  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);

  // Load the account's locked niche from the database. Until the SQL migration
  // is applied, fall back to the old localStorage choice so the UI still works.
  const loadRole = useCallback(async () => {
    if (!userId && !userPhone) {
      setRole(null);
      setRoleLoading(false);
      return;
    }

    setRoleLoading(true);
    setRoleError(null);
    try {
      const profileResult = userId
        ? await userApi.getUserProfile(userId)
        : await userApi.getUserByPhone(userPhone);
      if (profileResult.error) throw profileResult.error;

      const profile = profileResult.data as (Record<string, unknown> & { manager_role?: unknown }) | null;
      if (!profile || profile._role_column_missing || !('manager_role' in profile)) {
        setRole(readLegacyRole(userPhone));
      } else {
        setRole(parseManagerRole(profile.manager_role));
      }
    } catch (err) {
      if (isMissingMigrationError(err)) {
        setRole(readLegacyRole(userPhone));
        setRoleError(null);
      } else {
        setRoleError(err instanceof Error ? err.message : 'Failed to load your account type');
      }
    } finally {
      setRoleLoading(false);
    }
  }, [userId, userPhone]);

  useEffect(() => {
    loadRole();
  }, [loadRole]);

  const chooseRole = async (nextRole: ManagerRole) => {
    if (savingRole) return;

    const fallbackToLegacy = () => {
      try {
        localStorage.setItem(legacyRoleKey(userPhone), nextRole);
      } catch {
        // Private browsing can block storage; the session still works in memory.
      }
      setRole(nextRole);
      toast.success(nextRole === 'sourcer' ? 'Sourcer view ready.' : 'Property manager view ready.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    if (!userId) {
      toast.error('Please sign in again to choose your account type.');
      return;
    }

    setSavingRole(nextRole);
    try {
      const { data, error: roleErrorResult } = await managerApi.setRole(userId, nextRole);
      if (roleErrorResult) {
        if (isMissingMigrationError(roleErrorResult)) {
          fallbackToLegacy();
          return;
        }
        throw roleErrorResult;
      }

      const result = Array.isArray(data) ? data[0] : data;
      if (!result?.success) {
        toast.error(result?.message || 'Could not lock your account type.');
        await loadRole();
        return;
      }

      setRole(nextRole);
      toast.success(
        nextRole === 'sourcer'
          ? 'Sourcer account locked in. This account cannot switch niches.'
          : 'Property manager account locked in. This account cannot switch niches.'
      );
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not lock your account type.');
    } finally {
      setSavingRole(null);
    }
  };

  const fetchData = useCallback(async (options?: { silent?: boolean }) => {
    if (!userPhone || userPhone.trim() === '') {
      setRooms([]);
      setProperties([]);
      setLoading(false);
      return;
    }

    try {
      if (!options?.silent) setLoading(true);
      setError(null);
      const phone = phoneKey(userPhone);

      const [roomsResult, propertiesResult] = await Promise.all([
        roomsApi.getRooms(),
        propertiesApi.getProperties(),
      ]);
      if (roomsResult.error) throw roomsResult.error;
      if (propertiesResult.error) throw propertiesResult.error;

      const ownedRooms = (roomsResult.data || []).filter(
        (room) => phoneKey(room.user_phone || '') === phone
      );
      const ownedProperties = (propertiesResult.data || []).filter(
        (property) => phoneKey(property.user_phone || '') === phone
      );

      setRooms(ownedRooms.slice().sort((a, b) => (a.position ?? 0) - (b.position ?? 0)));
      setProperties(ownedProperties);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load your properties');
    } finally {
      setLoading(false);
    }
  }, [userPhone]);

  useEffect(() => {
    if (!roleLoading && role) {
      fetchData();
    }
  }, [roleLoading, role, fetchData]);

  const sourcedRooms = useMemo(
    () => rooms.filter((room) => room.listing_source === 'hustler'),
    [rooms]
  );

  const ownerRooms = useMemo(
    () => rooms.filter((room) => room.listing_source !== 'hustler'),
    [rooms]
  );

  const standaloneRooms = useMemo(
    () => ownerRooms.filter((room) => !room.property_id),
    [ownerRooms]
  );

  const propertyRooms = useMemo(
    () =>
      ownerRooms.filter(
        (room) => room.property_id && properties.some((property) => property.id === room.property_id)
      ),
    [ownerRooms, properties]
  );

  const isSourcer = role === 'sourcer';

  const counts = useMemo(() => {
    if (isSourcer) {
      return {
        properties: 0,
        live: sourcedRooms.filter((room) => room.verification && room.status === 'vacant').length,
        occupied: sourcedRooms.filter((room) => room.status !== 'vacant').length,
        pending: sourcedRooms.filter((room) => !room.verification).length,
        totalRooms: sourcedRooms.length,
      };
    }

    const pendingRooms = propertyRooms.filter((room) => !room.verification).length;
    const pendingProperties = properties.filter(
      (property) => !property.verification || property.pending_review
    ).length;

    return {
      properties: properties.length,
      live: propertyRooms.filter((room) => room.verification && room.status === 'vacant').length,
      occupied: propertyRooms.filter((room) => room.status === 'occupied').length,
      pending: pendingRooms + pendingProperties,
      totalRooms: propertyRooms.length,
    };
  }, [isSourcer, sourcedRooms, propertyRooms, properties]);

  const hasScheduledRelists = useMemo(() => rooms.some(isRoomScheduledRelist), [rooms]);

  // Keep countdowns fresh while any approved room is waiting to re-list.
  useEffect(() => {
    if (!hasScheduledRelists) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, [hasScheduledRelists]);

  const dueRelists = useMemo(() => countDueRelists(rooms, now), [rooms, now]);

  useEffect(() => {
    if (dueRelists === 0) return;
    // pg_cron promotes due re-lists every minute; refresh quietly until it does.
    const timer = window.setTimeout(() => {
      fetchData({ silent: true });
    }, 15000);
    return () => window.clearTimeout(timer);
  }, [dueRelists, now, rooms, fetchData]);

  const propertyCards = useMemo(
    () =>
      properties.map((property) => {
        const roomsHere = rooms.filter((room) => room.property_id === property.id);
        return {
          property,
          rooms: roomsHere,
          status: getPropertyStatus(property, roomsHere),
          stats: getPropertyRoomStats(roomsHere),
          pendingSummary: getPropertyPendingSummary(property),
          coverImage: getPropertyCoverImage(property, roomsHere),
          nextRelistAt: getNextRelistTimestamp(roomsHere),
        };
      }),
    [properties, rooms]
  );

  const selectedPropertyRooms = useMemo(
    () => (selectedProperty ? rooms.filter((room) => room.property_id === selectedProperty.id) : []),
    [rooms, selectedProperty]
  );

  const selectedPropertyStats = useMemo(
    () => getPropertyRoomStats(selectedPropertyRooms),
    [selectedPropertyRooms]
  );

  const selectedPropertyPending = useMemo(
    () => (selectedProperty ? getPropertyPendingSummary(selectedProperty) : null),
    [selectedProperty]
  );

  const selectedPropertyNextRelist = useMemo(
    () => getNextRelistTimestamp(selectedPropertyRooms),
    [selectedPropertyRooms]
  );

  const propertyUrl = (property: Property) =>
    siteUrl(`/property/${encodeURIComponent(property.public_slug)}`);

  const roomUrl = (room: Room) =>
    room.room_id ? siteUrl(`/room/${encodeURIComponent(room.room_id)}`) : '';

  const hustlerUrl = username ? siteUrl(`/u/${encodeURIComponent(username)}`) : '';
  const managerUrl = username ? siteUrl(`/manager/${encodeURIComponent(username)}`) : '';

  const copyLink = async (url: string) => {
    const copied = await copyToClipboard(url);
    if (copied) toast.success('Link copied.');
    else window.prompt('Copy this link:', url);
  };

  const shareUrl = async (payload: { title: string; text: string; url: string }) => {
    const result = await shareLink(payload);
    if (result === 'shared') toast.success('Shared.');
    else if (result === 'copied') toast.success('Link copied to clipboard.');
    else if (result === 'unavailable') {
      toast.error('Could not share this link. Copy it from the address bar instead.');
    }
  };

  const shareProperty = (property: Property) =>
    shareUrl({
      title: `${property.name} | HomeRentin`,
      text: `View ${property.name} in ${property.location || 'Kisii'} on HomeRentin.`,
      url: propertyUrl(property),
    });

  const shareRoom = (room: Room) =>
    shareUrl({
      title: `${room.title} — KES ${room.price.toLocaleString()} | HomeRentin`,
      text: `View ${room.title} in ${room.location || 'Kisii'} on HomeRentin.`,
      url: roomUrl(room),
    });

  const updateStatus = async (room: Room, status: Room['status']) => {
    setUpdatingId(room.id);
    try {
      // Taking an approved room off the site is immediate. Returning an
      // approved room as vacant schedules it 90-120 minutes out (the RPC keeps
      // it hidden and returns go_live_at). Unapproved rooms only go live after
      // admin approval.
      const { data: updated, error: updateError } = await roomsApi.setRoomStatus(room.id, status);
      if (updateError) throw updateError;
      setRooms((prev) =>
        prev.map((item) =>
          item.id === room.id
            ? updated
              ? { ...item, ...updated }
              : { ...item, status, go_live_at: null }
            : item
        )
      );
      setNow(Date.now());

      if (status === 'vacant') {
        if (!room.verification) {
          toast.success('Marked available. It goes live immediately once an admin approves it.');
        } else if (updated && isRoomScheduledRelist(updated)) {
          toast.success(
            `Room scheduled to return to the site — ${formatRelistCountdown(updated.go_live_at)}.`
          );
        } else {
          toast.success('Room is live and visible to renters.');
        }
      } else {
        toast.success('Room taken off the site immediately.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update the room');
    } finally {
      setUpdatingId(null);
    }
  };

  // Cancel a scheduled re-list without changing the room's hidden status.
  const cancelRelist = async (room: Room) => {
    setUpdatingId(room.id);
    try {
      const { data: updated, error: updateError } = await roomsApi.setRoomStatus(room.id, room.status);
      if (updateError) throw updateError;
      setRooms((prev) =>
        prev.map((item) =>
          item.id === room.id ? { ...item, ...(updated ?? { go_live_at: null }) } : item
        )
      );
      setNow(Date.now());
      toast.success('Scheduled re-list cancelled. The room stays hidden.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not cancel the re-list');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeleteRoom = async (room: Room) => {
    if (!window.confirm(`Delete "${room.title}"? This cannot be undone.`)) return;
    setDeletingId(room.id);
    try {
      const { error: deleteError } = await roomsApi.deleteRoom(room.id);
      if (deleteError) throw deleteError;
      setRooms((prev) => prev.filter((item) => item.id !== room.id));
      toast.success('Room deleted.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete the room');
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeleteProperty = async (property: Property) => {
    if (!window.confirm(`Delete the property "${property.name}"? Its rooms will become independent listings.`)) return;
    try {
      const { error: deleteError } = await propertiesApi.deleteProperty(property.id);
      if (deleteError) throw deleteError;
      setSelectedProperty(null);
      await fetchData();
      toast.success('Property deleted.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete the property');
    }
  };

  const handlePropertySaved = async () => {
    const wasApproved = Boolean(editingProperty?.verification);
    setPropertyFormOpen(false);
    setEditingProperty(null);
    setSelectedProperty(null);
    await fetchData();
    toast.success(
      wasApproved
        ? 'Edits saved for admin review. Your live property page stays on the approved version until each part is accepted.'
        : 'Property submitted. An admin will review the property page before it goes live.'
    );
  };

  const handleRoomSaved = async (message: string) => {
    setStandaloneRoomOpen(false);
    setPropertyRoomFormId(null);
    await fetchData();
    toast.success(message);
  };

  const handleAttachRoom = async (room: Room) => {
    if (!selectedProperty) return;
    try {
      const { error: attachError } = await roomsApi.updateRoom(room.id, {
        property_id: selectedProperty.id,
        listing_source: 'landlord',
      });
      if (attachError) throw attachError;
      setAttachOpen(false);
      await fetchData();
      toast.success(`"${room.title}" added to ${selectedProperty.name}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not attach the room');
    }
  };

  const renderRoomCard = (room: Room) => {
    const isUpdating = updatingId === room.id;
    const isDeleting = deletingId === room.id;
    const relistState = getRoomRelistState(room);
    const isLive = relistState === 'live';
    const isPendingApproval = relistState === 'pending-approval';
    const isScheduled = relistState === 'scheduled';

    return (
      <article key={room.id} className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
        <div className="flex gap-3 p-3">
          <RoomImage
            src={room.images?.[0] || null}
            alt={room.title}
            containerClassName="h-24 w-24 shrink-0 rounded-xl"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="truncate font-semibold text-gray-900">{room.title}</h3>
                <p className="mt-0.5 flex items-center gap-1 text-[11px] text-gray-500">
                  <MapPin className="h-3 w-3 shrink-0" />
                  <span className="truncate">
                    Room {room.room_id || '—'} · {room.location || 'Kisii'}
                  </span>
                </p>
              </div>
              {isLive ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-green-200 bg-green-50 px-2 py-0.5 text-[11px] font-semibold text-green-700">
                  <Eye className="h-3 w-3" />
                  Live
                </span>
              ) : isPendingApproval ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                  <Clock3 className="h-3 w-3" />
                  Pending
                </span>
              ) : isScheduled ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
                  <CalendarClock className="h-3 w-3" />
                  Re-list scheduled
                </span>
              ) : (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-gray-200 bg-gray-50 px-2 py-0.5 text-[11px] font-semibold text-gray-600">
                  <EyeOff className="h-3 w-3" />
                  Hidden
                </span>
              )}
            </div>

            <p className="mt-1 font-bold text-kisu-green">
              KES {room.price.toLocaleString()}
              <span className="text-[11px] font-normal text-gray-500">
                /{room.payment_type === 'monthly' ? 'month' : room.payment_type}
              </span>
            </p>

            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusStyles[room.status] || statusStyles.pending}`}>
                {statusLabels[room.status] || room.status}
              </span>
              {room.listing_source === 'hustler' && (
                <span className="rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-[11px] font-semibold text-purple-700">
                  Sourced listing
                </span>
              )}
              {room.verification ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-500">
                  <BadgeCheck className="h-3.5 w-3.5 text-kisu-green" />
                  Approved
                </span>
              ) : (
                <span className="text-[11px] text-amber-600">Awaiting review</span>
              )}
            </div>

            {isScheduled && (
              <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-lg bg-sky-50 px-2.5 py-1.5 text-[11px] font-medium text-sky-800">
                <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                <span>{formatRelistCountdown(room.go_live_at, now)}</span>
                {formatRelistClock(room.go_live_at) && (
                  <span className="font-normal text-sky-700">
                    · around {formatRelistClock(room.go_live_at)}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 px-3 py-2.5">
          {isLive ? (
            <Button size="sm" variant="outline" disabled={isUpdating} onClick={() => updateStatus(room, 'occupied')} className="border-gray-200 text-gray-700">
              {isUpdating ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <EyeOff className="mr-1 h-3.5 w-3.5" />}
              Mark unavailable
            </Button>
          ) : isScheduled ? (
            <Button
              size="sm"
              variant="outline"
              disabled={isUpdating}
              onClick={() => cancelRelist(room)}
              className="border-sky-200 text-sky-800 hover:bg-sky-50"
              title="Cancel the scheduled re-list and keep this room hidden."
            >
              {isUpdating ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <CalendarClock className="mr-1 h-3.5 w-3.5" />}
              Cancel re-list
            </Button>
          ) : (
            <Button
              size="sm"
              disabled={isUpdating}
              onClick={() => updateStatus(room, 'vacant')}
              className="bg-kisu-green text-white hover:bg-kisu-green-dark"
              title={
                isPendingApproval
                  ? 'Set this now; the room goes live immediately after admin approval.'
                  : 'Approved rooms return to the site 90–120 minutes after being marked available.'
              }
            >
              {isUpdating ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="mr-1 h-3.5 w-3.5" />}
              Mark available
            </Button>
          )}

          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setEditingRoom(room);
            }}
            className="border-gray-200 text-gray-700"
          >
            <Pencil className="mr-1 h-3.5 w-3.5" />
            Edit
          </Button>

          {isLive && room.room_id && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => shareRoom(room)}
                className="border-gray-200 text-gray-700"
              >
                <Share2 className="mr-1 h-3.5 w-3.5" />
                Share
              </Button>
              <Link
                to={`/room/${encodeURIComponent(room.room_id)}`}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-gray-200 px-3 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50"
              >
                <Eye className="h-3.5 w-3.5" />
                View
              </Link>
            </>
          )}

          <Button
            size="icon"
            variant="ghost"
            disabled={isDeleting}
            onClick={() => handleDeleteRoom(room)}
            className="ml-auto h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700"
            aria-label={`Delete ${room.title}`}
          >
            {isDeleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          </Button>
        </div>
      </article>
    );
  };

  if (roleLoading) {
    return (
      <div className="min-h-screen bg-gray-50 pb-28">
        <div className="bg-kisu-green px-4 pb-6 pt-5 text-white">
          <div className="mx-auto max-w-3xl">
            <div className="flex items-center gap-2 text-sm font-medium text-white/80">
              <UserCog className="h-4 w-4" />
              HomeRentin Manager
            </div>
            <h1 className="mt-2 text-2xl font-bold">Loading your workspace…</h1>
          </div>
        </div>
        <div className="mx-auto mt-5 flex max-w-3xl justify-center px-4 py-10">
          <Loader2 className="h-6 w-6 animate-spin text-kisu-green" aria-label="Loading account type" />
        </div>
      </div>
    );
  }

  if (roleError) {
    return (
      <div className="min-h-screen bg-gray-50 pb-28">
        <div className="bg-kisu-green px-4 pb-6 pt-5 text-white">
          <div className="mx-auto max-w-3xl">
            <div className="flex items-center gap-2 text-sm font-medium text-white/80">
              <UserCog className="h-4 w-4" />
              HomeRentin Manager
            </div>
            <h1 className="mt-2 text-2xl font-bold">We couldn't open your workspace</h1>
          </div>
        </div>
        <div className="mx-auto mt-5 max-w-3xl px-4">
          <div className="rounded-2xl border border-red-100 bg-red-50 p-4 text-sm text-red-700">
            {roleError}{' '}
            <button type="button" onClick={loadRole} className="font-semibold underline">
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!role) {
    return (
      <div className="min-h-screen bg-gray-50 pb-28">
        <div className="bg-kisu-green px-4 pb-6 pt-8 text-white">
          <div className="mx-auto max-w-3xl">
            <div className="flex items-center gap-2 text-sm font-medium text-white/80">
              <UserCog className="h-4 w-4" />
              Welcome to the HomeRentin Manager
            </div>
            <h1 className="mt-3 max-w-xl text-3xl font-bold leading-tight sm:text-4xl">
              Did you know you can earn with us?
            </h1>
            <p className="mt-2 max-w-lg text-sm text-white/85 sm:text-base">
              Choose how you want to use HomeRentin. This is a permanent choice — your account is
              locked into one niche and cannot switch later.
            </p>
          </div>
        </div>

        <div className="mx-auto mt-5 max-w-3xl space-y-3 px-4">
          <button
            type="button"
            disabled={savingRole !== null}
            aria-busy={savingRole === 'sourcer'}
            onClick={() => chooseRole('sourcer')}
            className="group flex w-full items-start gap-4 rounded-2xl border border-purple-100 bg-white p-4 text-left shadow-sm transition-colors hover:border-purple-200 hover:bg-purple-50/40 disabled:cursor-wait disabled:opacity-70 sm:p-5"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-purple-100 text-sm font-bold text-purple-700">
              1
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-bold text-gray-900 sm:text-lg">
                Continue to earn with HomeRentin rental commissions
              </span>
              <span className="mt-1 block text-sm text-gray-600">
                Source rooms for landlords and earn <b>KES 50</b> when a room you listed is rented.
                You also get your own shareable sourced-listings page.
              </span>
              <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-purple-700">
                {savingRole === 'sourcer' ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Locking in sourcer account…
                  </>
                ) : (
                  <>
                    Enter as a sourcer
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </>
                )}
              </span>
            </span>
            <span className="hidden rounded-xl bg-purple-50 p-2 text-purple-700 sm:block">
              <Users className="h-6 w-6" />
            </span>
          </button>

          <button
            type="button"
            disabled={savingRole !== null}
            aria-busy={savingRole === 'owner'}
            onClick={() => chooseRole('owner')}
            className="group flex w-full items-start gap-4 rounded-2xl border border-green-100 bg-white p-4 text-left shadow-sm transition-colors hover:border-green-200 hover:bg-green-50/40 disabled:cursor-wait disabled:opacity-70 sm:p-5"
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-green-100 text-sm font-bold text-green-700">
              2
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-bold text-gray-900 sm:text-lg">
                I own or manage a property
              </span>
              <span className="mt-1 block text-sm text-gray-600">
                Create a property page with shared rules and facilities, add rooms inside each
                property, mark vacancies, and share your own property collection link.
              </span>
              <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-kisu-green">
                {savingRole === 'owner' ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Locking in property manager account…
                  </>
                ) : (
                  <>
                    Enter as a property manager
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </>
                )}
              </span>
            </span>
            <span className="hidden rounded-xl bg-green-50 p-2 text-kisu-green sm:block">
              <Building2 className="h-6 w-6" />
            </span>
          </button>

          <p className="px-2 pb-4 pt-1 text-center text-xs leading-relaxed text-gray-500">
            Your choice is permanent and linked to this account and device. A sourcer account can
            never become a property owner, and a property owner account can never become a
            sourcer. One HomeRentin account per device.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 pb-28">
      <div className="bg-kisu-green px-4 pb-6 pt-5 text-white">
        <div className="mx-auto max-w-5xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-medium text-white/80">
              {isSourcer ? <Users className="h-4 w-4" /> : <Building2 className="h-4 w-4" />}
              {isSourcer ? 'Sourcer dashboard' : 'Property manager dashboard'}
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/25 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white/90">
              <Lock className="h-3 w-3" />
              {isSourcer ? 'Sourcer account' : 'Property manager account'}
            </span>
          </div>
          <h1 className="mt-2 text-2xl font-bold">
            {isSourcer ? 'Earn with HomeRentin' : 'Manage your properties'}
          </h1>
          <p className="mt-1 max-w-lg text-sm text-white/85">
            {isSourcer
              ? 'List rooms for landlords, keep your sourced listings live, and share your personal page. You earn KES 50 when a sourced room is rented.'
              : 'Create property pages with shared rules and facilities, add rooms inside each property, and control exactly what renters see.'}
          </p>
        </div>
      </div>

      <div className="mx-auto mt-5 max-w-5xl px-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(isSourcer
            ? [
                { label: 'Sourced rooms', value: counts.totalRooms, icon: Users },
                { label: 'Available', value: counts.live, icon: Eye },
                { label: 'Unavailable / hidden', value: counts.occupied, icon: EyeOff },
                { label: 'Pending', value: counts.pending, icon: Clock3 },
              ]
            : [
                { label: 'Properties', value: counts.properties, icon: Building2 },
                { label: 'Rooms in properties', value: counts.totalRooms, icon: Home },
                { label: 'Available', value: counts.live, icon: Eye },
                { label: 'Pending', value: counts.pending, icon: Clock3 },
              ]
          ).map((stat) => (
            <div key={stat.label} className="rounded-2xl border border-gray-100 bg-white p-3 shadow-sm">
              <stat.icon className="h-4 w-4 text-kisu-green" />
              <p className="mt-2 text-2xl font-bold leading-none text-gray-900">{stat.value}</p>
              <p className="mt-1 text-[11px] font-medium uppercase tracking-wide text-gray-500">{stat.label}</p>
            </div>
          ))}
        </div>

        {/* Property manager portfolio page (owner view only) */}
        {!isSourcer && username && (
          <div className="mt-4 rounded-2xl border border-green-100 bg-white p-4 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-green-50 p-2 text-kisu-green">
                <Building2 className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold text-gray-900">Your property manager page</h2>
                <p className="text-xs text-gray-500">
                  Share one link where renters can see all your verified properties and choose one.
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Input
                    readOnly
                    value={managerUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    className="h-8 min-w-[10rem] flex-1 text-xs"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => copyLink(managerUrl)}
                    aria-label="Copy property manager page link"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      shareUrl({
                        title: `${username}'s properties | HomeRentin`,
                        text: `Browse all properties managed by ${username} on HomeRentin.`,
                        url: managerUrl,
                      })
                    }
                  >
                    <Share2 className="mr-1 h-3.5 w-3.5" />
                    Share
                  </Button>
                  <Button size="sm" variant="outline" asChild>
                    <Link to={`/manager/${encodeURIComponent(username)}`} target="_blank" rel="noreferrer">
                      Open
                    </Link>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Properties (property-manager view only) */}
        {!isSourcer && (
          <div className="mt-4 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Rental properties</h2>
                <p className="text-xs text-gray-500 sm:text-sm">
                  Open a property to see its rooms, occupancy and share link. A property is only
                  live while it has at least one approved, available room.
                </p>
              </div>
              <Button
                onClick={() => { setEditingProperty(null); setPropertyFormOpen(true); }}
                className="shrink-0 bg-kisu-green text-white hover:bg-kisu-green-dark"
              >
                <Plus className="mr-1 h-4 w-4" />
                Add property
              </Button>
            </div>

            {loading && (
              <div className="py-8 text-center">
                <Loader2 className="mx-auto h-6 w-6 animate-spin text-kisu-green" />
              </div>
            )}

            {!loading && error && (
              <div className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-600">
                {error}{' '}
                <button type="button" onClick={() => fetchData()} className="font-semibold underline">Retry</button>
              </div>
            )}

            {!loading && !error && properties.length === 0 && (
              <div className="mt-3 rounded-xl border border-dashed border-gray-200 px-4 py-6 text-center">
                <Building2 className="mx-auto h-8 w-8 text-gray-300" />
                <p className="mt-2 text-sm font-medium text-gray-700">No property pages yet</p>
                <p className="text-xs text-gray-500">Create one if you own or manage a compound with shared facilities.</p>
              </div>
            )}

            {propertyCards.length > 0 && (
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {propertyCards.map(({ property, rooms: roomsHere, status, stats, pendingSummary, coverImage, nextRelistAt }) => (
                  <article
                    key={property.id}
                    className="flex flex-col overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm transition-shadow hover:shadow-md"
                  >
                    <div className="relative">
                      <RoomImage
                        src={coverImage}
                        alt={property.name}
                        containerClassName="aspect-[16/9] w-full bg-gray-100"
                      />
                      <div className="pointer-events-none absolute left-3 top-3">
                        <PropertyStatusBadge property={property} rooms={roomsHere} size="md" />
                      </div>
                    </div>

                    <div className="flex flex-1 flex-col p-4 sm:p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="truncate text-lg font-bold text-gray-900 sm:text-xl">
                            {property.name}
                          </h3>
                          <p className="mt-0.5 flex items-center gap-1 text-sm text-gray-500">
                            <MapPin className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{property.location || 'Kisii'}</span>
                          </p>
                        </div>
                        <span className="shrink-0 text-xs font-semibold text-gray-500">
                          {stats.total} room{stats.total === 1 ? '' : 's'}
                        </span>
                      </div>

                      {property.description && (
                        <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-gray-600">
                          {property.description}
                        </p>
                      )}

                      <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-gray-50 p-2.5 text-center">
                        <div>
                          <p className="text-lg font-bold leading-none text-green-700">{stats.live}</p>
                          <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                            Live rooms
                          </p>
                        </div>
                        <div>
                          <p className="text-lg font-bold leading-none text-gray-900">{stats.occupied}</p>
                          <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                            Unavailable
                          </p>
                        </div>
                        <div>
                          <p className="text-lg font-bold leading-none text-amber-600">{stats.pendingApproval}</p>
                          <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                            Pending
                          </p>
                        </div>
                      </div>

                      {status.status === 'offline' && (
                        <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-700">
                          <EyeOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{status.description}</span>
                        </p>
                      )}
                      {status.status === 'pending' && (
                        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
                          {status.description}
                        </p>
                      )}
                      {pendingSummary.hasAnyPendingChanges && (
                        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
                          <span className="font-semibold">Edits awaiting admin review:</span>{' '}
                          {describePropertyPendingSummary(pendingSummary)}. Each part is accepted
                          or declined separately.
                        </p>
                      )}
                      {nextRelistAt !== null && stats.scheduled > 0 && (
                        <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-sky-800">
                          <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                          {stats.scheduled} room{stats.scheduled === 1 ? '' : 's'} re-list
                          {nextRelistAt <= now
                            ? ' any minute now'
                            : ` in ${formatCountdown(nextRelistAt - now)}`}
                        </p>
                      )}

                      <div className="mt-4 grid grid-cols-2 gap-2 pt-1 sm:grid-cols-3">
                        <Button
                          variant="outline"
                          onClick={() => shareProperty(property)}
                          className="h-10 border-gray-200 px-3 text-xs text-gray-700 sm:text-sm"
                        >
                          <Share2 className="h-4 w-4" />
                          Share property
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => copyLink(propertyUrl(property))}
                          className="h-10 border-gray-200 px-3 text-xs text-gray-700 sm:text-sm"
                        >
                          <Copy className="h-4 w-4" />
                          Copy link
                        </Button>
                        <Button
                          onClick={() => setSelectedProperty(property)}
                          className="col-span-2 h-10 bg-kisu-green px-3 text-xs text-white hover:bg-kisu-green-dark sm:col-span-1 sm:text-sm"
                        >
                          <Building2 className="h-4 w-4" />
                          Manage property
                        </Button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Sourcer commission + share page */}
        {isSourcer && username && (
          <div className="mt-4 rounded-2xl border border-purple-100 bg-white p-4 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-purple-50 p-2 text-purple-700">
                <Users className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold text-gray-900">Your sourced listings page</h2>
                <p className="text-xs text-gray-500">
                  Share one link with all the rooms you sourced. It is clearly labelled as independent listings — not one compound.
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Input
                    readOnly
                    value={hustlerUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    className="h-8 min-w-[10rem] flex-1 text-xs"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => copyLink(hustlerUrl)}
                    aria-label="Copy sourced listings page link"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      shareUrl({
                        title: `${username}'s sourced rooms | HomeRentin`,
                        text: `See rooms sourced by ${username} on HomeRentin.`,
                        url: hustlerUrl,
                      })
                    }
                  >
                    <Share2 className="mr-1 h-3.5 w-3.5" />
                    Share
                  </Button>
                  <Button size="sm" variant="outline" asChild>
                    <Link to={`/u/${encodeURIComponent(username)}`} target="_blank" rel="noreferrer">
                      Open
                    </Link>
                  </Button>
                </div>
              </div>
            </div>

            <div className="mt-4 rounded-xl bg-purple-50 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-purple-700">
                Your commission
              </p>
              <p className="mt-1 text-2xl font-bold text-purple-900">
                KES 50 <span className="text-sm font-medium text-purple-700">per rented room</span>
              </p>
              <p className="mt-1 text-xs text-purple-800">
                Paid to <b>{userPhone}</b> when a tenant moves in through HomeRentin.
              </p>
            </div>
          </div>
        )}

        {/* Sourced rooms (sourcer view only) */}
        {isSourcer && (
          <div className="mt-4 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold text-gray-900">Sourced rooms</h2>
                <p className="text-xs text-gray-500">
                  Rooms you listed for landlords. Mark one unavailable when it is rented so it hides
                  from renters.
                </p>
              </div>
              <Button
                onClick={() => setCommissionOpen(true)}
                className="shrink-0 bg-kisu-green text-white hover:bg-kisu-green-dark"
              >
                <Plus className="mr-1 h-4 w-4" />
                Add sourced room
              </Button>
            </div>

            <div className="mt-3 space-y-3">
              {!loading && sourcedRooms.length === 0 && (
                <div className="rounded-xl border border-dashed border-gray-200 px-4 py-6 text-center">
                  <Users className="mx-auto h-8 w-8 text-gray-300" />
                  <p className="mt-2 text-sm font-medium text-gray-700">No sourced rooms yet</p>
                  <p className="text-xs text-gray-500">
                    Add a room you are helping a landlord fill. It will appear on your share page
                    once approved.
                  </p>
                </div>
              )}
              {sourcedRooms.map(renderRoomCard)}
            </div>
          </div>
        )}

        {/* Property managers have no standalone rooms. Existing unassigned
            rooms are attached from inside a property page. */}
        {!isSourcer && standaloneRooms.length > 0 && (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold">
              {standaloneRooms.length} room{standaloneRooms.length === 1 ? '' : 's'} not in a property
            </p>
            <p className="mt-1 text-xs text-amber-800">
              All rooms must belong to a property. Create or open a property page, then use{' '}
              <b>Attach existing room</b> to move them inside.
            </p>
          </div>
        )}
      </div>

      <Dialog open={commissionOpen} onOpenChange={setCommissionOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Earn KES 50 when your sourced room is rented</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-sm text-gray-700">
            <p>
              Add a room you are helping a landlord fill. When a tenant moves in through HomeRentin,
              we pay <b>KES 50</b> to the phone number on your account.
            </p>
            <div className="rounded-lg bg-gray-50 p-3 text-center">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">Payout phone</p>
              <p className="mt-1 font-mono text-lg">{userPhone}</p>
            </div>
            <p className="text-xs text-gray-500">
              Your listings will be clearly labelled as sourced/independent listings.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCommissionOpen(false)}>Cancel</Button>
            <Button
              onClick={() => { setCommissionOpen(false); setStandaloneRoomOpen(true); }}
              className="bg-kisu-green text-white hover:bg-kisu-green-dark"
            >
              Add sourced room
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Property detail */}
      <Dialog open={!!selectedProperty} onOpenChange={(open) => { if (!open) setSelectedProperty(null); }}>
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
          {selectedProperty && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Building2 className="h-5 w-5 text-kisu-green" />
                  {selectedProperty.name}
                </DialogTitle>
              </DialogHeader>

              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <PropertyStatusBadge
                    property={selectedProperty}
                    rooms={selectedPropertyRooms}
                    size="md"
                  />
                  <span className="text-gray-500">{selectedProperty.location || 'Kisii'}</span>
                </div>

                {!selectedProperty.verification ? (
                  <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
                    Awaiting admin approval. The property page and its rooms are not public yet.
                  </p>
                ) : selectedPropertyStats.live === 0 ? (
                  <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-700">
                    Property not live — no approved, available room right now. It goes live
                    automatically as soon as an approved room is available.
                  </p>
                ) : null}

                {selectedProperty.description && (
                  <p className="text-sm text-gray-700">{selectedProperty.description}</p>
                )}

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    { label: 'Total rooms', value: selectedPropertyStats.total },
                    { label: 'Live rooms', value: selectedPropertyStats.live },
                    { label: 'Unavailable', value: selectedPropertyStats.occupied },
                    { label: 'Pending approval', value: selectedPropertyStats.pendingApproval },
                  ].map((stat) => (
                    <div key={stat.label} className="rounded-lg bg-gray-50 p-2 text-center">
                      <p className="text-lg font-bold leading-none text-gray-900">{stat.value}</p>
                      <p className="mt-1 text-[10px] font-medium uppercase tracking-wide text-gray-500">
                        {stat.label}
                      </p>
                    </div>
                  ))}
                </div>

                {selectedPropertyPending?.hasAnyPendingChanges && (
                  <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">
                    <span className="font-semibold">Pending admin review:</span>{' '}
                    {describePropertyPendingSummary(selectedPropertyPending)}. Details, rules and
                    photos are accepted or declined separately; the live page keeps its approved
                    version until then.
                  </p>
                )}

                {selectedPropertyStats.scheduled > 0 && (
                  <p className="flex items-center gap-1.5 rounded-lg bg-sky-50 px-3 py-2 text-xs font-medium text-sky-800">
                    <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {selectedPropertyStats.scheduled} room
                      {selectedPropertyStats.scheduled === 1 ? '' : 's'} scheduled to return to the
                      site
                      {selectedPropertyNextRelist !== null &&
                        (selectedPropertyNextRelist <= now
                          ? ' — next one any minute now.'
                          : ` — next one in ${formatCountdown(selectedPropertyNextRelist - now)}.`)}
                    </span>
                  </p>
                )}

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-gray-900">Share this property page</p>
                    <span className="text-[11px] text-gray-500">/property/{selectedProperty.public_slug}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <Input readOnly value={propertyUrl(selectedProperty)} className="h-9 min-w-[10rem] flex-1 text-xs" />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => copyLink(propertyUrl(selectedProperty))}
                      aria-label="Copy property link"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => shareProperty(selectedProperty)}>
                      <Share2 className="mr-1 h-3.5 w-3.5" />
                      Share
                    </Button>
                  </div>
                  {!selectedProperty.verification ? (
                    <p className="mt-1 text-[11px] text-amber-600">The link will work after an admin approves the property page.</p>
                  ) : selectedPropertyStats.live === 0 ? (
                    <p className="mt-1 text-[11px] text-slate-600">
                      This property is not live yet. Renters opening the link see “Property not live”
                      until an approved room is available.
                    </p>
                  ) : null}
                </div>

                <div>
                  <p className="mb-2 text-sm font-semibold text-gray-900">Shared facilities</p>
                  {(selectedProperty.shared_images_pending ?? selectedProperty.shared_images ?? []).length === 0 ? (
                    <p className="text-xs text-gray-500">No shared facility photos yet.</p>
                  ) : (
                    <SharedFacilitiesGallery
                      images={selectedProperty.shared_images_pending ?? selectedProperty.shared_images ?? []}
                      aspectClassName="aspect-[16/10]"
                    />
                  )}
                </div>

                <div>
                  <p className="text-sm font-semibold text-gray-900">Rules</p>
                  <p className="mt-1 whitespace-pre-line rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
                    {selectedProperty.rules_pending ?? selectedProperty.rules ?? 'No rules added yet.'}
                  </p>
                  {selectedProperty.rules_pending != null &&
                    selectedProperty.rules_pending !== selectedProperty.rules && (
                      <p className="mt-1 text-[11px] text-amber-600">
                        Your proposed rules replace the live rules after admin approval.
                      </p>
                    )}
                </div>

                <div className="flex flex-wrap gap-2 border-t pt-3">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSelectedProperty(null);
                      setEditingProperty(selectedProperty);
                      setPropertyFormOpen(true);
                    }}
                  >
                    <Pencil className="mr-1 h-3.5 w-3.5" />
                    Edit property
                  </Button>
                  <Button
                    size="sm"
                    className="bg-kisu-green text-white hover:bg-kisu-green-dark"
                    onClick={() => {
                      setPropertyRoomFormId(selectedProperty.id);
                      setSelectedProperty(null);
                    }}
                  >
                    <Plus className="mr-1 h-3.5 w-3.5" />
                    Add room here
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setAttachOpen(true)}
                  >
                    Attach existing room
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ml-auto text-red-600"
                    onClick={() => handleDeleteProperty(selectedProperty)}
                  >
                    <Trash2 className="mr-1 h-3.5 w-3.5" />
                    Delete
                  </Button>
                </div>

                <div>
                  <p className="mb-2 text-sm font-semibold text-gray-900">Rooms in this property</p>
                  {selectedPropertyRooms.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-gray-200 px-3 py-4 text-center text-xs text-gray-500">
                      No rooms attached yet.
                    </p>
                  ) : (
                    <div className="space-y-3">{selectedPropertyRooms.map(renderRoomCard)}</div>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Attach existing standalone room */}
      <Dialog open={attachOpen} onOpenChange={setAttachOpen}>
        <DialogContent className="max-h-[80vh] max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Attach an existing room</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-gray-500">
            Pick one of your independent rooms to move it under this property. It becomes a landlord-managed room.
          </p>
          <div className="mt-2 space-y-2">
            {standaloneRooms.length === 0 ? (
              <p className="rounded-lg bg-gray-50 p-3 text-sm text-gray-600">You have no independent rooms to attach.</p>
            ) : (
              standaloneRooms.map((room) => (
                <button
                  type="button"
                  key={room.id}
                  onClick={() => handleAttachRoom(room)}
                  className="flex w-full items-center gap-3 rounded-lg border border-gray-200 p-2 text-left hover:bg-gray-50"
                >
                  <RoomImage src={room.images?.[0] || null} alt={room.title} containerClassName="h-12 w-12 shrink-0 rounded-md" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-gray-900">{room.title}</span>
                    <span className="block text-xs text-gray-500">KES {room.price.toLocaleString()} · {room.location || 'Kisii'}</span>
                  </span>
                  <Plus className="h-4 w-4 text-kisu-green" />
                </button>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Create / edit property */}
      {propertyFormOpen && (
        <PropertyFormModal
          property={editingProperty}
          isOpen
          onClose={() => { setPropertyFormOpen(false); setEditingProperty(null); }}
          onSave={handlePropertySaved}
          userPhone={userPhone}
        />
      )}

      {/* Add sourced room (sourcer view) */}
      {standaloneRoomOpen && (
        <RoomEditModal
          room={null}
          isOpen
          onClose={() => setStandaloneRoomOpen(false)}
          onSave={() => handleRoomSaved('Room submitted for review.')}
          isCreateMode
          hideVerifiedToggle
          userMode
          userPhone={userPhone}
          listingSource={isSourcer ? 'hustler' : 'landlord'}
        />
      )}

      {/* Edit independent room */}
      {editingRoom && (
        <RoomEditModal
          room={editingRoom}
          isOpen
          onClose={() => setEditingRoom(null)}
          onSave={() => {
            setEditingRoom(null);
            fetchData();
            toast.success('Room updated.');
          }}
          hideVerifiedToggle
          userMode
          userPhone={userPhone}
        />
      )}

      {/* Add room inside a property */}
      {propertyRoomFormId && (
        <RoomEditModal
          room={null}
          isOpen
          onClose={() => setPropertyRoomFormId(null)}
          onSave={() => handleRoomSaved('Room added to the property and submitted for review.')}
          isCreateMode
          hideVerifiedToggle
          userMode
          userPhone={userPhone}
          propertyId={propertyRoomFormId}
          listingSource="landlord"
        />
      )}
    </div>
  );
};

export default ManagerDashboard;
