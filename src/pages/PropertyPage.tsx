import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Building2, MapPin, MessageCircle, ShieldCheck } from 'lucide-react';
import { propertiesApi, roomsApi, type Property, type Room } from '@/lib/supabase';
import { usePageMeta } from '@/components/Seo';
import RoomImage from '@/components/RoomImage';

const PropertyPage = () => {
  const { slug = '' } = useParams();
  const [property, setProperty] = useState<Property | null>(null);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setMissing(false);

    propertiesApi.getPropertyBySlug(slug).then(async ({ data, error }) => {
      if (cancelled) return;
      if (error || !data) {
        setProperty(null);
        setMissing(true);
        setLoading(false);
        return;
      }

      setProperty(data);
      const { data: roomData } = await roomsApi.getRooms({
        property_id: data.id,
        verification: true,
        status: 'vacant',
      });
      if (cancelled) return;
      setRooms(roomData || []);
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [slug]);

  usePageMeta({
    title: property ? `${property.name} — rooms in ${property.location || 'Kisii'} | HomeRentin` : 'Rental property | HomeRentin',
    description: property
      ? `${property.name} in ${property.location || 'Kisii'}. Shared facilities, house rules and ${rooms.length} unoccupied room${rooms.length === 1 ? '' : 's'}. Contact HomeRentin to arrange a viewing.`
      : 'View this rental property on HomeRentin.',
    path: `/property/${encodeURIComponent(slug)}`,
    image: property?.shared_images?.[0]?.url,
  });

  const whatsappLink = property
    ? `https://wa.me/254182544098?text=${encodeURIComponent(
        `Hi HomeRentin, I am interested in ${property.name} (${property.location || 'Kisii'}). Please help me arrange a viewing.`
      )}`
    : '#';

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
        {loading && <p className="text-gray-600">Loading property…</p>}

        {missing && (
          <div>
            <h1 className="mb-2 text-2xl font-bold text-gray-900">Property not found</h1>
            <p className="mb-4 text-gray-600">
              This property page is unavailable or has not been approved yet.
            </p>
            <Link to="/" className="font-medium text-kisu-green">Browse rooms in Kisii</Link>
          </div>
        )}

        {property && (
          <article>
            {property.shared_images?.[0]?.url ? (
              <img
                src={property.shared_images[0].url}
                alt={property.name}
                className="mb-4 aspect-[16/9] w-full rounded-xl bg-gray-100 object-cover"
              />
            ) : (
              <div className="mb-4 flex aspect-[16/9] w-full items-center justify-center rounded-xl bg-gray-100">
                <Building2 className="h-10 w-10 text-gray-300" />
              </div>
            )}

            <p className="mb-1 flex items-center gap-1 text-sm font-medium text-kisu-green">
              <ShieldCheck className="h-4 w-4" />
              HomeRentin managed property
            </p>
            <h1 className="text-2xl font-bold text-gray-900">{property.name}</h1>
            <p className="mt-1 flex items-center gap-1 text-gray-700">
              <MapPin className="h-4 w-4" />
              {property.location || 'Kisii'}
              {property.distance_from_campus ? ` · ${property.distance_from_campus} from campus` : ''}
            </p>
            {property.description && (
              <p className="mt-3 leading-relaxed text-gray-700">{property.description}</p>
            )}

            {property.shared_images && property.shared_images.length > 0 && (
              <section className="mt-6">
                <h2 className="text-lg font-semibold text-gray-900">Shared facilities</h2>
                <p className="mb-3 text-sm text-gray-500">
                  Everything the tenants of this property share.
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {property.shared_images.map((image, index) => (
                    <figure key={`${image.url}-${index}`} className="overflow-hidden rounded-xl border bg-white">
                      <img
                        src={image.url}
                        alt={image.caption || `Shared facility ${index + 1}`}
                        className="aspect-[4/3] w-full object-cover"
                        loading="lazy"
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

            {property.rules && (
              <section className="mt-6">
                <h2 className="text-lg font-semibold text-gray-900">House rules</h2>
                <p className="mt-2 whitespace-pre-line rounded-xl border border-gray-100 bg-white p-4 text-sm text-gray-700">
                  {property.rules}
                </p>
              </section>
            )}

            <section className="mt-6">
              <h2 className="text-lg font-semibold text-gray-900">Available rooms</h2>
              <p className="mb-3 text-sm text-gray-500">
                Only unoccupied rooms are shown. Occupied rooms are hidden automatically.
              </p>

              {rooms.length === 0 ? (
                <p className="rounded-xl border border-dashed border-gray-200 bg-white p-6 text-center text-sm text-gray-500">
                  No unoccupied rooms at this property right now. Contact HomeRentin to ask about
                  upcoming vacancies.
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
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
                        <p className="text-xs capitalize text-gray-500">{room.room_type}</p>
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
              href={whatsappLink}
              target="_blank"
              rel="noreferrer"
              className="mt-6 flex w-full items-center justify-center gap-2 rounded-lg bg-green-600 px-4 py-3 font-medium text-white hover:bg-green-700"
            >
              <MessageCircle className="h-5 w-5" />
              Chat with HomeRentin about this property
            </a>
            <p className="mt-2 text-center text-xs text-gray-500">
              Viewings and payments are arranged through HomeRentin. The KES 500 platform fee is
              included in the deposit once you agree to move in.
            </p>
          </article>
        )}
      </main>
    </div>
  );
};

export default PropertyPage;
