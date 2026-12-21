import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowRight, Building2, MapPin, MessageCircle, Share2, Store } from 'lucide-react';
import { toast } from 'sonner';
import {
  propertiesApi,
  roomsApi,
  userApi,
  type ManagerRole,
  type Property,
  type Room,
} from '@/lib/supabase';
import { usePageMeta } from '@/components/Seo';
import MiniSiteHeader from '@/components/MiniSiteHeader';
import RoomImage from '@/components/RoomImage';
import { shareLink, siteUrl } from '@/lib/share';

const phoneKey = (value: string) => (value || '').replace(/\D/g, '').slice(-9);
const money = (value: number) => Number(value || 0).toLocaleString('en-KE');

interface PortfolioProperty {
  property: Property;
  rooms: Room[];
  lowestPrice: number;
  coverImage: string | null;
  roomTypes: string[];
}

/**
 * Public property manager portfolio: /manager/<username>
 * Lists only verified properties that still have at least one verified vacant
 * room, matching the visibility rule used by the public property page.
 */
const ManagerPage = () => {
  const { username = '' } = useParams();
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<ManagerRole | null>(null);
  const [portfolio, setPortfolio] = useState<PortfolioProperty[]>([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setMissing(false);
    setLoadError(false);
    setDisplayName('');
    setRole(null);
    setPortfolio([]);

    Promise.all([
      userApi.getUserByUsername(username),
      propertiesApi.getProperties({ verification: true }),
      roomsApi.getRooms({ verification: true, status: 'vacant' }),
    ])
      .then(([userResult, propertyResult, roomResult]) => {
        if (cancelled) return;

        const user = userResult.data as {
          username: string;
          phone_number?: string;
          manager_role?: ManagerRole | null;
        } | null;

        if (userResult.error || !user) {
          setMissing(true);
          setLoading(false);
          return;
        }

        const userRole =
          user.manager_role === 'owner' || user.manager_role === 'sourcer'
            ? user.manager_role
            : null;
        setDisplayName(user.username);
        setRole(userRole);

        if (propertyResult.error || roomResult.error) {
          setLoadError(true);
          setLoading(false);
          return;
        }

        const key = phoneKey(user.phone_number || '');
        const activeRooms = ((roomResult.data || []) as Room[]).filter(
          (room) => room.verification && room.status === 'vacant'
        );

        const entries = ((propertyResult.data || []) as Property[])
          .filter((property) => phoneKey(property.user_phone) === key)
          .map((property) => {
            const propertyRooms = activeRooms.filter(
              (room) => room.property_id === property.id
            );
            const coverImage =
              property.shared_images?.find((image) => image?.url?.trim())?.url ||
              propertyRooms.flatMap((room) => room.images || []).find(Boolean) ||
              null;
            const lowestPrice = propertyRooms.length
              ? Math.min(...propertyRooms.map((room) => Number(room.price) || 0))
              : 0;
            const roomTypes = Array.from(
              new Set(propertyRooms.map((room) => room.room_type).filter(Boolean))
            );

            return { property, rooms: propertyRooms, lowestPrice, coverImage, roomTypes };
          })
          .filter((entry) => entry.rooms.length > 0);

        setPortfolio(entries);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setMissing(true);
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [username]);

  const totalVacant = useMemo(
    () => portfolio.reduce((sum, entry) => sum + entry.rooms.length, 0),
    [portfolio]
  );

  const lowestOverall = useMemo(() => {
    const prices = portfolio
      .map((entry) => entry.lowestPrice)
      .filter((price) => Number.isFinite(price) && price > 0);
    return prices.length ? Math.min(...prices) : 0;
  }, [portfolio]);

  usePageMeta({
    title:
      displayName && role === 'owner'
        ? `${displayName} — Properties & rooms | HomeRentin`
        : displayName && role === 'sourcer'
          ? `${displayName} — Sourced rooms | HomeRentin`
          : 'Property manager | HomeRentin',
    description:
      displayName && role === 'owner'
        ? `Browse all verified rental properties managed by ${displayName} on HomeRentin. Compare available rooms, prices and shared facilities in Kisii.`
        : 'View verified rental properties and available rooms on HomeRentin.',
    path: `/manager/${encodeURIComponent(username)}`,
    image: portfolio[0]?.coverImage || undefined,
  });

  const sharePortfolio = async () => {
    const name = displayName || username;
    const result = await shareLink({
      title: `${name}'s properties | HomeRentin`,
      text: `See all properties managed by ${name} on HomeRentin.`,
      url: siteUrl(`/manager/${encodeURIComponent(username)}`),
    });
    if (result === 'shared') toast.success('Property page shared.');
    else if (result === 'copied') toast.success('Property page link copied to clipboard.');
    else if (result === 'unavailable') toast.error('Could not share this property page.');
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-gray-50 pb-12">
      <MiniSiteHeader />

      <main className="mx-auto w-full max-w-7xl px-3 py-5 sm:px-6 sm:py-6">
        {loading && (
          <div className="py-16 text-center text-gray-600">Loading properties…</div>
        )}

        {missing && (
          <div className="mx-auto max-w-xl py-16 text-center">
            <h1 className="mb-2 text-2xl font-bold text-gray-900">Page not found</h1>
            <p className="mb-4 text-gray-600">This property manager page does not exist.</p>
            <Link to="/" className="font-medium text-kisu-green">
              Browse rooms in Kisii
            </Link>
          </div>
        )}

        {!loading && !missing && displayName && role === 'sourcer' && (
          <div className="mx-auto max-w-xl py-16 text-center">
            <Store className="mx-auto h-10 w-10 text-purple-500" />
            <h1 className="mb-2 mt-3 text-2xl font-bold text-gray-900">
              {displayName} is a sourcer
            </h1>
            <p className="mb-5 text-gray-600">
              This account shares independent sourced rooms, not a property portfolio.
            </p>
            <Link
              to={`/u/${encodeURIComponent(displayName)}`}
              className="inline-flex items-center gap-2 rounded-lg bg-kisu-green px-4 py-2 font-medium text-white hover:bg-kisu-green-dark"
            >
              View sourced rooms
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        )}

        {!loading && !missing && displayName && role === null && (
          <div className="mx-auto max-w-xl py-16 text-center">
            <Building2 className="mx-auto h-10 w-10 text-gray-300" />
            <h1 className="mb-2 mt-3 text-2xl font-bold text-gray-900">
              No property manager page yet
            </h1>
            <p className="mb-5 text-gray-600">
              {displayName} has not chosen the property manager niche yet.
            </p>
            <Link to="/" className="font-medium text-kisu-green">
              Browse available rooms
            </Link>
          </div>
        )}

        {!loading && !missing && displayName && role === 'owner' && (
          <>
            <section className="overflow-hidden rounded-3xl border border-green-100 bg-gradient-to-br from-kisu-green via-emerald-700 to-teal-700 px-5 py-7 text-white shadow-sm sm:px-8">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold uppercase tracking-wide">
                    <Building2 className="h-3.5 w-3.5" />
                    Property manager
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
                    {portfolio.length} propert{portfolio.length === 1 ? 'y' : 'ies'}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
                    {totalVacant} available room{totalVacant === 1 ? '' : 's'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={sharePortfolio}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Share page
                </button>
              </div>

              <h1 className="mt-4 max-w-2xl text-3xl font-bold leading-tight sm:text-4xl">
                Properties managed by {displayName}
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-white/85 sm:text-base">
                Compare every verified property in one place, then open the one you like to see its
                available rooms, shared facilities and house rules.
                {lowestOverall > 0
                  ? ` Available rooms from KES ${money(lowestOverall)} per month.`
                  : ''}
              </p>
            </section>

            <div className="mt-4 flex items-start gap-2 rounded-xl border border-green-100 bg-green-50 p-3 text-xs text-green-900">
              <Building2 className="mt-0.5 h-4 w-4 shrink-0" />
              <p>
                Every property and room here is verified by HomeRentin. HomeRentin arranges the
                viewing, payment and move-in for each listing.
              </p>
            </div>

            <section className="mt-6">
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-gray-900">Properties</h2>
                <span className="text-xs text-gray-500">
                  {portfolio.length} available
                </span>
              </div>

              {loadError ? (
                <div className="rounded-2xl border border-red-100 bg-red-50 p-8 text-center">
                  <p className="font-semibold text-red-800">Could not load these properties</p>
                  <p className="mt-1 text-sm text-red-700">
                    Check your connection and try again.
                  </p>
                  <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="mt-3 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
                  >
                    Try again
                  </button>
                </div>
              ) : portfolio.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-10 text-center">
                  <Building2 className="mx-auto h-9 w-9 text-gray-300" />
                  <p className="mt-2 text-lg font-semibold text-gray-900">
                    No available properties right now
                  </p>
                  <p className="mt-1 text-sm text-gray-500">
                    A property is shown here only when it is verified and has at least one
                    available room. Check back soon.
                  </p>
                  <Link
                    to="/"
                    className="mt-3 inline-block rounded-lg bg-kisu-green px-4 py-2 text-sm font-medium text-white"
                  >
                    Browse all rooms
                  </Link>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {portfolio.map(({ property, rooms: vacantRooms, lowestPrice, coverImage, roomTypes }) => (
                    <article
                      key={property.id}
                      className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm transition-shadow hover:shadow-md"
                    >
                      <Link
                        to={`/property/${encodeURIComponent(property.public_slug)}`}
                        className="block"
                        aria-label={`Open ${property.name}`}
                      >
                        <RoomImage
                          src={coverImage}
                          alt={property.name}
                          containerClassName="aspect-[16/10] w-full"
                        />
                      </Link>

                      <div className="p-4">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-base font-bold text-gray-900">{property.name}</h3>
                          <span className="shrink-0 rounded-full border border-green-200 bg-green-50 px-2 py-0.5 text-[10px] font-semibold text-green-700">
                            {vacantRooms.length} available
                          </span>
                        </div>
                        <p className="mt-1 flex items-center gap-1 text-xs text-gray-500">
                          <MapPin className="h-3.5 w-3.5 shrink-0" />
                          {property.location || 'Kisii'}
                        </p>
                        {property.description && (
                          <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-gray-600">
                            {property.description}
                          </p>
                        )}

                        {roomTypes.length > 0 && (
                          <div className="mt-3 flex flex-wrap gap-1">
                            {roomTypes.map((type) => (
                              <span
                                key={type}
                                className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-medium capitalize text-gray-600"
                              >
                                {type}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="mt-3 flex items-center justify-between gap-2 border-t border-gray-100 pt-3">
                          <div>
                            {lowestPrice > 0 && (
                              <>
                                <p className="text-sm font-bold text-kisu-green">
                                  KES {money(lowestPrice)}
                                </p>
                                <p className="text-[10px] text-gray-500">Starting from / month</p>
                              </>
                            )}
                          </div>
                          <Link
                            to={`/property/${encodeURIComponent(property.public_slug)}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-kisu-green px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-kisu-green-dark"
                          >
                            View property
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Link>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <div className="mt-8 rounded-2xl border border-gray-200 bg-white p-5 text-center">
              <p className="text-sm font-semibold text-gray-900">Need help choosing?</p>
              <p className="mt-1 text-sm text-gray-500">
                HomeRentin handles the viewing and move-in for every property. The KES 500 platform
                fee is included in the deposit.
              </p>
              <a
                href={`https://wa.me/254182544098?text=${encodeURIComponent(
                  `Hi HomeRentin, I saw ${displayName}'s property page. Please help me choose a room.`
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
    </div>
  );
};

export default ManagerPage;
