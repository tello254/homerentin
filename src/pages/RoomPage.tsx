import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MapPin, Phone, MessageCircle, Building2, Share2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { roomsApi, propertiesApi, type Room, type Property } from '@/lib/supabase';
import { usePageMeta } from '@/components/Seo';
import SourceLink from '@/components/SourceLink';
import RoomImage from '@/components/RoomImage';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { shareLink, siteUrl } from '@/lib/share';

const RoomPage = () => {
  const { roomId = '' } = useParams();
  const [room, setRoom] = useState<Room | null>(null);
  const [property, setProperty] = useState<Property | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  // Guests can browse the listing, but must sign in to contact HomeRentin
  const [isAuthenticated] = useState(() => !!localStorage.getItem('currentUser'));
  const [showAuthPrompt, setShowAuthPrompt] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setMissing(false);
    roomsApi.getRoomByCode(decodeURIComponent(roomId)).then(({ data, error }) => {
      if (cancelled) return;
      if (error || !data) {
        setRoom(null);
        setMissing(true);
      } else {
        setRoom(data as Room);
        if ((data as Room).property_id) {
          propertiesApi.getPropertyById((data as Room).property_id as string).then(({ data: prop }) => {
            if (!cancelled) setProperty(prop && prop.verification ? prop : null);
          });
        } else {
          setProperty(null);
        }
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [roomId]);

  const title = room
    ? `${room.title} — KES ${room.price.toLocaleString()} | HomeRentin`
    : missing
      ? 'Room not found | HomeRentin'
      : 'Room listing | HomeRentin';
  const description = room
    ? `${room.room_type} in ${room.location || 'Kisii'} for KES ${room.price.toLocaleString()}. ${room.distance_from_campus ? `${room.distance_from_campus} from campus. ` : ''}${room.additional_info || 'View photos and arrange a viewing through HomeRentin.'}`.slice(0, 160)
    : 'This HomeRentin listing could not be found.';
  const image = room?.images?.find((src) => src.startsWith('http')) ;

  usePageMeta({
    title,
    description,
    path: `/room/${encodeURIComponent(roomId)}`,
    image,
  });

  useEffect(() => {
    if (!room) return;
    const data = {
      '@context': 'https://schema.org',
      '@type': 'Accommodation',
      name: room.title,
      description: room.additional_info || description,
      url: `https://homerentin.netlify.app/room/${encodeURIComponent(room.room_id)}`,
      address: {
        '@type': 'PostalAddress',
        addressLocality: room.location || 'Kisii',
        addressRegion: 'Kisii County',
        addressCountry: 'KE',
      },
      offers: {
        '@type': 'Offer',
        price: room.price,
        priceCurrency: 'KES',
        availability:
          room.status === 'vacant'
            ? 'https://schema.org/InStock'
            : 'https://schema.org/OutOfStock',
      },
    };
    let script = document.getElementById('room-jsonld') as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = 'room-jsonld';
      script.type = 'application/ld+json';
      document.head.appendChild(script);
    }
    script.textContent = JSON.stringify(data);
    return () => {
      script?.remove();
    };
  }, [room, description]);

  const callLandlord = () => {
    if (!isAuthenticated) {
      setShowAuthPrompt(true);
      return;
    }
    // Tenants are connected to HomeRentin, not directly to the landlord.
    window.location.href = 'tel:+254703209997';
  };

  const openWhatsApp = () => {
    if (!room) return;
    if (!isAuthenticated) {
      setShowAuthPrompt(true);
      return;
    }
    const message = `Hi There!!, i am interested in the house id "${room.room_id}" please can you help me acquire it?`;
    window.open(`https://wa.me/254182544098?text=${encodeURIComponent(message)}`, '_blank');
  };

  const shareRoom = async () => {
    if (!room) return;
    const result = await shareLink({
      title: `${room.title} — KES ${room.price.toLocaleString()} | HomeRentin`,
      text: `${room.title} in ${room.location || 'Kisii'} on HomeRentin.`,
      url: siteUrl(`/room/${encodeURIComponent(room.room_id)}`),
    });
    if (result === 'shared') toast.success('Room link shared.');
    else if (result === 'copied') toast.success('Room link copied to clipboard.');
    else if (result === 'unavailable') toast.error('Could not share this room link.');
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="flex items-center justify-between gap-3 bg-kisu-green px-4 py-3 text-white">
        <Link to="/" className="text-sm font-medium underline-offset-2 hover:underline">
          All rooms
        </Link>
        {room && (
          <button
            type="button"
            onClick={shareRoom}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/25"
          >
            <Share2 className="h-3.5 w-3.5" />
            Share room
          </button>
        )}
      </header>
      <main className="max-w-2xl mx-auto px-4 py-6">
        {loading && <p className="text-gray-600">Loading listing…</p>}
        {missing && (
          <div>
            <h1 className="text-2xl font-bold text-gray-900 mb-2">Listing not found</h1>
            <p className="text-gray-600 mb-4">This room is unavailable or has not been approved yet.</p>
            <Link to="/" className="text-kisu-green font-medium">Browse rooms in Kisii</Link>
          </div>
        )}
        {room && (
          <article>
            <RoomImage
              src={room.images?.[0] || null}
              alt={room.title}
              containerClassName="mb-4 aspect-[4/3] w-full rounded-xl"
              eager
            />
            <p className="text-sm text-gray-500 mb-1">ID {room.room_id}</p>
            {room.is_verified && (
              <span className="mb-2 mr-1 inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
                <ShieldCheck className="h-3.5 w-3.5" />
                Verified
              </span>
            )}
            {room.listing_source === 'hustler' && (
              <span className="mb-2 inline-flex items-center rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-xs font-semibold text-purple-700">
                Sourced listing · arranged by HomeRentin
              </span>
            )}
            <h1 className="text-2xl font-bold text-gray-900">{room.title}</h1>
            <p className="text-kisu-green text-xl font-bold mt-2">KES {room.price.toLocaleString()}</p>
            <p className="flex items-center text-gray-700 mt-2">
              <MapPin className="w-4 h-4 mr-1" />
              {room.location || 'Kisii'} · {room.room_type} ·{' '}
              {room.status === 'vacant'
                ? 'Available'
                : room.status === 'occupied'
                  ? 'Unavailable'
                  : room.status}
            </p>
            {(room.distance_from_campus || room.time_from_campus) && (
              <p className="text-gray-600 mt-1">
                {room.distance_from_campus} from campus
                {room.time_from_campus ? ` · ${room.time_from_campus}` : ''}
              </p>
            )}
            {room.additional_info && (
              <p className="text-gray-700 mt-4 leading-relaxed">{room.additional_info}</p>
            )}
            {room.listing_source === 'hustler' && (
              <SourceLink userPhone={room.user_phone} className="mt-4" />
            )}
            {property && room.listing_source !== 'hustler' && (
              <Link
                to={`/property/${encodeURIComponent(property.public_slug)}`}
                className="mt-4 flex items-center gap-3 rounded-xl border border-kisu-green/20 bg-white p-3 shadow-sm hover:bg-green-50/50"
              >
                <span className="rounded-lg bg-green-50 p-2 text-kisu-green">
                  <Building2 className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-gray-900">
                    More rooms at {property.name}
                  </span>
                  <span className="block text-xs text-gray-500">
                    Shared facilities, house rules and other available rooms.
                  </span>
                </span>
              </Link>
            )}
            <div className="flex gap-2 mt-6">
              <button
                type="button"
                onClick={callLandlord}
                className="flex-1 bg-kisu-green text-white py-2 px-4 rounded-lg font-medium flex items-center justify-center gap-2"
              >
                <Phone className="w-4 h-4" />
                Contact
              </button>
              <button
                type="button"
                onClick={openWhatsApp}
                className="flex-1 bg-green-600 text-white py-2 px-4 rounded-lg font-medium flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                WhatsApp
              </button>
            </div>
          </article>
        )}
      </main>
      {/* Sign-in prompt shown when guests try to contact HomeRentin */}
      <Dialog open={showAuthPrompt} onOpenChange={setShowAuthPrompt}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-center text-xl">Sign in to contact HomeRentin</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-gray-600 text-center">
            Browsing is free! Create a free account or log in to call or WhatsApp HomeRentin about this room.
          </p>
          <div className="flex gap-2 mt-2">
            <Button asChild variant="outline" className="flex-1">
              <Link to="/login" onClick={() => setShowAuthPrompt(false)}>Log In</Link>
            </Button>
            <Button asChild className="flex-1 bg-kisu-green hover:bg-kisu-green-dark text-white">
              <Link to="/login" onClick={() => setShowAuthPrompt(false)}>Sign Up</Link>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default RoomPage;
