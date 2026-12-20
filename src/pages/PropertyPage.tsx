import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, MapPin, MessageCircle, Share2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { propertiesApi, type Property, type PropertyImage, type Room } from '@/lib/supabase';
import { usePageMeta } from '@/components/Seo';
import MiniSiteHeader from '@/components/MiniSiteHeader';
import SharedFacilitiesGallery from '@/components/SharedFacilitiesGallery';
import SharedFacilityLightbox from '@/components/SharedFacilityLightbox';
import RoomCard from '@/components/RoomCard';
import RoomModal from '@/components/RoomModal';
import { shareLink, siteUrl } from '@/lib/share';

type PriceBand = 'all' | 'under-5000' | '5000-10000' | 'over-10000';

const ROOM_TYPE_LABELS: Record<string, string> = {
  bedsitter: 'Bedsitter',
  single: 'Single',
  apartment: 'Apartment',
  studio: 'Studio',
  shared: 'Shared',
};

const PRICE_BANDS: { id: PriceBand; label: string }[] = [
  { id: 'all', label: 'All prices' },
  { id: 'under-5000', label: 'Under KES 5,000' },
  { id: '5000-10000', label: 'KES 5,000–10,000' },
  { id: 'over-10000', label: 'Over KES 10,000' },
];

const matchesPriceBand = (price: number, band: PriceBand) => {
  if (band === 'under-5000') return price < 5000;
  if (band === '5000-10000') return price >= 5000 && price <= 10000;
  if (band === 'over-10000') return price > 10000;
  return true;
};

const FilterChip = ({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) => (
  <button
    type="button"
    aria-pressed={active}
    onClick={onClick}
    className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
      active
        ? 'border-kisu-green bg-kisu-green text-white shadow-sm'
        : 'border-gray-200 bg-white text-gray-600 hover:border-kisu-green/40 hover:text-kisu-green'
    }`}
  >
    {children}
  </button>
);

const PropertyPage = () => {
  const { slug = '' } = useParams();
  const [property, setProperty] = useState<Property | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [heroIndex, setHeroIndex] = useState(0);
  const [heroViewerOpen, setHeroViewerOpen] = useState(false);
  const [isAuthenticated] = useState(() => !!localStorage.getItem('currentUser'));
  const [roomTypeFilter, setRoomTypeFilter] = useState('all');
  const [priceFilter, setPriceFilter] = useState<PriceBand>('all');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setMissing(false);
    setUnavailable(false);
    setProperty(null);
    setRooms([]);
    setRoomTypeFilter('all');
    setPriceFilter('all');

    // One request returns the property and its rooms, so the hero photo can
    // start downloading immediately instead of waiting for a second query.
    propertiesApi.getPropertyPage(slug).then(({ data, error }) => {
      if (cancelled) return;

      if (error || !data) {
        setMissing(true);
        setLoading(false);
        return;
      }

      const available = (data.rooms || []).filter(
        (room) => room.verification && room.status === 'vacant'
      );

      if (available.length === 0) {
        // A property with no active room should not appear as a public page.
        setUnavailable(true);
        setLoading(false);
        return;
      }

      setProperty(data);
      setRooms(available);
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  // The hero preview cycles through the property's shared facility photos.
  // If the property has none, fall back to the first room photo.
  const heroImages = useMemo<PropertyImage[]>(() => {
    const shared = (property?.shared_images || []).filter((image) => image.url?.trim());
    if (shared.length > 0) return shared;

    const roomPhoto = rooms.flatMap((room) => room.images || []).find(Boolean);
    return roomPhoto ? [{ url: roomPhoto, caption: '' }] : [];
  }, [property, rooms]);

  const heroImage = heroImages[0]?.url || null;
  const safeHeroIndex = heroImages.length > 0 ? heroIndex % heroImages.length : 0;
  const currentHero = heroImages[safeHeroIndex];

  const lowestPrice = useMemo(
    () => (rooms.length > 0 ? Math.min(...rooms.map((room) => room.price)) : 0),
    [rooms]
  );

  const roomTypeOptions = useMemo(() => {
    const present = new Set(rooms.map((room) => room.room_type).filter(Boolean));
    const known = Object.keys(ROOM_TYPE_LABELS).filter((type) => present.has(type));
    const extras = Array.from(present).filter((type) => !ROOM_TYPE_LABELS[type]);
    return [...known, ...extras];
  }, [rooms]);

  const filteredRooms = useMemo(
    () =>
      rooms.filter(
        (room) =>
          (roomTypeFilter === 'all' || room.room_type === roomTypeFilter) &&
          matchesPriceBand(Number(room.price) || 0, priceFilter)
      ),
    [rooms, roomTypeFilter, priceFilter]
  );

  const filtersActive = roomTypeFilter !== 'all' || priceFilter !== 'all';

  const clearRoomFilters = () => {
    setRoomTypeFilter('all');
    setPriceFilter('all');
  };

  const shareProperty = async () => {
    if (!property) return;
    const result = await shareLink({
      title: `${property.name} — Rooms in ${property.location || 'Kisii'} | HomeRentin`,
      text: `${property.name} in ${property.location || 'Kisii'}: ${rooms.length} unoccupied room${
        rooms.length === 1 ? '' : 's'
      } on HomeRentin.`,
      url: siteUrl(`/property/${encodeURIComponent(property.public_slug)}`),
    });
    if (result === 'shared') toast.success('Property link shared.');
    else if (result === 'copied') toast.success('Property link copied to clipboard.');
    else if (result === 'unavailable') toast.error('Could not share this property link.');
  };

  usePageMeta({
    title: property
      ? `${property.name} — rooms in ${property.location || 'Kisii'} | HomeRentin`
      : 'Rental property | HomeRentin',
    description: property
      ? `${property.name} in ${property.location || 'Kisii'}. Shared facilities, house rules and ${rooms.length} unoccupied room${rooms.length === 1 ? '' : 's'}. Contact HomeRentin to arrange a viewing.`
      : 'View this rental property on HomeRentin.',
    path: `/property/${encodeURIComponent(slug)}`,
    image: heroImage || undefined,
  });

  // Warm the first hero image as soon as we know its URL.
  useEffect(() => {
    if (!heroImage) return;
    const preload = document.createElement('link');
    preload.rel = 'preload';
    preload.as = 'image';
    preload.href = heroImage;
    document.head.appendChild(preload);
    return () => {
      preload.remove();
    };
  }, [heroImage]);

  // Warm the next slide so the 4-second fade never lands on a blank frame.
  useEffect(() => {
    if (heroImages.length < 2) return;
    const next = heroImages[(safeHeroIndex + 1) % heroImages.length];
    const image = new Image();
    image.src = next.url;
  }, [heroImages, safeHeroIndex]);

  // Let the hero fade slowly into the next shared facility every 4 seconds.
  useEffect(() => {
    if (heroImages.length < 2 || heroViewerOpen) return;

    const timer = window.setInterval(() => {
      setHeroIndex((previous) => (previous + 1) % heroImages.length);
    }, 4000);

    return () => window.clearInterval(timer);
  }, [heroImages.length, heroViewerOpen]);

  // Always start the slideshow from the first photo when the property changes.
  useEffect(() => {
    setHeroIndex(0);
    setHeroViewerOpen(false);
  }, [property?.id]);

  const whatsappLink = property
    ? `https://wa.me/254182544098?text=${encodeURIComponent(
        `Hi HomeRentin, I am interested in ${property.name} (${property.location || 'Kisii'}). Please help me arrange a viewing.`
      )}`
    : '#';

  const openRoom = (room: Room) => {
    setSelectedRoom(room);
    setIsModalOpen(true);
  };

  const closeRoom = () => {
    setIsModalOpen(false);
    setSelectedRoom(null);
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-gray-50 pb-12">
      <MiniSiteHeader />

      <main className="mx-auto w-full max-w-7xl px-3 py-5 sm:px-6 sm:py-6">
        {loading && (
          <div className="space-y-4">
            <div className="aspect-[4/3] w-full animate-pulse rounded-2xl bg-gray-200 sm:aspect-[16/9]" />
            <div className="h-6 w-2/3 animate-pulse rounded bg-gray-200" />
            <div className="h-4 w-1/2 animate-pulse rounded bg-gray-200" />
          </div>
        )}

        {missing && (
          <div className="mx-auto max-w-xl py-16 text-center">
            <h1 className="mb-2 text-2xl font-bold text-gray-900">Property not found</h1>
            <p className="mb-4 text-gray-600">
              This property page is unavailable or has not been approved yet.
            </p>
            <Link to="/" className="font-medium text-kisu-green">
              Browse rooms in Kisii
            </Link>
          </div>
        )}

        {unavailable && (
          <div className="mx-auto max-w-xl py-16 text-center">
            <h1 className="mb-2 text-2xl font-bold text-gray-900">No available rooms</h1>
            <p className="mb-4 text-gray-600">
              This property has no unoccupied rooms right now, so it is not being shown publicly.
              Check back soon or browse other homes.
            </p>
            <Link
              to="/"
              className="inline-block rounded-lg bg-kisu-green px-4 py-2 font-medium text-white"
            >
              Browse available rooms
            </Link>
          </div>
        )}

        {property && (
          <article>
            <section className="overflow-hidden rounded-3xl border border-gray-100 bg-white shadow-sm">
              <div className="relative bg-gray-900">
                <div className="relative aspect-[4/3] w-full sm:aspect-[16/9] lg:aspect-[21/9]">
                  {heroImages.length > 0 ? (
                    heroImages.map((image, index) => (
                      <img
                        key={`${image.url}-${index}`}
                        src={image.url}
                        alt={image.caption || property.name}
                        loading={index === 0 ? 'eager' : 'lazy'}
                        decoding="async"
                        draggable={false}
                        className={`absolute inset-0 h-full w-full object-cover transition-opacity [transition-duration:1500ms] ease-in-out ${
                          index === safeHeroIndex ? 'opacity-100' : 'opacity-0'
                        }`}
                      />
                    ))
                  ) : (
                    <div className="absolute inset-0 flex items-center justify-center bg-gray-200 text-sm text-gray-500">
                      No property photo yet
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setHeroViewerOpen(true)}
                  className="absolute inset-0 z-10 cursor-zoom-in"
                  aria-label="View shared facilities photos"
                />

                <div className="pointer-events-none absolute inset-0 z-20 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />

                <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 p-4 text-white sm:p-6">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide backdrop-blur">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    HomeRentin managed property
                  </span>
                  <h1 className="mt-2 max-w-3xl text-2xl font-bold leading-tight sm:text-4xl">
                    {property.name}
                  </h1>
                  <p className="mt-1 flex items-center gap-1 text-sm text-white/90">
                    <MapPin className="h-4 w-4" />
                    {property.location || 'Kisii'}
                    {property.distance_from_campus
                      ? ` · ${property.distance_from_campus} from campus`
                      : ''}
                  </p>
                </div>

                {currentHero?.caption && (
                  <button
                    type="button"
                    onClick={() => setHeroViewerOpen(true)}
                    className="absolute right-3 top-3 z-30 max-h-[3.75rem] max-w-[70%] overflow-hidden rounded-xl bg-black/65 px-3 py-1.5 text-left text-xs font-medium leading-snug text-white backdrop-blur transition-colors hover:bg-black/75 sm:right-5 sm:top-5 sm:text-sm"
                  >
                    {currentHero.caption}
                  </button>
                )}

                {heroImages.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setHeroIndex(
                          (safeHeroIndex - 1 + heroImages.length) % heroImages.length
                        )
                      }
                      className="absolute left-2 top-1/2 z-30 -translate-y-1/2 rounded-full bg-black/50 p-2 text-white transition-colors hover:bg-black/75 sm:left-4 sm:p-2.5"
                      aria-label="Previous shared facility photo"
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setHeroIndex((safeHeroIndex + 1) % heroImages.length)}
                      className="absolute right-2 top-1/2 z-30 -translate-y-1/2 rounded-full bg-black/50 p-2 text-white transition-colors hover:bg-black/75 sm:right-4 sm:p-2.5"
                      aria-label="Next shared facility photo"
                    >
                      <ChevronRight className="h-5 w-5" />
                    </button>
                    <span className="absolute bottom-3 right-3 z-30 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-semibold text-white sm:bottom-5 sm:right-5">
                      {safeHeroIndex + 1} / {heroImages.length}
                    </span>
                  </>
                )}

                <button
                  type="button"
                  onClick={shareProperty}
                  className="absolute left-3 top-3 z-30 inline-flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur transition-colors hover:bg-black/75 sm:left-5 sm:top-5"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Share
                </button>
              </div>

              <div className="grid grid-cols-3 divide-x border-t border-gray-100">
                <div className="px-2 py-3 text-center sm:px-3">
                  <p className="text-lg font-bold text-gray-900 sm:text-xl">{rooms.length}</p>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                    Unoccupied rooms
                  </p>
                </div>
                <div className="px-2 py-3 text-center sm:px-3">
                  <p className="text-lg font-bold text-kisu-green sm:text-xl">
                    KES {lowestPrice.toLocaleString()}
                  </p>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                    Starting from
                  </p>
                </div>
                <div className="px-2 py-3 text-center sm:px-3">
                  <p className="text-lg font-bold text-gray-900 sm:text-xl">
                    {property.shared_images?.length || 0}
                  </p>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                    Shared facilities
                  </p>
                </div>
              </div>
            </section>

            <SharedFacilityLightbox
              images={heroImages}
              index={safeHeroIndex}
              open={heroViewerOpen}
              onIndexChange={setHeroIndex}
              onClose={() => setHeroViewerOpen(false)}
            />

            <div className="mt-5 grid gap-5 lg:grid-cols-[1.6fr_1fr]">
              <div className="space-y-5">
                {property.description && (
                  <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                    <h2 className="text-lg font-semibold text-gray-900">About this property</h2>
                    <p className="mt-2 leading-relaxed text-gray-700">{property.description}</p>
                  </section>
                )}

                {property.shared_images && property.shared_images.length > 0 && (
                  <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm sm:p-5">
                    <h2 className="text-lg font-semibold text-gray-900">Shared facilities</h2>
                    <p className="mb-3 mt-1 text-sm text-gray-500">
                      View one shared facility at a time, with its caption, then open it full size.
                    </p>
                    <SharedFacilitiesGallery
                      images={property.shared_images}
                      aspectClassName="aspect-[16/10]"
                    />
                  </section>
                )}
              </div>

              <aside className="space-y-4">
                {property.rules && (
                  <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                    <h2 className="text-lg font-semibold text-gray-900">House rules</h2>
                    <p className="mt-2 whitespace-pre-line rounded-xl bg-gray-50 p-3 text-sm leading-relaxed text-gray-700">
                      {property.rules}
                    </p>
                  </section>
                )}

                <section className="rounded-2xl border border-green-100 bg-green-50/60 p-5">
                  <h2 className="text-sm font-semibold text-gray-900">
                    Managed through HomeRentin
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-gray-600">
                    Viewings and payments are arranged through HomeRentin. The KES 500 platform fee
                    is included in the deposit once you agree to move in.
                  </p>
                  <a
                    href={whatsappLink}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-green-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-green-700"
                  >
                    <MessageCircle className="h-4 w-4" />
                    Chat with HomeRentin
                  </a>
                </section>
              </aside>
            </div>

            <section className="mt-8">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xl font-bold text-gray-900">Available rooms</h2>
                  <p className="text-sm text-gray-500">
                    Only unoccupied rooms are shown. Occupied rooms are hidden automatically.
                  </p>
                </div>
                <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-gray-600 shadow-sm">
                  {filtersActive ? `${filteredRooms.length} of ${rooms.length}` : rooms.length} room
                  {rooms.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="mb-4 space-y-2.5 rounded-2xl border border-gray-100 bg-white p-3 shadow-sm sm:p-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                    Room type
                  </span>
                  <FilterChip active={roomTypeFilter === 'all'} onClick={() => setRoomTypeFilter('all')}>
                    All
                  </FilterChip>
                  {roomTypeOptions.map((type) => (
                    <FilterChip
                      key={type}
                      active={roomTypeFilter === type}
                      onClick={() => setRoomTypeFilter(type)}
                    >
                      {ROOM_TYPE_LABELS[type] || type.charAt(0).toUpperCase() + type.slice(1)}
                    </FilterChip>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                    Price
                  </span>
                  {PRICE_BANDS.map((band) => (
                    <FilterChip
                      key={band.id}
                      active={priceFilter === band.id}
                      onClick={() => setPriceFilter(band.id)}
                    >
                      {band.label}
                    </FilterChip>
                  ))}
                </div>
                {filtersActive && (
                  <button
                    type="button"
                    onClick={clearRoomFilters}
                    className="text-xs font-semibold text-kisu-green underline-offset-2 hover:underline"
                  >
                    Clear filters
                  </button>
                )}
              </div>

              {filteredRooms.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-8 text-center">
                  <p className="font-semibold text-gray-900">No rooms match these filters</p>
                  <p className="mt-1 text-sm text-gray-500">
                    Try a different room type or price range.
                  </p>
                  <button
                    type="button"
                    onClick={clearRoomFilters}
                    className="mt-3 rounded-lg bg-kisu-green px-4 py-2 text-sm font-medium text-white hover:bg-kisu-green-dark"
                  >
                    Show all rooms
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {filteredRooms.map((room) => (
                    <RoomCard
                      key={room.id}
                      room={room}
                      onClick={() => openRoom(room)}
                      onImageClick={() => openRoom(room)}
                      showBookmarkButton={false}
                      isAuthenticated={isAuthenticated}
                    />
                  ))}
                </div>
              )}
            </section>
          </article>
        )}
      </main>

      <RoomModal
        room={selectedRoom}
        isOpen={isModalOpen}
        onClose={closeRoom}
        isAuthenticated={isAuthenticated}
      />
    </div>
  );
};

export default PropertyPage;
