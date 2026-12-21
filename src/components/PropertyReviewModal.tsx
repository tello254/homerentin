import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock3,
  Eye,
  ImagePlus,
  Loader2,
  Pencil,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import RoomImage from '@/components/RoomImage';
import PropertyStatusBadge from '@/components/PropertyStatusBadge';
import { propertiesApi, type Property, type Room } from '@/lib/supabase';
import {
  formatRelistClock,
  formatRelistCountdown,
  getPropertyRoomStats,
  getPropertyStatus,
  getRoomRelistState,
} from '@/lib/propertyStatus';
import {
  PROPERTY_DETAIL_FIELDS,
  acceptAddedImage,
  acceptAllDetails,
  acceptCaptionChange,
  acceptDetailField,
  acceptRemovedImage,
  declineAllDetails,
  declineCaptionChange,
  declineDetailField,
  getLivePropertyDetails,
  getPropertyPendingSummary,
  keepRemovedImage,
  resolveRulesChange,
  revokeAddedImage,
  sortRoomsPendingFirst,
  type PropertyUpdateResult,
} from '@/lib/propertyChanges';

interface PropertyReviewModalProps {
  property: Property | null;
  rooms: Room[];
  onClose: () => void;
  onPropertyChange: (property: Property) => void;
  onApproveInitial: (property: Property) => void | Promise<void>;
  onApproveRoom: (room: Room) => void | Promise<void>;
  onToggleRoomVerified: (room: Room, checked: boolean) => void | Promise<void>;
  verifiedUpdatingIds: Set<string>;
}

const roomStatusLabel = (status: string) => {
  if (status === 'vacant') return 'Available';
  if (status === 'occupied') return 'Unavailable';
  return status.charAt(0).toUpperCase() + status.slice(1);
};

const roomStatusColor = (status: string) => {
  switch (status) {
    case 'vacant':
      return 'bg-green-100 text-green-800';
    case 'occupied':
      return 'bg-red-100 text-red-800';
    case 'pending':
      return 'bg-yellow-100 text-yellow-800';
    case 'maintenance':
      return 'bg-orange-100 text-orange-800';
    default:
      return 'bg-gray-100 text-gray-800';
  }
};

const sectionClass = 'rounded-2xl border border-gray-200 bg-white p-4 shadow-sm';

const PropertyReviewModal = ({
  property,
  rooms,
  onClose,
  onPropertyChange,
  onApproveInitial,
  onApproveRoom,
  onToggleRoomVerified,
  verifiedUpdatingIds,
}: PropertyReviewModalProps) => {
  const [rulesDraft, setRulesDraft] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const propertyId = property?.id ?? null;
  const pendingRules = property?.rules_pending ?? null;
  const liveRules = property?.rules ?? '';

  useEffect(() => {
    if (!property) return;
    setRulesDraft(property.rules_pending ?? property.rules ?? '');
    setError(null);
    // Only reset when opening another property or when the pending rules
    // themselves change; image/detail actions must not wipe unsaved edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propertyId, pendingRules, liveRules]);

  const summary = useMemo(
    () =>
      property
        ? getPropertyPendingSummary(property)
        : null,
    [property]
  );

  const sortedRooms = useMemo(() => sortRoomsPendingFirst(rooms), [rooms]);
  const pendingRooms = useMemo(
    () => sortedRooms.filter((room) => !room.verification),
    [sortedRooms]
  );
  const approvedRooms = useMemo(
    () => sortedRooms.filter((room) => room.verification),
    [sortedRooms]
  );
  const stats = useMemo(() => getPropertyRoomStats(rooms), [rooms]);
  const status = useMemo(
    () => (property ? getPropertyStatus(property, rooms) : null),
    [property, rooms]
  );

  const busy = busyKey !== null;

  const applyResult = async (
    key: string,
    result: PropertyUpdateResult,
    successMessage: string
  ) => {
    if (!property || Object.keys(result.updates).length === 0) return;
    setBusyKey(key);
    setError(null);
    try {
      const { data, error: updateError } = await propertiesApi.updateProperty(
        property.id,
        result.updates
      );
      if (updateError) throw updateError;
      onPropertyChange(data as Property);
      toast.success(successMessage);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not save this review decision.';
      setError(message);
      toast.error(message);
    } finally {
      setBusyKey(null);
    }
  };

  if (!property || !summary || !status) {
    return (
      <Dialog open={false} onOpenChange={() => onClose()}>
        <DialogContent className="hidden" />
      </Dialog>
    );
  }

  const liveDetails = getLivePropertyDetails(property);
  const rulesChange = summary.rulesChange;
  const imageChanges = summary.imageChanges;
  const initialApproval = summary.requiresInitialApproval;
  const rulesEdited = Boolean(rulesChange) && rulesDraft !== rulesChange?.proposed;

  const renderRoomRow = (room: Room) => {
    const pending = !room.verification;
    const relistState = getRoomRelistState(room);
    return (
      <div
        key={room.id}
        className={`flex items-start gap-3 rounded-xl border p-3 ${
          pending ? 'border-amber-200 bg-amber-50/50' : 'border-gray-100 bg-white'
        }`}
      >
        <RoomImage
          src={room.images?.[0] || null}
          alt={room.title}
          containerClassName="h-14 w-16 shrink-0 rounded-md"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-gray-900">{room.title}</p>
          <p className="truncate text-[11px] text-gray-500">
            ID {room.room_id} · {room.room_type} · {roomStatusLabel(room.status)} · KES{' '}
            {room.price.toLocaleString()}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            <Badge className={roomStatusColor(room.status)}>
              {roomStatusLabel(room.status)}
            </Badge>
            <Badge
              className={
                room.verification
                  ? 'bg-blue-100 text-blue-800'
                  : 'bg-amber-100 text-amber-800'
              }
            >
              {room.verification ? 'Approved' : 'Pending approval'}
            </Badge>
            {relistState === 'scheduled' && (
              <Badge
                className="bg-sky-100 text-sky-800"
                title={formatRelistCountdown(room.go_live_at)}
              >
                Re-lists
                {formatRelistClock(room.go_live_at)
                  ? ` around ${formatRelistClock(room.go_live_at)}`
                  : ' soon'}
              </Badge>
            )}
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <label
            className="flex cursor-pointer items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-900"
            title="Manually add or remove the premium Verified badge. This does not change approval or public visibility."
          >
            <input
              type="checkbox"
              checked={Boolean(room.is_verified)}
              disabled={verifiedUpdatingIds.has(room.id)}
              onChange={(event) =>
                void onToggleRoomVerified(room, event.target.checked)
              }
              aria-label={`Verified badge for ${room.title}`}
              className="h-4 w-4 shrink-0 cursor-pointer accent-emerald-600 disabled:cursor-wait"
            />
            Verified
          </label>
          {pending && (
            <Button
              size="sm"
              className="h-7 shrink-0 bg-green-600 px-2 text-xs text-white hover:bg-green-700"
              onClick={() => void onApproveRoom(room)}
            >
              Approve room
            </Button>
          )}
        </div>
      </div>
    );
  };

  return (
    <Dialog
      open={Boolean(property)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] max-w-4xl overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2 pr-8">
            <span className="truncate">{property.name}</span>
            {busy && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-gray-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Saving…
              </span>
            )}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}

          <div className="text-sm text-gray-600">
            <div className="flex flex-wrap items-center gap-2">
              <PropertyStatusBadge property={property} rooms={rooms} size="md" />
              <span>{property.location || 'Kisii'}</span>
            </div>
            <p className="mt-1 font-mono text-xs">{property.user_phone}</p>
            <p className="mt-1 text-xs">
              {status.status === 'pending'
                ? 'New property page awaiting approval'
                : status.status === 'offline'
                  ? 'Approved property, but not live while it has no available approved room'
                  : 'Live property page'}
              {status.hasPendingEdits ? ' — edits waiting for part-by-part review' : ''}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: 'Rooms', value: stats.total },
              { label: 'Live rooms', value: stats.live },
              { label: 'Unavailable', value: stats.occupied },
              { label: 'Pending rooms', value: stats.pendingApproval },
            ].map((item) => (
              <div key={item.label} className="rounded-lg bg-gray-50 p-2 text-center">
                <p className="text-lg font-bold leading-none text-gray-900">{item.value}</p>
                <p className="mt-1 text-[10px] font-medium uppercase tracking-wide text-gray-500">
                  {item.label}
                </p>
              </div>
            ))}
          </div>

          {stats.scheduled > 0 && (
            <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs font-medium text-sky-800">
              {stats.scheduled} room{stats.scheduled === 1 ? '' : 's'} scheduled to re-list
              automatically (90–120 minutes after being marked available).
            </p>
          )}

          {initialApproval ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
              New property page. Review the initial details, rules, photos and rooms, then approve
              the page. Its public page goes live once at least one approved room is available.
            </p>
          ) : summary.hasAnyPendingChanges ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <p className="font-semibold">Pending edits — resolve each part independently:</p>
              <p className="mt-0.5">
                {summary.counts.details > 0
                  ? `${summary.counts.details} detail change${summary.counts.details === 1 ? '' : 's'}`
                  : ''}
                {summary.counts.details > 0 && (summary.counts.rules > 0 || summary.counts.images > 0)
                  ? ' · '
                  : ''}
                {summary.counts.rules > 0 ? 'Rules changed' : ''}
                {summary.counts.rules > 0 && summary.counts.images > 0 ? ' · ' : ''}
                {summary.counts.images > 0
                  ? `${summary.counts.addedImages} added, ${summary.counts.removedImages} removed, ${summary.counts.captionChanges} caption change${summary.counts.captionChanges === 1 ? '' : 's'}`
                  : ''}
              </p>
            </div>
          ) : (
            <p className="flex items-center gap-1.5 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-xs font-medium text-green-800">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              No pending edits. The live page matches everything reviewed.
            </p>
          )}

          {/* Details part */}
          <section className={sectionClass}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Pencil className="h-4 w-4 text-gray-500" />
                <h3 className="text-sm font-semibold text-gray-900">Details</h3>
                {initialApproval ? (
                  <Badge className="bg-amber-100 text-amber-800">Initial submission</Badge>
                ) : summary.counts.details > 0 ? (
                  <Badge className="bg-amber-100 text-amber-800">
                    {summary.counts.details} pending
                  </Badge>
                ) : (
                  <Badge variant="outline" className="border-green-200 bg-green-50 text-green-700">
                    Up to date
                  </Badge>
                )}
              </div>
              {!initialApproval && summary.counts.details > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void applyResult(
                        'details-all-decline',
                        declineAllDetails(property),
                        'All pending detail changes declined.'
                      )
                    }
                  >
                    Decline all
                  </Button>
                  <Button
                    size="sm"
                    disabled={busy}
                    className="bg-green-600 text-white hover:bg-green-700"
                    onClick={() =>
                      void applyResult(
                        'details-all-accept',
                        acceptAllDetails(property),
                        'All detail changes accepted and now live.'
                      )
                    }
                  >
                    Accept all details
                  </Button>
                </div>
              )}
            </div>

            {initialApproval ? (
              <dl className="mt-3 grid gap-2 sm:grid-cols-2">
                {PROPERTY_DETAIL_FIELDS.map((definition) => (
                  <div
                    key={definition.field}
                    className={`rounded-lg border border-gray-100 bg-gray-50 p-2.5 ${
                      definition.multiline ? 'sm:col-span-2' : ''
                    }`}
                  >
                    <dt className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                      {definition.label}
                    </dt>
                    <dd
                      className={`mt-1 break-words text-sm text-gray-800 ${
                        definition.multiline ? 'whitespace-pre-line' : ''
                      }`}
                    >
                      {liveDetails[definition.field] || (
                        <span className="italic text-gray-400">(empty)</span>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : summary.detailChanges.length > 0 ? (
              <div className="mt-3 space-y-3">
                {summary.detailChanges.map((change) => (
                  <div key={change.field} className="rounded-xl border border-gray-200 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-gray-900">{change.label}</p>
                      <div className="flex gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          className="h-7 border-red-200 px-2 text-xs text-red-700 hover:bg-red-50"
                          onClick={() =>
                            void applyResult(
                              `detail-decline-${change.field}`,
                              declineDetailField(property, change.field),
                              `${change.label} change declined.`
                            )
                          }
                        >
                          Decline
                        </Button>
                        <Button
                          size="sm"
                          disabled={busy}
                          className="h-7 bg-green-600 px-2 text-xs text-white hover:bg-green-700"
                          onClick={() =>
                            void applyResult(
                              `detail-accept-${change.field}`,
                              acceptDetailField(property, change.field),
                              `${change.label} accepted and now live.`
                            )
                          }
                        >
                          Accept
                        </Button>
                      </div>
                    </div>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <div className="rounded-lg border border-red-200 bg-red-50 p-2.5">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-red-700">
                          Previous (live)
                        </p>
                        <p
                          className={`mt-1 break-words text-sm text-red-900 ${
                            change.multiline ? 'whitespace-pre-line' : ''
                          }`}
                        >
                          {change.previous || (
                            <span className="italic text-red-500">(empty)</span>
                          )}
                        </p>
                      </div>
                      <div className="rounded-lg border border-green-200 bg-green-50 p-2.5">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-green-700">
                          Proposed
                        </p>
                        <p
                          className={`mt-1 break-words text-sm text-green-900 ${
                            change.multiline ? 'whitespace-pre-line' : ''
                          }`}
                        >
                          {change.proposed || (
                            <span className="italic text-green-600">(empty)</span>
                          )}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <>
                <p className="mt-2 text-xs text-gray-500">No pending detail changes.</p>
                <details className="mt-2 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-xs text-gray-600">
                  <summary className="cursor-pointer font-medium text-gray-700">
                    View live details
                  </summary>
                  <dl className="mt-2 grid gap-2 sm:grid-cols-2">
                    {PROPERTY_DETAIL_FIELDS.map((definition) => (
                      <div
                        key={definition.field}
                        className={definition.multiline ? 'sm:col-span-2' : ''}
                      >
                        <dt className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                          {definition.label}
                        </dt>
                        <dd
                          className={`mt-0.5 break-words text-gray-800 ${
                            definition.multiline ? 'whitespace-pre-line' : ''
                          }`}
                        >
                          {liveDetails[definition.field] || (
                            <span className="italic text-gray-400">(empty)</span>
                          )}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </details>
              </>
            )}
          </section>

          {/* Rules part */}
          <section className={sectionClass}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-gray-500" />
                <h3 className="text-sm font-semibold text-gray-900">Rules</h3>
                {rulesChange ? (
                  <Badge className="bg-amber-100 text-amber-800">Pending review</Badge>
                ) : (
                  <Badge variant="outline" className="border-green-200 bg-green-50 text-green-700">
                    Up to date
                  </Badge>
                )}
              </div>
              {rulesChange && (
                <span className="text-[11px] text-gray-500">
                  Edit the proposed rules below before accepting if needed.
                </span>
              )}
            </div>

            {rulesChange ? (
              <>
                <div className="mt-3 grid gap-2 lg:grid-cols-2">
                  <div className="rounded-lg border border-red-200 bg-red-50 p-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-red-700">
                      Previous rules (live)
                    </p>
                    <div className="mt-1 min-h-[110px] whitespace-pre-line break-words text-sm text-red-900">
                      {rulesChange.previous || (
                        <span className="italic text-red-500">(No rules on live page)</span>
                      )}
                    </div>
                  </div>
                  <div className="rounded-lg border border-green-200 bg-green-50 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="admin-proposed-rules"
                        className="text-[10px] font-semibold uppercase tracking-wide text-green-700"
                      >
                        Proposed rules (editable)
                      </label>
                      {rulesEdited && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                          Edited by admin
                        </span>
                      )}
                    </div>
                    <Textarea
                      id="admin-proposed-rules"
                      value={rulesDraft}
                      onChange={(event) => setRulesDraft(event.target.value)}
                      disabled={busy}
                      className="mt-1 min-h-[110px] resize-y border-green-300 bg-white text-sm text-green-950 focus-visible:ring-green-500"
                    />
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    className="border-red-200 text-red-700 hover:bg-red-50"
                    onClick={() =>
                      void applyResult(
                        'rules-decline',
                        resolveRulesChange(property, 'decline'),
                        'Rule changes declined. Live rules kept.'
                      )
                    }
                  >
                    Decline rules
                  </Button>
                  <Button
                    size="sm"
                    disabled={busy}
                    className="bg-green-600 text-white hover:bg-green-700"
                    onClick={() =>
                      void applyResult(
                        'rules-accept',
                        resolveRulesChange(property, 'accept', rulesDraft),
                        rulesEdited
                          ? 'Edited rules accepted and now live.'
                          : 'Rules accepted and now live.'
                      )
                    }
                  >
                    <Check className="mr-1 h-3.5 w-3.5" />
                    Accept rules
                  </Button>
                </div>
              </>
            ) : (
              <div className="mt-2 whitespace-pre-line break-words rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
                {property.rules || (
                  <span className="italic text-gray-400">No rules on the live page.</span>
                )}
              </div>
            )}
          </section>

          {/* Images part */}
          <section className={sectionClass}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <ImagePlus className="h-4 w-4 text-gray-500" />
                <h3 className="text-sm font-semibold text-gray-900">Shared facility photos</h3>
                {imageChanges.hasChanges ? (
                  <Badge className="bg-amber-100 text-amber-800">
                    {imageChanges.count} pending photo change
                    {imageChanges.count === 1 ? '' : 's'}
                  </Badge>
                ) : (
                  <Badge variant="outline" className="border-green-200 bg-green-50 text-green-700">
                    Up to date
                  </Badge>
                )}
              </div>
              <span className="text-[11px] text-gray-500">
                Live: {imageChanges.liveCount} · Proposed: {imageChanges.proposedCount}
              </span>
            </div>

            {imageChanges.hasChanges ? (
              <div className="mt-3 space-y-4">
                {imageChanges.added.length > 0 && (
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-green-700">
                      <ImagePlus className="h-3.5 w-3.5" />
                      Added photos ({imageChanges.added.length}) — shown in green
                    </p>
                    <div className="mt-2 grid gap-3 sm:grid-cols-2">
                      {imageChanges.added.map(({ image, index }) => (
                        <figure
                          key={`added-${image.url}-${index}`}
                          className="overflow-hidden rounded-xl border-2 border-green-300 bg-green-50/50"
                        >
                          <a
                            href={image.url}
                            target="_blank"
                            rel="noreferrer"
                            className="block aspect-[4/3] bg-gray-100"
                            title="Open full-size photo"
                          >
                            <img
                              src={image.url}
                              alt={image.caption || 'Added shared facility'}
                              className="h-full w-full object-cover"
                            />
                          </a>
                          <figcaption className="space-y-2 p-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-green-800">
                                New photo
                              </span>
                              <span className="truncate text-[11px] text-gray-600">
                                {image.caption?.trim() || 'No caption'}
                              </span>
                            </div>
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                className="flex-1 border-red-200 text-red-700 hover:bg-red-50"
                                onClick={() =>
                                  void applyResult(
                                    `image-revoke-${image.url}`,
                                    revokeAddedImage(property, image.url),
                                    'Added photo revoked.'
                                  )
                                }
                              >
                                Revoke
                              </Button>
                              <Button
                                size="sm"
                                disabled={busy}
                                className="flex-1 bg-green-600 text-white hover:bg-green-700"
                                onClick={() =>
                                  void applyResult(
                                    `image-accept-${image.url}`,
                                    acceptAddedImage(property, image.url),
                                    'Photo accepted and added to the live page.'
                                  )
                                }
                              >
                                <Check className="mr-1 h-3.5 w-3.5" />
                                Accept photo
                              </Button>
                            </div>
                          </figcaption>
                        </figure>
                      ))}
                    </div>
                  </div>
                )}

                {imageChanges.removed.length > 0 && (
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-red-700">
                      <Trash2 className="h-3.5 w-3.5" />
                      Removed photos ({imageChanges.removed.length}) — old live image shown clearly
                    </p>
                    <div className="mt-2 grid gap-3 sm:grid-cols-2">
                      {imageChanges.removed.map(({ image, index }) => (
                        <figure
                          key={`removed-${image.url}-${index}`}
                          className="overflow-hidden rounded-xl border-2 border-red-300 bg-red-50/50"
                        >
                          <a
                            href={image.url}
                            target="_blank"
                            rel="noreferrer"
                            className="block aspect-[4/3] bg-gray-100"
                            title="Open full-size photo"
                          >
                            <img
                              src={image.url}
                              alt={image.caption || 'Removed shared facility'}
                              className="h-full w-full object-cover"
                            />
                          </a>
                          <figcaption className="space-y-2 p-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-red-800">
                                Removed from live
                              </span>
                              <span className="truncate text-[11px] text-gray-600">
                                {image.caption?.trim() || 'No caption'}
                              </span>
                            </div>
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                disabled={busy}
                                className="flex-1 bg-red-600 text-white hover:bg-red-700"
                                onClick={() =>
                                  void applyResult(
                                    `removed-accept-${image.url}`,
                                    acceptRemovedImage(property, image.url),
                                    'Photo removal accepted.'
                                  )
                                }
                              >
                                Accept removal
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                className="flex-1 border-green-300 text-green-700 hover:bg-green-50"
                                onClick={() =>
                                  void applyResult(
                                    `removed-keep-${image.url}`,
                                    keepRemovedImage(property, image.url),
                                    'Photo kept on the live page.'
                                  )
                                }
                              >
                                Keep image
                              </Button>
                            </div>
                          </figcaption>
                        </figure>
                      ))}
                    </div>
                  </div>
                )}

                {imageChanges.captionChanges.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-gray-700">
                      Caption changes ({imageChanges.captionChanges.length})
                    </p>
                    <div className="mt-2 space-y-2">
                      {imageChanges.captionChanges.map((change) => (
                        <div
                          key={`caption-${change.url}`}
                          className="flex flex-col gap-3 rounded-xl border border-gray-200 p-3 sm:flex-row"
                        >
                          <a
                            href={change.url}
                            target="_blank"
                            rel="noreferrer"
                            className="h-24 w-full shrink-0 overflow-hidden rounded-lg bg-gray-100 sm:w-32"
                          >
                            <img
                              src={change.url}
                              alt={change.image.caption || 'Shared facility'}
                              className="h-full w-full object-cover"
                            />
                          </a>
                          <div className="min-w-0 flex-1">
                            <div className="grid gap-2 sm:grid-cols-2">
                              <div className="rounded-lg border border-red-200 bg-red-50 p-2">
                                <p className="text-[10px] font-semibold uppercase tracking-wide text-red-700">
                                  Previous caption
                                </p>
                                <p className="mt-1 break-words text-sm text-red-900">
                                  {change.previousCaption.trim() || (
                                    <span className="italic text-red-500">(no caption)</span>
                                  )}
                                </p>
                              </div>
                              <div className="rounded-lg border border-green-200 bg-green-50 p-2">
                                <p className="text-[10px] font-semibold uppercase tracking-wide text-green-700">
                                  Proposed caption
                                </p>
                                <p className="mt-1 break-words text-sm text-green-900">
                                  {change.proposedCaption.trim() || (
                                    <span className="italic text-green-600">(no caption)</span>
                                  )}
                                </p>
                              </div>
                            </div>
                            <div className="mt-2 flex gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                className="h-7 border-red-200 px-2 text-xs text-red-700 hover:bg-red-50"
                                onClick={() =>
                                  void applyResult(
                                    `caption-decline-${change.url}`,
                                    declineCaptionChange(property, change.url),
                                    'Caption change declined.'
                                  )
                                }
                              >
                                Decline caption
                              </Button>
                              <Button
                                size="sm"
                                disabled={busy}
                                className="h-7 bg-green-600 px-2 text-xs text-white hover:bg-green-700"
                                onClick={() =>
                                  void applyResult(
                                    `caption-accept-${change.url}`,
                                    acceptCaptionChange(property, change.url),
                                    'Caption accepted and now live.'
                                  )
                                }
                              >
                                Accept caption
                              </Button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {imageChanges.unchanged.length > 0 && (
                  <details className="rounded-lg border border-gray-100 bg-gray-50 px-3 py-2">
                    <summary className="cursor-pointer text-xs font-medium text-gray-700">
                      Unchanged live photos ({imageChanges.unchanged.length})
                    </summary>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {imageChanges.unchanged.map((image, index) => (
                        <figure
                          key={`unchanged-${image.url}-${index}`}
                          className="overflow-hidden rounded-lg border border-gray-200 bg-white"
                        >
                          <img
                            src={image.url}
                            alt={image.caption || 'Shared facility'}
                            className="aspect-[4/3] w-full object-cover"
                          />
                          {image.caption && (
                            <figcaption className="px-2 py-1 text-[11px] text-gray-600">
                              {image.caption}
                            </figcaption>
                          )}
                        </figure>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            ) : imageChanges.liveImages.length === 0 ? (
              <p className="mt-2 text-xs text-gray-500">No shared facility photos.</p>
            ) : (
              <>
                <p className="mt-2 text-xs text-gray-500">No pending photo changes.</p>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {imageChanges.liveImages.map((image, index) => (
                    <figure
                      key={`live-${image.url}-${index}`}
                      className="overflow-hidden rounded-lg border border-gray-200 bg-gray-50"
                    >
                      <a
                        href={image.url}
                        target="_blank"
                        rel="noreferrer"
                        className="block aspect-[4/3] bg-gray-100"
                        title="Open full-size photo"
                      >
                        <img
                          src={image.url}
                          alt={image.caption || 'Shared facility'}
                          className="h-full w-full object-cover"
                        />
                      </a>
                      {image.caption && (
                        <figcaption className="px-2 py-1 text-[11px] text-gray-600">
                          {image.caption}
                        </figcaption>
                      )}
                    </figure>
                  ))}
                </div>
              </>
            )}
          </section>

          {/* Property rooms, pending first */}
          <section className={sectionClass}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-gray-900">
                Rooms in this property ({rooms.length})
              </h3>
              {stats.pendingApproval > 0 && (
                <span className="text-[11px] font-medium text-amber-700">
                  {stats.pendingApproval} pending room{stats.pendingApproval === 1 ? '' : 's'} shown
                  first — approve each room separately
                </span>
              )}
            </div>

            {rooms.length === 0 ? (
              <p className="mt-2 rounded-lg border border-dashed border-gray-200 bg-gray-50 p-3 text-xs text-gray-500">
                No rooms have been added inside this property yet.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {pendingRooms.length > 0 && (
                  <div>
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-amber-700">
                      <Clock3 className="h-3.5 w-3.5" />
                      Pending approval rooms ({pendingRooms.length})
                    </p>
                    <div className="mt-1.5 space-y-2">
                      {pendingRooms.map((room) => renderRoomRow(room))}
                    </div>
                  </div>
                )}
                {approvedRooms.length > 0 && (
                  <div>
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-green-700">
                      <Eye className="h-3.5 w-3.5" />
                      Approved rooms ({approvedRooms.length})
                    </p>
                    <div className="mt-1.5 space-y-2">
                      {approvedRooms.map((room) => renderRoomRow(room))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          <div className="flex flex-wrap items-center gap-2 border-t pt-3">
            {initialApproval && (
              <Button
                className="bg-green-600 text-white hover:bg-green-700"
                disabled={busy}
                onClick={() => void onApproveInitial(property)}
              >
                Approve property page
              </Button>
            )}
            {!initialApproval && summary.hasAnyPendingChanges && (
              <span className="text-xs font-medium text-amber-700">
                Resolve pending parts above individually. Accepted parts go live immediately.
              </span>
            )}
            {property.verification && (
              <a
                href={`/property/${property.public_slug}`}
                target="_blank"
                rel="noreferrer"
                className="text-sm font-medium text-blue-600 underline"
              >
                Open page
              </a>
            )}
            <Button variant="outline" className="ml-auto" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default PropertyReviewModal;
