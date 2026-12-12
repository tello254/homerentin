import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, MapPin, MessageCircle, Search } from 'lucide-react';
import { roomsApi, userApi, type Room } from '@/lib/supabase';
import { usePageMeta } from '@/components/Seo';
import RoomImage from '@/components/RoomImage';

const phoneKey = (value: string) => (value || '').replace(/\D/g, '').slice(-9);

const HustlerPage = () => {
  const { username = '' } = useParams();
  const [displayName, setDisplayName] = useState('');
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setMissing(false);

    userApi.getUserByUsername(username).then(async ({ data: user, error }) => {
      if (cancelled) return;
      if (error || !user) {
        setMissing(true);
        setLoading(false);
        return;
      }

      setDisplayName(user.username);

      const { data } = await roomsApi.getRooms({ verification: true, status: 'vacant' });
      if (cancelled) return;

      const key = phoneKey(user.phone_number || '');
      const sourced = (data || []).filter(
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

  usePageMeta({
    title: displayName
      ? `Random rentals sourced by ${displayName} | HomeRentin`
      : 'Sourced rentals | HomeRentin',
    description: displayName
      ? `Independent rental rooms sourced by ${displayName} in Kisii. Arrange a viewing through HomeRentin.`
      : 'Independent rental rooms sourced through HomeRentin.',
    path: `/u/${encodeURIComponent(username)}`,
    image: rooms[0]?.images?.[0],
  });

  return (
    <div className="min-h-screen bg-gray-50 pb-12">
      <header className="bg-kisu-green px-4 py-3 text-white">
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <Link to="/" className="inline-flex items-center gap-1 text-sm font-medium hover:underline">
            <ArrowLeft className="h-4 w-4" />
            All rooms
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-6">
        {loading && <p className="text-gray-600">Loading listings…</p>}

        {missing && (
          <div>
            <h1 className="mb-2 text-2xl font-bold text-gray-900">Page not found</h1>
            <p className="mb-4 text-gray-600">This sourcer page does not exist.</p>
            <Link to="/" className="font-medium text-kisu-green">Browse rooms in Kisii</Link>
          </div>
        )}

        {!missing && displayName && (
          <>
            <p className="text-sm font-semibold uppercase tracking-wide text-purple-700">
              Hustler / sourced listings
            </p>
            <h1 className="mt-1 text-2xl font-bold text-gray-900">
              Random rentals by {displayName}
            </h1>
            <p className="mt-2 max-w-xl text-sm text-gray-600">
              These rooms were sourced from different landlords. They are not part of one compound.
              Each listing is independent, and HomeRentin arranges the viewing and payment.
            </p>

            <div className="mt-4 rounded-xl border border-purple-100 bg-purple-50 p-3 text-xs text-purple-800">
              <Search className="mr-1 inline h-3.5 w-3.5" />
              Looking for a room? Chat with HomeRentin and mention the room ID.
            </div>

            <section className="mt-6">
              <h2 className="text-lg font-semibold text-gray-900">Available rooms</h2>
              {rooms.length === 0 ? (
                <p className="mt-2 rounded-xl border border-dashed border-gray-200 bg-white p-6 text-center text-sm text-gray-500">
                  No vacant sourced rooms right now. Check back soon.
                </p>
              ) : (
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  {rooms.map((room) => (
                    <Link
                      key={room.id}
                      to={`/room/${encodeURIComponent(room.room_id)}`}
                      className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm transition-shadow hover:shadow-md"
                    >
                      <RoomImage
                        src={room.images?.[0] || null}
                        alt={room.title}
                        containerClassName="aspect-[4/3] w-full"
                      />
                      <div className="p-3">
                        <h3 className="truncate font-semibold text-gray-900">{room.title}</h3>
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-gray-500">
                          <MapPin className="h-3 w-3" />
                          {room.location || 'Kisii'}
                        </p>
                        <p className="mt-1 font-bold text-kisu-green">
                          KES {room.price.toLocaleString()}
                          <span className="text-xs font-normal text-gray-500">
                            /{room.payment_type === 'monthly' ? 'month' : room.payment_type}
                          </span>
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </section>

            <a
              href={`https://wa.me/254182544098?text=${encodeURIComponent(
                `Hi HomeRentin, I saw ${displayName}'s sourced listings. Please help me find a room.`
              )}`}
              target="_blank"
              rel="noreferrer"
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-green-600 px-4 py-3 font-medium text-white hover:bg-green-700"
            >
              <MessageCircle className="h-5 w-5" />
              Chat with HomeRentin
            </a>
          </>
        )}
      </main>
    </div>
  );
};

export default HustlerPage;
