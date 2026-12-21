import { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Edit,
  Trash2,
  Eye,
  EyeOff,
  LogOut,
  Users,
  Search,
  Building2,
  Home,
  BedDouble,
  Layers,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { roomsApi, propertiesApi } from '@/lib/supabase';
import type { Room, Property } from '@/lib/supabase';
import RoomEditModal from '@/components/RoomEditModal';
import RoomImage from '@/components/RoomImage';
import PropertyStatusBadge from '@/components/PropertyStatusBadge';
import {
  formatRelistClock,
  formatRelistCountdown,
  getPropertyRoomStats,
  getPropertyStatus,
  getRoomRelistState,
} from '@/lib/propertyStatus';
import { useNavigate } from 'react-router-dom';
import { DragDropContext, Droppable, Draggable, type DropResult } from 'react-beautiful-dnd';

interface AdminDashboardProps {
  onLogout: () => void;
  onViewModeChange: (mode: 'admin' | 'user') => void;
}

type ListingView = 'all' | 'properties' | 'independent';
type HideKey =
  | 'vacant'
  | 'occupied'
  | 'verified'
  | 'unverified'
  | 'single'
  | 'bedsitter'
  | 'properties';

interface StatCard {
  key: HideKey | 'total';
  label: string;
  value: number;
  icon: LucideIcon;
  color: string;
  hint: string;
}

const digitsOnly = (value?: string | null) => (value || '').replace(/\D/g, '');

const matchesRoomSearch = (room: Room, rawQuery: string) => {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return true;

  const queryDigits = digitsOnly(query);
  const textValues = [
    room.title,
    room.room_id,
    room.id,
    room.landlord_phone,
    room.user_phone,
  ];

  if (textValues.some((value) => (value || '').toLowerCase().includes(query))) {
    return true;
  }

  if (queryDigits.length >= 3) {
    const queryKey = queryDigits.length >= 9 ? queryDigits.slice(-9) : queryDigits;
    return [room.landlord_phone, room.user_phone, room.room_id].some((value) => {
      const digits = digitsOnly(value);
      return digits.includes(queryDigits) || digits.slice(-9) === queryKey;
    });
  }

  return false;
};

const matchesPropertySearch = (property: Property, rawQuery: string) => {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return true;

  if (
    [property.name, property.location, property.user_phone, property.public_slug].some(
      (value) => (value || '').toLowerCase().includes(query)
    )
  ) {
    return true;
  }

  const queryDigits = digitsOnly(query);
  if (queryDigits.length >= 3) {
    const queryKey = queryDigits.length >= 9 ? queryDigits.slice(-9) : queryDigits;
    const phone = digitsOnly(property.user_phone);
    return phone.includes(queryDigits) || phone.slice(-9) === queryKey;
  }

  return false;
};

const roomStatusLabel = (status: string) => {
  if (status === 'vacant') return 'Available';
  if (status === 'occupied') return 'Unavailable';
  return status.charAt(0).toUpperCase() + status.slice(1);
};

const AdminDashboard = ({ onLogout, onViewModeChange }: AdminDashboardProps) => {
  const navigate = useNavigate();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [reviewingProperty, setReviewingProperty] = useState<Property | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedRoom, setSelectedRoom] = useState<Room | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isCreateMode, setIsCreateMode] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [listingView, setListingView] = useState<ListingView>('all');
  const [hiddenFilters, setHiddenFilters] = useState<HideKey[]>([]);

  const fetchRooms = async () => {
    try {
      setLoading(true);
      const { data, error } = await roomsApi.getRooms();
      if (error) throw error;
      const sorted = (data || []).sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
      setRooms(sorted);
    } catch (err) {
      console.error('Failed to fetch rooms:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchProperties = async () => {
    try {
      const { data, error } = await propertiesApi.getProperties();
      if (error) throw error;
      setProperties(data || []);
    } catch (err) {
      console.error('Failed to fetch properties:', err);
    }
  };

  const handleApproveProperty = async (property: Property) => {
    try {
      const { error } = await propertiesApi.approveProperty(property.id);
      if (error) throw error;
      await fetchProperties();
      setReviewingProperty(null);
      const hasLiveRoom = rooms.some(
        (room) =>
          room.property_id === property.id && room.verification && room.status === 'vacant'
      );
      alert(
        hasLiveRoom
          ? 'Property page approved and live.'
          : 'Property page approved. It stays Offline until it has an approved, available room.'
      );
    } catch (err) {
      console.error('Failed to approve property:', err);
      alert('Failed to approve property');
    }
  };

  const handleDragEnd = async (result: DropResult) => {
    if (!result.destination) return;
    // Reordering while a search/filter is active would move invisible rooms.
    if (searchQuery.trim() || hiddenFilters.length > 0 || listingView !== 'all') return;

    const reordered = Array.from(rooms);
    const [removed] = reordered.splice(result.source.index, 1);
    reordered.splice(result.destination.index, 0, removed);
    setRooms(reordered.map((room, idx) => ({ ...room, position: idx + 1 })));

    for (let i = 0; i < reordered.length; i++) {
      try {
        await roomsApi.updateRoom(reordered[i].id, { position: i + 1 });
      } catch (err) {
        console.error('Failed to update room position:', err);
      }
    }
  };

  useEffect(() => {
    fetchRooms();
    fetchProperties();
  }, []);

  const propertyById = useMemo(
    () => new Map(properties.map((property) => [property.id, property])),
    [properties]
  );

  const stats = useMemo(
    () => ({
      total: rooms.length,
      vacant: rooms.filter((room) => room.status === 'vacant').length,
      occupied: rooms.filter((room) => room.status === 'occupied').length,
      verified: rooms.filter((room) => room.verification).length,
      unverified: rooms.filter((room) => !room.verification).length,
      single: rooms.filter((room) => room.room_type === 'single').length,
      bedsitter: rooms.filter((room) => room.room_type === 'bedsitter').length,
      properties: properties.length,
    }),
    [rooms, properties]
  );

  const isHidden = (key: HideKey) => hiddenFilters.includes(key);

  const toggleHidden = (key: HideKey) => {
    setHiddenFilters((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const filteredRooms = useMemo(() => {
    const baseRooms =
      listingView === 'independent'
        ? rooms.filter((room) => !room.property_id)
        : rooms;

    return baseRooms.filter((room) => {
      if (!matchesRoomSearch(room, searchQuery)) return false;
      if (hiddenFilters.includes('vacant') && room.status === 'vacant') return false;
      if (hiddenFilters.includes('occupied') && room.status === 'occupied') return false;
      if (hiddenFilters.includes('verified') && room.verification) return false;
      if (hiddenFilters.includes('unverified') && !room.verification) return false;
      if (hiddenFilters.includes('single') && room.room_type === 'single') return false;
      if (hiddenFilters.includes('bedsitter') && room.room_type === 'bedsitter') return false;
      return true;
    });
  }, [rooms, listingView, searchQuery, hiddenFilters]);

  const filteredProperties = useMemo(() => {
    if (listingView === 'independent' || hiddenFilters.includes('properties')) return [];

    return properties.filter((property) => {
      if (!searchQuery.trim()) return true;

      return (
        matchesPropertySearch(property, searchQuery) ||
        rooms.some(
          (room) =>
            room.property_id === property.id && matchesRoomSearch(room, searchQuery)
        )
      );
    });
  }, [properties, rooms, listingView, searchQuery, hiddenFilters]);

  const reviewPropertyRooms = useMemo(
    () =>
      reviewingProperty
        ? rooms.filter((room) => room.property_id === reviewingProperty.id)
        : [],
    [reviewingProperty, rooms]
  );

  const reviewPropertyStats = useMemo(
    () => getPropertyRoomStats(reviewPropertyRooms),
    [reviewPropertyRooms]
  );

  const reviewPropertyStatus = useMemo(
    () => (reviewingProperty ? getPropertyStatus(reviewingProperty, reviewPropertyRooms) : null),
    [reviewingProperty, reviewPropertyRooms]
  );

  const handleEditRoom = (room: Room) => {
    setSelectedRoom(room);
    setIsCreateMode(false);
    setIsEditModalOpen(true);
  };

  const handleCreateRoom = () => {
    setSelectedRoom(null);
    setIsCreateMode(true);
    setIsEditModalOpen(true);
  };

  const handleDeleteRoom = async (roomId: string) => {
    if (!confirm('Are you sure you want to delete this room?')) return;

    try {
      const { error } = await roomsApi.deleteRoom(roomId);
      if (error) throw error;
      await fetchRooms();
    } catch (err) {
      console.error('Failed to delete room:', err);
      alert('Failed to delete room');
    }
  };

  const handleApproveRoom = async (room: Room) => {
    try {
      // Admin approval is immediate: a vacant room goes live right away, while
      // an unapproved room set to occupied/pending waits until it is vacant.
      const { error } = await roomsApi.updateRoom(room.id, { verification: true });
      if (error) throw error;
      await fetchRooms();
      alert(
        room.status === 'vacant'
          ? 'Room approved and live now!'
          : 'Room approved. It will go live as soon as it is marked available.'
      );
    } catch (err) {
      console.error('Failed to approve room:', err);
      alert('Failed to approve room.');
    }
  };

  const handleModalClose = () => {
    setIsEditModalOpen(false);
    setSelectedRoom(null);
    setIsCreateMode(false);
  };

  const handleRoomSaved = () => {
    fetchRooms();
    handleModalClose();
  };

  const handleViewAsUser = () => {
    onViewModeChange('user');
    navigate('/');
  };

  const getStatusColor = (status: string) => {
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

  const getRoomTypeColor = (type: string) => {
    switch (type) {
      case 'bedsitter':
        return 'bg-purple-100 text-purple-800';
      case 'single':
        return 'bg-blue-100 text-blue-800';
      case 'apartment':
        return 'bg-indigo-100 text-indigo-800';
      case 'studio':
        return 'bg-pink-100 text-pink-800';
      case 'shared':
        return 'bg-teal-100 text-teal-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-blue-600"></div>
      </div>
    );
  }

  const statCards: StatCard[] = [
    {
      key: 'total',
      label: 'Total rooms',
      value: stats.total,
      icon: Home,
      color: 'text-blue-600',
      hint: 'Every room in the database',
    },
    {
      key: 'vacant',
      label: 'Available',
      value: stats.vacant,
      icon: Eye,
      color: 'text-green-600',
      hint: 'Hide available rooms',
    },
    {
      key: 'occupied',
      label: 'Unavailable',
      value: stats.occupied,
      icon: EyeOff,
      color: 'text-red-600',
      hint: 'Hide unavailable rooms',
    },
    {
      key: 'verified',
      label: 'Verified',
      value: stats.verified,
      icon: Users,
      color: 'text-emerald-600',
      hint: 'Hide verified rooms',
    },
    {
      key: 'unverified',
      label: 'Unverified',
      value: stats.unverified,
      icon: Layers,
      color: 'text-amber-600',
      hint: 'Hide unverified rooms',
    },
    {
      key: 'properties',
      label: 'Properties',
      value: stats.properties,
      icon: Building2,
      color: 'text-indigo-600',
      hint: 'Hide property pages',
    },
    {
      key: 'single',
      label: 'Single rooms',
      value: stats.single,
      icon: Home,
      color: 'text-sky-600',
      hint: 'Hide single rooms',
    },
    {
      key: 'bedsitter',
      label: 'Bedsitters',
      value: stats.bedsitter,
      icon: BedDouble,
      color: 'text-purple-600',
      hint: 'Hide bedsitters',
    },
  ];

  const hasHiddenFilters = hiddenFilters.length > 0;
  const showPropertySection = listingView !== 'independent' && !isHidden('properties');
  const showRoomGrid = listingView !== 'properties';
  const searchActive = searchQuery.trim().length > 0;
  const independentRoomCount = rooms.filter((room) => !room.property_id).length;

  return (
    <div className="min-h-screen max-w-full overflow-x-hidden bg-gray-50">
      {/* Header */}
      <div className="border-b bg-white shadow-sm">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col items-center justify-between py-4 sm:flex-row">
            <div className="mb-4 sm:mb-0">
              <h1 className="text-2xl font-bold text-gray-900">Admin Dashboard</h1>
              <p className="text-gray-600">Review properties, rooms and listings</p>
            </div>
            <div className="flex w-full max-w-xs flex-col gap-2 sm:w-auto sm:max-w-none sm:flex-row sm:items-center sm:gap-4">
              <Button onClick={handleViewAsUser} variant="outline" className="w-full border-gray-300 sm:w-auto">
                <Users className="mr-2 h-4 w-4" />
                View as User
              </Button>
              <Button onClick={handleCreateRoom} className="w-full bg-blue-600 hover:bg-blue-700 sm:w-auto">
                <Plus className="mr-2 h-4 w-4" />
                Add New Room
              </Button>
              <Button onClick={onLogout} variant="outline" className="w-full sm:w-auto">
                <LogOut className="mr-2 h-4 w-4" />
                Logout
              </Button>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6 lg:px-8">
        {/* Search + grouping */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full max-w-xl">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <Input
              type="text"
              placeholder="Search by title, room ID or landlord/uploader phone..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'all' as const, label: 'All listings' },
                { id: 'properties' as const, label: `Properties (${properties.length})` },
                {
                  id: 'independent' as const,
                  label: `Independent rooms (${independentRoomCount})`,
                },
              ]
            ).map((view) => (
              <button
                key={view.id}
                type="button"
                onClick={() => setListingView(view.id)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  listingView === view.id
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                }`}
              >
                {view.label}
              </button>
            ))}
          </div>
        </div>

        {/* Stats — the number is always visible; the eye hides that category */}
        <div className="mt-6">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              Overview
            </p>
            {hasHiddenFilters && (
              <button
                type="button"
                onClick={() => setHiddenFilters([])}
                className="text-xs font-semibold text-blue-600 underline"
              >
                Show all hidden categories
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {statCards.map((stat) => {
              const hideKey = stat.key === 'total' ? null : stat.key;
              const hidden = hideKey ? isHidden(hideKey) : false;
              const Icon = stat.icon;
              return (
                <Card
                  key={stat.key}
                  className={hidden ? 'border-amber-200 bg-amber-50/40' : ''}
                >
                  <CardContent className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className={`text-2xl font-bold ${stat.color}`}>{stat.value}</div>
                        <div className="truncate text-sm text-gray-600">{stat.label}</div>
                        {hidden && (
                          <div className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-amber-700">
                            Hidden from list
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col items-center gap-1">
                        <Icon className={`h-4 w-4 ${stat.color} opacity-50`} />
                        {hideKey && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => toggleHidden(hideKey)}
                            className="h-7 w-7 p-0"
                            title={hidden ? `Show ${stat.label.toLowerCase()}` : stat.hint}
                            aria-label={hidden ? `Show ${stat.label}` : stat.hint}
                          >
                            {hidden ? (
                              <EyeOff className="h-4 w-4 text-amber-600" />
                            ) : (
                              <Eye className="h-4 w-4 text-gray-500" />
                            )}
                          </Button>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>

        {/* Property pages and their rooms */}
        {showPropertySection && (
          <div className="mt-6 rounded-xl border bg-white p-4">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <Building2 className="h-5 w-5 text-blue-600" />
              <h2 className="text-lg font-semibold text-gray-900">Property pages</h2>
              <span className="ml-auto text-xs text-gray-500">
                {properties.filter((property) => !property.verification || property.pending_review).length}{' '}
                awaiting review
              </span>
            </div>

            {properties.length === 0 ? (
              <p className="text-sm text-gray-500">No property pages have been created yet.</p>
            ) : filteredProperties.length === 0 ? (
              <p className="text-sm text-gray-500">
                No property pages match this search. Clear the search to see all properties.
              </p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {filteredProperties.map((property) => {
                  const roomsHere = rooms.filter((room) => room.property_id === property.id);
                  const statsHere = getPropertyRoomStats(roomsHere);
                  return (
                    <div
                      key={property.id}
                      className="flex items-start gap-3 rounded-lg border border-gray-100 p-3"
                    >
                      <RoomImage
                        src={property.shared_images?.[0]?.url || null}
                        alt={property.name}
                        containerClassName="h-16 w-20 shrink-0 rounded-md"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate font-semibold text-gray-900">{property.name}</p>
                          <PropertyStatusBadge property={property} rooms={roomsHere} />
                        </div>
                        <p className="truncate text-xs text-gray-500">
                          {property.location || 'Kisii'}
                        </p>
                        <p className="truncate text-xs text-gray-500">{property.user_phone}</p>
                        <p className="mt-1 text-xs font-medium text-gray-700">
                          {statsHere.total} room{statsHere.total === 1 ? '' : 's'} · {statsHere.live}{' '}
                          live · {statsHere.occupied} unavailable
                          {statsHere.pendingApproval > 0
                            ? ` · ${statsHere.pendingApproval} pending approval`
                            : ''}
                        </p>
                        {property.verification && statsHere.live === 0 && (
                          <p className="mt-1 rounded-md bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700">
                            Property not live — no available approved room.
                          </p>
                        )}
                        {statsHere.scheduled > 0 && (
                          <p className="mt-1 text-[11px] font-medium text-sky-700">
                            {statsHere.scheduled} room{statsHere.scheduled === 1 ? '' : 's'} scheduled
                            to re-list.
                          </p>
                        )}
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setReviewingProperty(property)}
                            className="text-xs font-medium text-blue-600 underline"
                          >
                            Review details & rooms
                          </button>
                          {property.verification && (
                            <a
                              href={`/property/${property.public_slug}`}
                              target="_blank"
                              rel="noreferrer"
                              className="text-xs font-medium text-blue-600 underline"
                            >
                              View page
                            </a>
                          )}
                          {(!property.verification || property.pending_review) && (
                            <Button
                              size="sm"
                              className="h-7 bg-green-600 px-2 text-xs text-white hover:bg-green-700"
                              onClick={() => handleApproveProperty(property)}
                            >
                              Approve property
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Search/filter summary */}
        {(searchActive || hasHiddenFilters) && (
          <div className="mt-4 rounded-lg bg-blue-50 p-3">
            <p className="text-sm text-blue-700">
              {searchActive
                ? `${filteredRooms.length} room${filteredRooms.length === 1 ? '' : 's'} and ${filteredProperties.length} propert${filteredProperties.length === 1 ? 'y' : 'ies'} match "${searchQuery}".`
                : 'Some categories are hidden from the room list below.'}
            </p>
          </div>
        )}

        {/* Rooms grid */}
        {showRoomGrid && (
          <div className="mt-6">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-gray-900">
                {listingView === 'independent' ? 'Independent rooms' : 'All rooms'}
              </h2>
              <span className="text-xs text-gray-500">
                {filteredRooms.length} shown
                {listingView === 'all' ? ` · ${rooms.length} total` : ''}
              </span>
            </div>

            <DragDropContext onDragEnd={handleDragEnd}>
              <Droppable droppableId="rooms-droppable" direction="vertical">
                {(provided) => (
                  <div
                    className="grid max-w-full grid-cols-1 gap-6 overflow-x-hidden px-1 sm:px-2 md:grid-cols-2 md:px-4 lg:grid-cols-3"
                    ref={provided.innerRef}
                    {...provided.droppableProps}
                  >
                    {filteredRooms.map((room, index) => {
                      const property = room.property_id
                        ? propertyById.get(room.property_id)
                        : null;
                      return (
                        <Draggable key={room.id} draggableId={room.id} index={index}>
                          {(dragProvided, dragSnapshot) => (
                            <div
                              ref={dragProvided.innerRef}
                              {...dragProvided.draggableProps}
                              {...dragProvided.dragHandleProps}
                              style={{
                                ...dragProvided.draggableProps.style,
                                boxShadow: dragSnapshot.isDragging
                                  ? '0 4px 16px rgba(0,0,0,0.15)'
                                  : undefined,
                              }}
                            >
                              <Card
                                className="w-full cursor-pointer transition-shadow hover:shadow-lg"
                                onClick={() => handleEditRoom(room)}
                              >
                                <div className="flex h-40 w-full items-center justify-center overflow-hidden rounded-t-lg bg-gray-100">
                                  <RoomImage
                                    src={room.images?.[0] || null}
                                    alt={room.title}
                                    containerClassName="h-40 w-full"
                                  />
                                </div>
                                <div className="p-4">
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <h3 className="truncate text-lg font-semibold text-gray-900">
                                        {room.title}
                                      </h3>
                                      <p className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-gray-500">
                                        {property ? (
                                          <>
                                            <Building2 className="h-3 w-3 shrink-0" />
                                            <span className="truncate">{property.name}</span>
                                          </>
                                        ) : (
                                          <>
                                            <Home className="h-3 w-3 shrink-0" />
                                            <span>Independent room</span>
                                          </>
                                        )}
                                        {room.listing_source === 'hustler' && (
                                          <span className="rounded-full bg-purple-100 px-1.5 py-0.5 text-[10px] font-semibold text-purple-700">
                                            Sourced
                                          </span>
                                        )}
                                      </p>
                                    </div>
                                    <div className="flex shrink-0 gap-1">
                                      <Badge className={getStatusColor(room.status)}>
                                        {roomStatusLabel(room.status)}
                                      </Badge>
                                      <Badge className={getRoomTypeColor(room.room_type)}>
                                        {room.room_type}
                                      </Badge>
                                    </div>
                                  </div>

                                  <div className="mt-3 space-y-2">
                                    <div className="flex items-center justify-between">
                                      <span className="text-sm text-gray-600">Price:</span>
                                      <span className="font-semibold text-green-600">
                                        KES {room.price.toLocaleString()}
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-3">
                                      <span className="text-sm text-gray-600">Location:</span>
                                      <span className="truncate text-sm">{room.location || '—'}</span>
                                    </div>
                                    <div className="flex items-center justify-between gap-3">
                                      <span className="text-sm text-gray-600">Uploader:</span>
                                      <span className="truncate font-mono text-xs">
                                        {room.user_phone?.trim() || 'Not set'}
                                      </span>
                                    </div>
                                    <div className="flex items-center justify-between gap-3">
                                      <span className="text-sm text-gray-600">Room ID:</span>
                                      <span className="font-mono text-xs">{room.room_id || '—'}</span>
                                    </div>
                                    <div className="flex items-center gap-2">
                                      {room.verification ? (
                                        <Badge
                                          variant="secondary"
                                          className="bg-blue-500 text-xs text-white"
                                        >
                                          Verified
                                        </Badge>
                                      ) : (
                                        <Badge className="bg-amber-100 text-xs text-amber-800">
                                          Pending approval
                                        </Badge>
                                      )}
                                      {getRoomRelistState(room) === 'scheduled' && (
                                        <Badge
                                          className="bg-sky-100 text-xs text-sky-800"
                                          title={formatRelistCountdown(room.go_live_at)}
                                        >
                                          Re-lists
                                          {formatRelistClock(room.go_live_at)
                                            ? ` around ${formatRelistClock(room.go_live_at)}`
                                            : ' soon'}
                                        </Badge>
                                      )}
                                      {room.wifi && (
                                        <Badge variant="outline" className="text-xs">
                                          WiFi
                                        </Badge>
                                      )}
                                    </div>

                                    <div
                                      className="flex gap-2 pt-2"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <Button
                                        onClick={() => handleEditRoom(room)}
                                        size="sm"
                                        className="flex-1"
                                      >
                                        <Edit className="mr-1 h-4 w-4" />
                                        Edit
                                      </Button>
                                      <Button
                                        onClick={() => handleDeleteRoom(room.id)}
                                        size="sm"
                                        variant="destructive"
                                      >
                                        <Trash2 className="h-4 w-4" />
                                      </Button>
                                      {!room.verification && (
                                        <Button
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            handleApproveRoom(room);
                                          }}
                                          size="sm"
                                          variant="default"
                                          className="bg-green-600 text-white hover:bg-green-700"
                                        >
                                          Approve
                                        </Button>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </Card>
                            </div>
                          )}
                        </Draggable>
                      );
                    })}
                    {provided.placeholder}
                  </div>
                )}
              </Droppable>
            </DragDropContext>

            {filteredRooms.length === 0 && (
              <div className="py-12 text-center">
                <div className="mb-4 text-6xl text-gray-400">🔍</div>
                <h3 className="mb-2 text-lg font-medium text-gray-900">No rooms found</h3>
                <p className="text-gray-500">
                  {searchActive
                    ? `No rooms match "${searchQuery}". Try a title, room ID or phone number.`
                    : 'No rooms match the current filters.'}
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Property review modal */}
      <Dialog
        open={!!reviewingProperty}
        onOpenChange={(open) => {
          if (!open) setReviewingProperty(null);
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          {reviewingProperty && (
            <>
              <DialogHeader>
                <DialogTitle>{reviewingProperty.name}</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div className="text-sm text-gray-600">
                  <div className="flex flex-wrap items-center gap-2">
                    <PropertyStatusBadge
                      property={reviewingProperty}
                      rooms={reviewPropertyRooms}
                      size="md"
                    />
                    <span>{reviewingProperty.location || 'Kisii'}</span>
                  </div>
                  <p className="mt-1 font-mono text-xs">{reviewingProperty.user_phone}</p>
                  <p className="mt-1 text-xs">
                    {reviewPropertyStatus?.status === 'pending'
                      ? 'New property page awaiting approval'
                      : reviewPropertyStatus?.status === 'offline'
                        ? 'Approved property, but not live while it has no available approved room'
                        : 'Live property page'}
                    {reviewPropertyStatus?.hasPendingEdits ? ' — new edits waiting for review' : ''}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    { label: 'Rooms', value: reviewPropertyStats.total },
                    { label: 'Live rooms', value: reviewPropertyStats.live },
                    { label: 'Unavailable', value: reviewPropertyStats.occupied },
                    { label: 'Pending rooms', value: reviewPropertyStats.pendingApproval },
                  ].map((item) => (
                    <div key={item.label} className="rounded-lg bg-gray-50 p-2 text-center">
                      <p className="text-lg font-bold leading-none text-gray-900">
                        {item.value}
                      </p>
                      <p className="mt-1 text-[10px] font-medium uppercase tracking-wide text-gray-500">
                        {item.label}
                      </p>
                    </div>
                  ))}
                </div>

                {reviewPropertyStats.scheduled > 0 && (
                  <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs font-medium text-sky-800">
                    {reviewPropertyStats.scheduled} room
                    {reviewPropertyStats.scheduled === 1 ? '' : 's'} scheduled to re-list
                    automatically (90–120 minutes after being marked available).
                  </p>
                )}

                {reviewingProperty.description && (
                  <p className="text-sm text-gray-700">{reviewingProperty.description}</p>
                )}

                <div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-gray-900">
                      Rooms in this property ({reviewPropertyRooms.length})
                    </p>
                    {reviewPropertyStats.pendingApproval > 0 && (
                      <span className="text-[11px] font-medium text-amber-700">
                        Approve each room separately
                      </span>
                    )}
                  </div>

                  {reviewPropertyRooms.length === 0 ? (
                    <p className="mt-2 rounded-lg border border-dashed border-gray-200 bg-gray-50 p-3 text-xs text-gray-500">
                      No rooms have been added inside this property yet.
                    </p>
                  ) : (
                    <div className="mt-2 divide-y rounded-lg border border-gray-100">
                      {reviewPropertyRooms.map((room) => (
                        <div key={room.id} className="flex items-start gap-3 p-3">
                          <RoomImage
                            src={room.images?.[0] || null}
                            alt={room.title}
                            containerClassName="h-14 w-16 shrink-0 rounded-md"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-gray-900">
                              {room.title}
                            </p>
                            <p className="truncate text-[11px] text-gray-500">
                              ID {room.room_id} · {room.room_type} ·{' '}
                              {roomStatusLabel(room.status)} · KES{' '}
                              {room.price.toLocaleString()}
                            </p>
                            <div className="mt-1 flex flex-wrap gap-1">
                              <Badge className={getStatusColor(room.status)}>
                                {roomStatusLabel(room.status)}
                              </Badge>
                              <Badge
                                className={
                                  room.verification
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-amber-100 text-amber-800'
                                }
                              >
                                {room.verification ? 'Room verified' : 'Room pending approval'}
                              </Badge>
                              {getRoomRelistState(room) === 'scheduled' && (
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
                          {!room.verification && (
                            <Button
                              size="sm"
                              className="h-7 shrink-0 bg-green-600 px-2 text-xs text-white hover:bg-green-700"
                              onClick={() => handleApproveRoom(room)}
                            >
                              Approve room
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <p className="mb-2 text-sm font-semibold text-gray-900">
                    Shared facility photos
                  </p>
                  {(reviewingProperty.shared_images_pending ??
                    reviewingProperty.shared_images ??
                    []
                  ).length === 0 ? (
                    <p className="text-xs text-gray-500">No shared facility photos.</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        reviewingProperty.shared_images_pending ??
                        reviewingProperty.shared_images ??
                        []
                      ).map((image, index) => (
                        <figure
                          key={`${image.url}-${index}`}
                          className="overflow-hidden rounded-lg border bg-gray-50"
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
                  )}
                </div>

                <div>
                  <p className="text-sm font-semibold text-gray-900">Rules</p>
                  <p className="mt-1 whitespace-pre-line rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
                    {reviewingProperty.rules_pending ?? reviewingProperty.rules ?? 'No rules added.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t pt-3">
                  {(!reviewingProperty.verification || reviewingProperty.pending_review) && (
                    <Button
                      className="bg-green-600 text-white hover:bg-green-700"
                      onClick={() => handleApproveProperty(reviewingProperty)}
                    >
                      Approve property page
                    </Button>
                  )}
                  {reviewingProperty.verification && (
                    <a
                      href={`/property/${reviewingProperty.public_slug}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sm font-medium text-blue-600 underline"
                    >
                      Open page
                    </a>
                  )}
                  <Button
                    variant="outline"
                    className="ml-auto"
                    onClick={() => setReviewingProperty(null)}
                  >
                    Close
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit modal */}
      <RoomEditModal
        room={selectedRoom}
        isOpen={isEditModalOpen}
        onClose={handleModalClose}
        onSave={handleRoomSaved}
        isCreateMode={isCreateMode}
      />
    </div>
  );
};

export default AdminDashboard;
