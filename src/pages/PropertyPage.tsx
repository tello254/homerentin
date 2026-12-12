import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  MapPin,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
} from 'lucide-react';
import { propertiesApi, type Property, type Room } from '@/lib/supabase';
import { usePageMeta } from '@/components/Seo';
import RoomImage from '@/components/RoomImage';
import RoomCard from '@/components/RoomCard';
import RoomModal from '@/components/RoomModal';

const PropertyPage = () => {
  const { slug = '' } = useParams();
  const [property, setProperty] = useState<Property | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isAuthenticated] = useState(() => !!localStorage.getItem('currentUser'));

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setMissing(false);
    setUnavailable(false);
    setProperty(null);
    setRooms([]);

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

  const heroImage = useMemo(() => {
    const shared = property?.shared_images?.[0]?.url;
    if (shared) return shared;
    return rooms.find((room) => room.images?.[0])?.images?.[0] || null;
  }, [property, rooms]);

  const lowestPrice = useMemo(
    () => (rooms.length > 0 ? Math.min(...rooms.map((room) => room.price)) : 0),
    [rooms]
  );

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

  // Warm the hero image as soon as we know its URL.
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
    <div className="min-h-screen bg-gray-50 pb-12">
      <header className="bg-kisu-green px-4 py-3 text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <Link to="/" className="inline-flex items-center gap-1 text-sm font-medium hover:underline">
            <ArrowLeft className="h-4 w-4" />
            All rooms
          </Link>
          <Link to="/" className="flex items-center gap-2">
            <img
              src="/newlogo-homerentinn.png"
              alt="HomeRentin"
              className="h-9 w-auto object-contain"
            />
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {loading && (
          <div className="space-y-4">
            <div className="aspect-[16/9] w-full animate-pulse rounded-2xl bg-gray-200" />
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
              <div className="relative">
                <RoomImage
                  src={heroImage}
                  alt={property.name}
                  containerClassName="aspect-[16/9] w-full sm:aspect-[21/9]"
                  eager
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-4 text-white sm:p-6">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide backdrop-blur">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    HomeRentin managed property
                  </span>
                  <h1 className="mt-2 text-2xl font-bold leading-tight sm:text-4xl">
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
              </div>

              <div className="grid grid-cols-3 divide-x border-t border-gray-100">
                <div className="px-3 py-3 text-center">
                  <p className="text-xl font-bold text-gray-900">{rooms.length}</p>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                    Unoccupied rooms
                  </p>
                </div>
                <div className="px-3 py-3 text-center">
                  <p className="text-xl font-bold text-kisu-green">
                    KES {lowestPrice.toLocaleString()}
                  </p>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                    Starting from
                  </p>
                </div>
                <div className="px-3 py-3 text-center">
                  <p className="text-xl font-bold text-gray-900">
                    {property.shared_images?.length || 0}
                  </p>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                    Shared facilities
                  </p>
                </div>
              </div>
            </section>

            <div className="mt-5 grid gap-5 lg:grid-cols-[1.6fr_1fr]">
              <div className="space-y-5">
                {property.description && (
                  <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                    <h2 className="flex items-center gap-2 text-lg font-semibold text-gray-900">
                      <Sparkles className="h-5 w-5 text-kisu-green" />
                      About this property
                    </h2>
                    <p className="mt-2 leading-relaxed text-gray-700">{property.description}</p>
                  </section>
                )}

                {property.shared_images && property.shared_images.length > 0 && (
                  <section className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
                    <h2 className="text-lg font-semibold text-gray-900">Shared facilities</h2>
                    <p className="mb-3 text-sm text-gray-500">
                      Everything the tenants of this property share.
                    </p>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      {property.shared_images.map((image, index) => (
                        <figure
                          key={`${image.url}-${index}`}
                          className="overflow-hidden rounded-xl border bg-gray-50"
                        >
                          <RoomImage
                            src={image.url}
                            alt={image.caption || `Shared facility ${index + 1}`}
                            containerClassName="aspect-[4/3] w-full"
                          />
                          {image.caption && (
                            <figcaption className="px-2 py-1.5 text-xs font-medium text-gray-600">
                              {image.caption}
                            </figcaption>
                          )}
                        </figure>
                      ))}
                    </div>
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
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-900">
                    <Users className="h-4 w-4 text-kisu-green" />
                    Managed through HomeRentin
                  </h2>
                  <p className="mt-2 flex items-start gap-2 text-xs text-gray-600">
                    <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-kisu-green" />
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
                  {rooms.length} room{rooms.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {rooms.map((room) => (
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
