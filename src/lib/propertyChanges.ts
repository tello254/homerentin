// Pure helpers for the granular property-edit review flow.
//
// Live property fields always stay public as-is. Approved property edits are
// staged in three independent parts:
//   * details_pending       sparse object containing only changed live fields
//   * rules_pending         proposed rules text (null/undefined when none)
//   * shared_images_pending proposed photo array (null/undefined when none)
//
// Helpers below compute red/green diffs, stage owner edits, resolve individual
// parts/items, and keep pending_review in sync with the remaining changes.

import type {
  Property,
  PropertyDetailsPending,
  PropertyImage,
} from './supabase';

export const PROPERTY_DETAIL_FIELDS = [
  { field: 'name', label: 'Property name', multiline: false },
  { field: 'location', label: 'General area', multiline: false },
  { field: 'distance_from_campus', label: 'Distance from campus', multiline: false },
  { field: 'time_from_campus', label: 'Time from campus', multiline: false },
  { field: 'description', label: 'Short description', multiline: true },
] as const;

export type PropertyDetailField = (typeof PROPERTY_DETAIL_FIELDS)[number]['field'];
export type PropertyDetailValues = Record<PropertyDetailField, string>;

export interface PropertyDetailChange {
  field: PropertyDetailField;
  label: string;
  multiline: boolean;
  previous: string;
  proposed: string;
}

export interface PropertyRulesChange {
  previous: string;
  proposed: string;
}

export interface AddedImageChange {
  image: PropertyImage;
  index: number;
}

export interface RemovedImageChange {
  image: PropertyImage;
  index: number;
}

export interface ImageCaptionChange {
  url: string;
  image: PropertyImage;
  proposedImage: PropertyImage;
  previousCaption: string;
  proposedCaption: string;
}

export interface PropertyImageChanges {
  liveImages: PropertyImage[];
  proposedImages: PropertyImage[];
  liveCount: number;
  proposedCount: number;
  added: AddedImageChange[];
  removed: RemovedImageChange[];
  captionChanges: ImageCaptionChange[];
  unchanged: PropertyImage[];
  count: number;
  hasChanges: boolean;
}

export interface PropertyPendingSummary {
  detailChanges: PropertyDetailChange[];
  rulesChange: PropertyRulesChange | null;
  imageChanges: PropertyImageChanges;
  counts: {
    details: number;
    rules: number;
    images: number;
    addedImages: number;
    removedImages: number;
    captionChanges: number;
    total: number;
  };
  pendingParts: number;
  pendingCount: number;
  hasPendingParts: boolean;
  /** Pending edits only exist on approved property pages. */
  hasAnyPendingChanges: boolean;
  requiresInitialApproval: boolean;
}

export interface PropertyEditInput {
  name: string;
  location: string;
  distance_from_campus: string;
  description: string;
  rules: string;
  shared_images: PropertyImage[];
}

export interface PropertyUpdateResult {
  updates: Partial<Property>;
  property: Property;
}

const textValue = (value: unknown): string => (typeof value === 'string' ? value : '');

const validImages = (images: PropertyImage[] | null | undefined): PropertyImage[] =>
  (images ?? []).filter(
    (image): image is PropertyImage =>
      Boolean(image) && typeof image.url === 'string' && image.url.trim().length > 0
  );

const captionText = (caption: string | null | undefined): string => caption || '';
const normalizedCaption = (caption: string | null | undefined): string =>
  captionText(caption).trim();

export function getLivePropertyDetails(
  property: Pick<Property, PropertyDetailField>
): PropertyDetailValues {
  return {
    name: textValue(property.name),
    location: textValue(property.location),
    distance_from_campus: textValue(property.distance_from_campus),
    time_from_campus: textValue(property.time_from_campus),
    description: textValue(property.description),
  };
}

/** Live details with any pending sparse detail edits applied on top. */
export function getProposedPropertyDetails(
  property: Pick<Property, PropertyDetailField | 'details_pending'>
): PropertyDetailValues {
  const proposed = getLivePropertyDetails(property);
  const pending = property.details_pending;
  if (!pending || typeof pending !== 'object') return proposed;

  for (const { field } of PROPERTY_DETAIL_FIELDS) {
    const value = pending[field];
    if (typeof value === 'string') proposed[field] = value;
  }
  return proposed;
}

function buildSparsePendingDetails(
  live: PropertyDetailValues,
  desired: PropertyDetailValues
): PropertyDetailsPending | null {
  const pending: PropertyDetailsPending = {};
  for (const { field } of PROPERTY_DETAIL_FIELDS) {
    if (desired[field] !== live[field]) pending[field] = desired[field];
  }
  return Object.keys(pending).length > 0 ? pending : null;
}

export function getPropertyDetailChanges(
  property: Pick<Property, PropertyDetailField | 'details_pending'>
): PropertyDetailChange[] {
  const live = getLivePropertyDetails(property);
  const proposed = getProposedPropertyDetails(property);
  const changes: PropertyDetailChange[] = [];

  for (const definition of PROPERTY_DETAIL_FIELDS) {
    if (live[definition.field] === proposed[definition.field]) continue;
    changes.push({
      field: definition.field,
      label: definition.label,
      multiline: definition.multiline,
      previous: live[definition.field],
      proposed: proposed[definition.field],
    });
  }
  return changes;
}

export function getPropertyRulesChange(
  property: Pick<Property, 'rules' | 'rules_pending'>
): PropertyRulesChange | null {
  if (property.rules_pending == null) return null;
  const previous = textValue(property.rules);
  if (property.rules_pending === previous) return null;
  return { previous, proposed: property.rules_pending };
}

export function getPropertyImageChanges(
  property: Pick<Property, 'shared_images' | 'shared_images_pending'>
): PropertyImageChanges {
  const liveImages = validImages(property.shared_images);
  const hasPendingProposal = property.shared_images_pending != null;
  const proposedImages = hasPendingProposal
    ? validImages(property.shared_images_pending)
    : liveImages;

  const liveByUrl = new Map<string, PropertyImage>();
  for (const image of liveImages) {
    if (!liveByUrl.has(image.url)) liveByUrl.set(image.url, image);
  }
  const proposedByUrl = new Map<string, PropertyImage>();
  for (const image of proposedImages) {
    if (!proposedByUrl.has(image.url)) proposedByUrl.set(image.url, image);
  }

  const added: AddedImageChange[] = [];
  const seenAdded = new Set<string>();
  proposedImages.forEach((image, index) => {
    if (liveByUrl.has(image.url) || seenAdded.has(image.url)) return;
    seenAdded.add(image.url);
    added.push({ image, index });
  });

  const removed: RemovedImageChange[] = [];
  const seenRemoved = new Set<string>();
  liveImages.forEach((image, index) => {
    if (proposedByUrl.has(image.url) || seenRemoved.has(image.url)) return;
    seenRemoved.add(image.url);
    removed.push({ image, index });
  });

  const captionChanges: ImageCaptionChange[] = [];
  const unchanged: PropertyImage[] = [];
  const seenCommon = new Set<string>();
  for (const image of liveImages) {
    if (seenCommon.has(image.url)) continue;
    const proposedImage = proposedByUrl.get(image.url);
    if (!proposedImage) continue;
    seenCommon.add(image.url);
    if (normalizedCaption(image.caption) !== normalizedCaption(proposedImage.caption)) {
      captionChanges.push({
        url: image.url,
        image,
        proposedImage,
        previousCaption: captionText(image.caption),
        proposedCaption: captionText(proposedImage.caption),
      });
    } else {
      unchanged.push(image);
    }
  }

  const count = added.length + removed.length + captionChanges.length;
  return {
    liveImages,
    proposedImages,
    liveCount: liveImages.length,
    proposedCount: proposedImages.length,
    added,
    removed,
    captionChanges,
    unchanged,
    count,
    hasChanges: count > 0,
  };
}

export function getPropertyPendingSummary(property: Property): PropertyPendingSummary {
  const detailChanges = getPropertyDetailChanges(property);
  const rulesChange = getPropertyRulesChange(property);
  const imageChanges = getPropertyImageChanges(property);

  const counts = {
    details: detailChanges.length,
    rules: rulesChange ? 1 : 0,
    images: imageChanges.count,
    addedImages: imageChanges.added.length,
    removedImages: imageChanges.removed.length,
    captionChanges: imageChanges.captionChanges.length,
    total: detailChanges.length + (rulesChange ? 1 : 0) + imageChanges.count,
  };
  const pendingParts =
    (detailChanges.length > 0 ? 1 : 0) +
    (rulesChange ? 1 : 0) +
    (imageChanges.hasChanges ? 1 : 0);

  return {
    detailChanges,
    rulesChange,
    imageChanges,
    counts,
    pendingParts,
    pendingCount: counts.total,
    hasPendingParts: pendingParts > 0,
    hasAnyPendingChanges: Boolean(property.verification && pendingParts > 0),
    requiresInitialApproval: !property.verification,
  };
}

/** Short human-readable breakdown such as "2 detail changes · rules changed · photos: 1 added, 1 removed". */
export function describePropertyPendingSummary(summary: PropertyPendingSummary): string {
  const parts: string[] = [];
  const { counts } = summary;

  if (counts.details > 0) {
    parts.push(`${counts.details} detail change${counts.details === 1 ? '' : 's'}`);
  }
  if (counts.rules > 0) parts.push('rules changed');
  if (counts.images > 0) {
    const photoBits: string[] = [];
    if (counts.addedImages > 0) photoBits.push(`${counts.addedImages} added`);
    if (counts.removedImages > 0) photoBits.push(`${counts.removedImages} removed`);
    if (counts.captionChanges > 0) {
      photoBits.push(
        `${counts.captionChanges} caption change${counts.captionChanges === 1 ? '' : 's'}`
      );
    }
    parts.push(`photos: ${photoBits.join(', ')}`);
  }

  return parts.join(' · ');
}

/**
 * Normalizes resolved state, derives pending_review, and returns both the API
 * update payload and the next property object for immediate UI updates.
 */
function finalizePropertyUpdates(
  property: Property,
  rawUpdates: Partial<Property>
): PropertyUpdateResult {
  const updates: Partial<Property> = { ...rawUpdates };
  const next = { ...property, ...updates } as Property;

  if (next.details_pending != null) {
    const cleaned = buildSparsePendingDetails(
      getLivePropertyDetails(next),
      getProposedPropertyDetails(next)
    );
    next.details_pending = cleaned;
    updates.details_pending = cleaned;
  }

  if (next.rules_pending != null && next.rules_pending === textValue(next.rules)) {
    next.rules_pending = null;
    updates.rules_pending = null;
  }

  if (
    next.shared_images_pending != null &&
    !getPropertyImageChanges(next).hasChanges
  ) {
    next.shared_images_pending = null;
    updates.shared_images_pending = null;
  }

  const summary = getPropertyPendingSummary(next);
  const pendingReview = Boolean(next.verification && summary.pendingParts > 0);
  next.pending_review = pendingReview;
  updates.pending_review = pendingReview;

  return { updates, property: next };
}

function noChange(property: Property): PropertyUpdateResult {
  return { updates: {}, property };
}

/**
 * Builds the update payload for the owner/sourcer property form.
 *
 * Approved properties stage edits only in pending columns, so the public page
 * keeps serving the previously approved version until each part is accepted.
 * Unapproved properties keep writing directly to the live columns.
 */
export function buildPropertyEditUpdates(
  property: Property,
  input: PropertyEditInput
): Partial<Property> {
  const desiredDetails: Pick<
    PropertyDetailValues,
    'name' | 'location' | 'distance_from_campus' | 'description'
  > = {
    name: input.name.trim(),
    location: input.location.trim(),
    distance_from_campus: input.distance_from_campus.trim(),
    description: input.description.trim(),
  };

  if (!property.verification) {
    return {
      ...desiredDetails,
      rules: input.rules,
      shared_images: input.shared_images,
      rules_pending: null,
      shared_images_pending: null,
      details_pending: null,
      pending_review: false,
    };
  }

  const liveDetails = getLivePropertyDetails(property);
  const proposedDetails = getProposedPropertyDetails(property);
  const desiredWithPreservedFields: PropertyDetailValues = {
    ...proposedDetails,
    ...desiredDetails,
  };

  const detailsPending = buildSparsePendingDetails(liveDetails, desiredWithPreservedFields);
  const rulesPending = input.rules === textValue(property.rules) ? null : input.rules;
  const imageChanges = getPropertyImageChanges({
    shared_images: property.shared_images,
    shared_images_pending: input.shared_images,
  });
  const imagesPending = imageChanges.hasChanges ? input.shared_images : null;

  const result = finalizePropertyUpdates(property, {
    details_pending: detailsPending,
    rules_pending: rulesPending,
    shared_images_pending: imagesPending,
  });
  return result.updates;
}

// ---- Detail-field resolution ----

export function acceptDetailField(
  property: Property,
  field: PropertyDetailField
): PropertyUpdateResult {
  const change = getPropertyDetailChanges(property).find((item) => item.field === field);
  if (!change) return noChange(property);

  const nextPending: PropertyDetailsPending = { ...(property.details_pending ?? {}) };
  delete nextPending[field];

  return finalizePropertyUpdates(property, {
    [field]: change.proposed,
    details_pending: nextPending,
  } as Partial<Property>);
}

export function declineDetailField(
  property: Property,
  field: PropertyDetailField
): PropertyUpdateResult {
  const change = getPropertyDetailChanges(property).find((item) => item.field === field);
  if (!change) return noChange(property);

  const nextPending: PropertyDetailsPending = { ...(property.details_pending ?? {}) };
  delete nextPending[field];

  return finalizePropertyUpdates(property, { details_pending: nextPending });
}

export function acceptAllDetails(property: Property): PropertyUpdateResult {
  const changes = getPropertyDetailChanges(property);
  if (changes.length === 0) return noChange(property);

  const updates: Record<string, unknown> = { details_pending: null };
  for (const change of changes) updates[change.field] = change.proposed;
  return finalizePropertyUpdates(property, updates as Partial<Property>);
}

export function declineAllDetails(property: Property): PropertyUpdateResult {
  if (getPropertyDetailChanges(property).length === 0) return noChange(property);
  return finalizePropertyUpdates(property, { details_pending: null });
}

// ---- Rules resolution ----

export function resolveRulesChange(
  property: Property,
  decision: 'accept' | 'decline',
  editedRules?: string
): PropertyUpdateResult {
  const change = getPropertyRulesChange(property);
  if (!change) return noChange(property);

  if (decision === 'decline') {
    return finalizePropertyUpdates(property, { rules_pending: null });
  }

  const acceptedRules = editedRules ?? change.proposed;
  return finalizePropertyUpdates(property, {
    rules: acceptedRules,
    rules_pending: null,
  });
}

// ---- Image resolution ----

function insertPendingImageInLiveOrder(
  liveImages: PropertyImage[],
  pendingImages: PropertyImage[],
  imageToKeep: PropertyImage
): PropertyImage[] {
  if (pendingImages.some((image) => image.url === imageToKeep.url)) {
    return pendingImages;
  }

  const cloned = [...pendingImages];
  const liveIndex = liveImages.findIndex((image) => image.url === imageToKeep.url);
  if (liveIndex === -1) {
    cloned.push(imageToKeep);
    return cloned;
  }

  for (let i = liveIndex + 1; i < liveImages.length; i += 1) {
    const nextPendingIndex = cloned.findIndex((image) => image.url === liveImages[i].url);
    if (nextPendingIndex !== -1) {
      cloned.splice(nextPendingIndex, 0, imageToKeep);
      return cloned;
    }
  }

  cloned.push(imageToKeep);
  return cloned;
}

export function acceptAddedImage(property: Property, url: string): PropertyUpdateResult {
  const changes = getPropertyImageChanges(property);
  const added = changes.added.find((item) => item.image.url === url);
  if (!added) return noChange(property);

  const live = [...(property.shared_images ?? [])];
  if (!live.some((image) => image.url === url)) {
    live.push({ ...added.image });
  }
  return finalizePropertyUpdates(property, { shared_images: live });
}

export function revokeAddedImage(property: Property, url: string): PropertyUpdateResult {
  const changes = getPropertyImageChanges(property);
  const added = changes.added.find((item) => item.image.url === url);
  if (!added) return noChange(property);

  const pending = [...(property.shared_images_pending ?? [])].filter(
    (image) => image.url !== url
  );
  return finalizePropertyUpdates(property, { shared_images_pending: pending });
}

export function acceptRemovedImage(property: Property, url: string): PropertyUpdateResult {
  const changes = getPropertyImageChanges(property);
  const removed = changes.removed.find((item) => item.image.url === url);
  if (!removed) return noChange(property);

  const live = [...(property.shared_images ?? [])].filter((image) => image.url !== url);
  return finalizePropertyUpdates(property, { shared_images: live });
}

export function keepRemovedImage(property: Property, url: string): PropertyUpdateResult {
  const changes = getPropertyImageChanges(property);
  const removed = changes.removed.find((item) => item.image.url === url);
  if (!removed) return noChange(property);

  const pending = insertPendingImageInLiveOrder(
    property.shared_images ?? [],
    property.shared_images_pending ?? [],
    removed.image
  );
  return finalizePropertyUpdates(property, { shared_images_pending: pending });
}

export function acceptCaptionChange(property: Property, url: string): PropertyUpdateResult {
  const changes = getPropertyImageChanges(property);
  const target = changes.captionChanges.find((item) => item.url === url);
  if (!target) return noChange(property);

  const live = [...(property.shared_images ?? [])].map((image) =>
    image.url === url
      ? { ...image, caption: target.proposedCaption }
      : image
  );
  return finalizePropertyUpdates(property, { shared_images: live });
}

export function declineCaptionChange(property: Property, url: string): PropertyUpdateResult {
  const changes = getPropertyImageChanges(property);
  const target = changes.captionChanges.find((item) => item.url === url);
  if (!target) return noChange(property);

  const pending = [...(property.shared_images_pending ?? [])].map((image) =>
    image.url === url
      ? { ...image, caption: target.previousCaption }
      : image
  );
  return finalizePropertyUpdates(property, { shared_images_pending: pending });
}

export function acceptAllImageChanges(property: Property): PropertyUpdateResult {
  const changes = getPropertyImageChanges(property);
  if (!changes.hasChanges) return noChange(property);

  const proposed = [...(property.shared_images_pending ?? [])];
  return finalizePropertyUpdates(property, {
    shared_images: proposed,
    shared_images_pending: null,
  });
}

export function declineAllImageChanges(property: Property): PropertyUpdateResult {
  if (!getPropertyImageChanges(property).hasChanges) return noChange(property);
  return finalizePropertyUpdates(property, { shared_images_pending: null });
}

// ---- Admin dashboard ordering ----

/** Pending (unapproved) rooms first, then approved rooms, each by position. */
export function sortRoomsPendingFirst<
  T extends { verification: boolean; position?: number | null },
>(rooms: T[]): T[] {
  return rooms
    .map((room, index) => ({ room, index }))
    .sort((a, b) => {
      const pendingDiff =
        Number(Boolean(a.room.verification)) - Number(Boolean(b.room.verification));
      if (pendingDiff !== 0) return pendingDiff;
      const positionDiff = (a.room.position ?? 0) - (b.room.position ?? 0);
      if (positionDiff !== 0) return positionDiff;
      return a.index - b.index;
    })
    .map((item) => item.room);
}

/** Property pages waiting for initial approval or pending edits first. */
export function sortPropertiesPendingFirst<
  T extends { verification: boolean; pending_review?: boolean | null },
>(properties: T[]): T[] {
  const waiting = (property: T) =>
    !property.verification || Boolean(property.pending_review);
  return properties
    .map((property, index) => ({ property, index }))
    .sort((a, b) => {
      const waitingDiff = Number(waiting(b.property)) - Number(waiting(a.property));
      if (waitingDiff !== 0) return waitingDiff;
      return a.index - b.index;
    })
    .map((item) => item.property);
}
