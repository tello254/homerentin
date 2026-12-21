import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, Building2, MapPin, MessageCircle, Search, Store } from 'lucide-react';
import { roomsApi, userApi, type Room } from '@/lib/supabase';
import { usePageMeta } from '@/components/Seo';
import MiniSiteHeader from '@/components/MiniSiteHeader';
import RoomCard from '@/components/RoomCard';
import RoomModal from '@/components/RoomModal';

const phoneKey = (value: string) => (value || '').replace(/\D/g, '').slice(-9);

const HustlerPage = () => {
  const { username = '' } = useParams();
  const [displayName, setDisplayName] = useState('');
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [isOwnerAccount, setIsOwnerAccount] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isAuthenticated] = useState(() => !!localStorage.getItem('currentUser'));

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setMissing(false);
    setIsOwnerAccount(false);
    setDisplayName('');
    setRooms([]);

    // Load the sourcer and the vacant rooms at the same time.
    Promise.all([
      userApi.getUserByUsername(username),
      roomsApi.getRooms({ verification: true, status: 'vacant' }),
    ]).then(([userResult, roomResult]) => {
      if (cancelled) return;

      if (userResult.error || !userResult.data) {
        setMissing(true);
        setLoading(false);
        return;
      }

      const user = userResult.data as {
        username: string;
        phone_number?: string;
        manager_role?: 'sourcer' | 'owner' | null;
      };
      setDisplayName(user.username);

      // Property managers have a portfolio page, not a sourced-listings page.
      if (user.manager_role === 'owner') {
        setIsOwnerAccount(true);
        setLoading(false);
        return;
      }

      const key = phoneKey(user.phone_number || '');
      const sourced = (roomResult.data || []).filter(
        (room) =>
          phoneKey(room.user_phone || '') === key && room.listing_source === 'hustler'
      );
      setRooms(sourced);
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [username]);

  const locations = useMemo(() => {
    const seen = new Map<string, string>();
    rooms.forEach((room) => {
      const location = (room.location || '').replace(/\s+/g, ' ').trim();
      if (location && !seen.has(location.toLowerCase())) {
        seen.set(location.toLowerCase(), location);
      }
    });
    return Array.from(seen.values()).slice(0, 5);
  }, [rooms]);

  usePageMeta({
    title: displayName
      ? `More rooms by ${displayName} | HomeRentin`
      : 'Sourced rentals | HomeRentin',
    description: displayName
      ? `Independent rental rooms sourced by ${displayName} in Kisii. Arrange a viewing through HomeRentin.`
      : 'Independent rental rooms sourced through HomeRentin.',
    path: `/u/${encodeURIComponent(username)}`,
    image: rooms[0]?.images?.[0],
  });

  const handleRoomClick = (room: Room) => {
    setSelectedRoom(room);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setSelectedRoom(null);
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-gray-50 pb-12">
      <MiniSiteHeader />

      <main className="mx-auto w-full max-w-7xl px-3 py-5 sm:px-6 sm:py-6">
        {loading && (
          <div className="py-16 text-center text-gray-600">Loading sourced listings…</div>
        )}

        {missing && (
          <div className="mx-auto max-w-xl py-16 text-center">
            <h1 className="mb-2 text-2xl font-bold text-gray-900">Page not found</h1>
            <p className="mb-4 text-gray-600">This sourcer page does not exist.</p>
            <Link to="/" className="font-medium text-kisu-green">
              Browse rooms in Kisii
            </Link>
          </div>
        )}

        {!loading && !missing && isOwnerAccount && displayName && (
          <div className="mx-auto max-w-xl py-16 text-center">
            <Building2 className="mx-auto h-10 w-10 text-kisu-green" />
            <h1 className="mb-2 mt-3 text-2xl font-bold text-gray-900">
              {displayName} is a property manager
            </h1>
            <p className="mb-5 text-gray-600">
              This account shares whole properties and their available rooms, not independent sourced
              listings.
            </p>
            <Link
              to={`/manager/${encodeURIComponent(displayName)}`}
              className="inline-flex items-center gap-2 rounded-lg bg-kisu-green px-4 py-2 font-medium text-white hover:bg-kisu-green-dark"
            >
              View their properties
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        )}

        {!missing && !isOwnerAccount && displayName && (
          <>
            <section className="overflow-hidden rounded-3xl border border-purple-100 bg-gradient-to-br from-purple-700 via-purple-600 to-fuchsia-600 px-5 py-8 text-white shadow-sm sm:px-8">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold uppercase tracking-wide">
                  <Store className="h-3.5 w-3.5" />
                  Sourced listings
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
                  {rooms.length} available room{rooms.length === 1 ? '' : 's'}
                </span>
              </div>

              <h1 className="mt-4 max-w-2xl text-3xl font-bold leading-tight sm:text-4xl">
                More rooms by {displayName}
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-white/85 sm:text-base">
                These are independent rooms sourced from different landlords — not one compound.
                HomeRentin arranges the viewing, payment and move-in for every listing.
              </p>

              {locations.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {locations.map((location) => (
                    <span
                      key={location}
                      className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white/90"
                    >
                      <MapPin className="h-3 w-3" />
                      {location}
                    </span>
                  ))}
                </div>
              )}
            </section>

            <div className="mt-4 flex items-start gap-2 rounded-xl border border-purple-100 bg-purple-50 p-3 text-xs text-purple-800">
              <Search className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                Looking for a room? Chat with HomeRentin and mention the room ID from any listing
                below.
              </p>
            </div>

            <section className="mt-6">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-gray-900">Available rooms</h2>
                <span className="text-xs text-gray-500">
                  {rooms.length} listing{rooms.length === 1 ? '' : 's'}
                </span>
              </div>

              {rooms.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-10 text-center">
                  <p className="text-lg font-semibold text-gray-900">No available rooms right now</p>
                  <p className="mt-1 text-sm text-gray-500">
                    {displayName} has no available sourced rooms at the moment. Check back soon.
                  </p>
                  <Link
                    to="/"
                    className="mt-3 inline-block rounded-lg bg-kisu-green px-4 py-2 text-sm font-medium text-white"
                  >
                    Browse all rooms
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {rooms.map((room) => (
                    <RoomCard
                      key={room.id}
                      room={room}
                      onClick={() => handleRoomClick(room)}
                      onImageClick={() => handleRoomClick(room)}
                      showBookmarkButton={false}
                      isAuthenticated={isAuthenticated}
                    />
                  ))}
                </div>
              )}
            </section>

            <div className="mt-8 rounded-2xl border border-gray-200 bg-white p-5 text-center">
              <p className="text-sm font-semibold text-gray-900">Want a viewing?</p>
              <p className="mt-1 text-sm text-gray-500">
                HomeRentin handles the viewing and move-in. The KES 500 platform fee is included in
                the deposit.
              </p>
              <a
                href={`https://wa.me/254182544098?text=${encodeURIComponent(
                  `Hi HomeRentin, I saw ${displayName}'s sourced listings. Please help me find a room.`
                )}`}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-flex items-center justify-center gap-2 rounded-lg bg-green-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-green-700"
              >
                <MessageCircle className="h-4 w-4" />
                Chat with HomeRentin
              </a>
            </div>
          </>
        )}
      </main>

      <RoomModal
        room={selectedRoom}
        isOpen={isModalOpen}
        onClose={closeModal}
        isAuthenticated={isAuthenticated}
      />
    </div>
  );
};

export default HustlerPage;
