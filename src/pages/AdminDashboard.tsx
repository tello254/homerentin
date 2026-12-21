import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Plus,
  Edit,
  Trash2,
  Eye,
  EyeOff,
  LogOut,
  Users,
  Search,
  Building,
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
import { roomsApi, propertiesApi } from '@/lib/supabase';
import type { Room, Property } from '@/lib/supabase';
import RoomEditModal from '@/components/RoomEditModal';
import RoomImage from '@/components/RoomImage';
import PropertyStatusBadge from '@/components/PropertyStatusBadge';
import PropertyReviewModal from '@/components/PropertyReviewModal';
import {
  formatRelistClock,
  formatRelistCountdown,
  getPropertyCoverImage,
  getPropertyRoomStats,
  getRoomRelistState,
} from '@/lib/propertyStatus';
import {
  getPropertyPendingSummary,
  sortPropertiesPendingFirst,
  sortRoomsPendingFirst,
} from '@/lib/propertyChanges';
import { useNavigate } from 'react-router-dom';
import { DragDropContext, Droppable, Draggable, type DropResult } from 'react-beautiful-dnd';

interface AdminDashboardProps {
  onLogout: () => void;
  onViewModeChange: (mode: 'admin' | 'user') => void;
}

type DashboardPage = 'rooms' | 'properties';
type HideKey =
  | 'vacant'
  | 'verified'
  | 'unverified'
  | 'single'
  | 'bedsitter'
  | 'apartments'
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
  const [activePage, setActivePage] = useState<DashboardPage>('rooms');
  const [hiddenFilters, setHiddenFilters] = useState<HideKey[]>([]);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const dragActiveRef = useRef(false);
  const lastDragEndRef = useRef(0);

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

  useEffect(() => {
    fetchRooms();
    fetchProperties();
  }, []);

  const stats = useMemo(
    () => ({
      total: rooms.length,
      vacant: rooms.filter((room) => room.status === 'vacant').length,
      verified: rooms.filter((room) => room.verification).length,
      unverified: rooms.filter((room) => !room.verification).length,
      single: rooms.filter((room) => room.room_type === 'single').length,
      bedsitter: rooms.filter((room) => room.room_type === 'bedsitter').length,
      apartments: rooms.filter((room) => room.room_type === 'apartment').length,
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

  // Rooms page = independent rooms only. Property rooms are always reviewed
  // inside their property on the Properties page.
  const independentRooms = useMemo(
    () => sortRoomsPendingFirst(rooms.filter((room) => !room.property_id)),
    [rooms]
  );

  const pendingIndependentCount = useMemo(
    () => independentRooms.filter((room) => !room.verification).length,
    [independentRooms]
  );

  const filteredRooms = useMemo(
    () =>
      independentRooms.filter((room) => {
        if (!matchesRoomSearch(room, searchQuery)) return false;
        if (hiddenFilters.includes('vacant') && room.status === 'vacant') return false;
        if (hiddenFilters.includes('verified') && room.verification) return false;
        if (hiddenFilters.includes('unverified') && !room.verification) return false;
        if (hiddenFilters.includes('single') && room.room_type === 'single') return false;
        if (hiddenFilters.includes('bedsitter') && room.room_type === 'bedsitter') return false;
        if (hiddenFilters.includes('apartments') && room.room_type === 'apartment') return false;
        return true;
      }),
    [independentRooms, searchQuery, hiddenFilters]
  );

  const hasRoomHiddenFilters = useMemo(
    () => hiddenFilters.some((key) => key !== 'properties'),
    [hiddenFilters]
  );

  const pendingPropertyCount = useMemo(
    () => properties.filter((property) => !property.verification || property.pending_review).length,
    [properties]
  );

  const sortedProperties = useMemo(
    () => sortPropertiesPendingFirst(properties),
    [properties]
  );

  const filteredProperties = useMemo(() => {
    if (hiddenFilters.includes('properties')) return [];

    return sortedProperties.filter((property) => {
      if (!searchQuery.trim()) return true;

      return (
        matchesPropertySearch(property, searchQuery) ||
        rooms.some(
          (room) =>
            room.property_id === property.id && matchesRoomSearch(room, searchQuery)
        )
      );
    });
  }, [sortedProperties, rooms, searchQuery, hiddenFilters]);

  const reviewPropertyRooms = useMemo(
    () =>
      reviewingProperty
        ? rooms.filter((room) => room.property_id === reviewingProperty.id)
        : [],
    [reviewingProperty, rooms]
  );

  const handleDragEnd = async (result: DropResult) => {
    if (!result.destination) return;
    // Reordering while a search/filter is active would move invisible rooms.
    if (searchQuery.trim() || hasRoomHiddenFilters) return;

    const sourceIndex = result.source.index;
    const destinationIndex = result.destination.index;
    if (sourceIndex === destinationIndex) return;

    const moved = independentRooms[sourceIndex];
    const destinationRoom = independentRooms[destinationIndex];
    if (!moved) return;
    // Pending rooms must stay above approved rooms on the dashboard.
    if (destinationRoom && destinationRoom.verification !== moved.verification) return;

    const reordered = [...independentRooms];
    reordered.splice(sourceIndex, 1);
    reordered.splice(destinationIndex, 0, moved);
    const positionById = new Map(reordered.map((room, idx) => [room.id, idx + 1]));

    setRooms((prev) =>
      prev.map((room) =>
        positionById.has(room.id)
          ? { ...room, position: positionById.get(room.id) as number }
          : room
      )
    );

    for (const room of reordered) {
      try {
        const { error } = await roomsApi.updateRoom(room.id, {
          position: positionById.get(room.id) as number,
        });
        if (error) throw error;
      } catch (err) {
        console.error('Failed to update room position:', err);
      }
    }
  };

  const handlePropertyChange = (updated: Property) => {
    setProperties((prev) =>
      prev.map((property) => (property.id === updated.id ? updated : property))
    );
    setReviewingProperty((prev) => (prev && prev.id === updated.id ? updated : prev));
  };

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

  const handleTouchStart = (event: ReactTouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    touchStartRef.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  };

  const handleTouchEnd = (event: ReactTouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;
    // Dragging a room card must never also switch dashboard pages.
    if (dragActiveRef.current || Date.now() - lastDragEndRef.current < 500) return;
    const touch = event.changedTouches[0];
    if (!touch) return;

    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;
    // Ignore vertical scrolling and taps; only accept clear horizontal swipes.
    if (Math.abs(deltaX) < 60 || Math.abs(deltaX) <= Math.abs(deltaY) * 1.4) return;

    if (deltaX < 0 && activePage === 'rooms') {
      setActivePage('properties');
    } else if (deltaX > 0 && activePage === 'properties') {
      setActivePage('rooms');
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
      key: 'apartments',
      label: 'Apartments',
      value: stats.apartments,
      icon: Building,
      color: 'text-rose-600',
      hint: 'Hide apartments',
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
  const searchActive = searchQuery.trim().length > 0;
  const dragLocked = searchActive || hasRoomHiddenFilters;
  const propertiesHidden = isHidden('properties');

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
        {/* Search */}
        <div className="relative w-full max-w-xl">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <Input
            type="text"
            placeholder="Search rooms, properties, room ID or phone..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
          />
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

        {/* Rooms page + swipeable Properties page */}
        <div className="mt-6">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="tablist"
              aria-label="Admin dashboard pages"
              className="grid w-full grid-cols-2 gap-1 rounded-xl border border-gray-200 bg-white p-1 shadow-sm sm:w-auto sm:min-w-[430px]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activePage === 'rooms'}
                onClick={() => setActivePage('rooms')}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                  activePage === 'rooms'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-gray-700 hover:bg-gray-50'
                }`}
              >
                <Home className="h-4 w-4 shrink-0" />
                <span>Rooms</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    activePage === 'rooms'
                      ? 'bg-white/20 text-white'
                      : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  {independentRooms.length}
                </span>
                {pendingIndependentCount > 0 && (
                  <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                    {pendingIndependentCount} pending
                  </span>
                )}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activePage === 'properties'}
                onClick={() => setActivePage('properties')}
                className={`flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                  activePage === 'properties'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-gray-700 hover:bg-gray-50'
                }`}
              >
                <Building2 className="h-4 w-4 shrink-0" />
                <span>Properties</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    activePage === 'properties'
                      ? 'bg-white/20 text-white'
                      : 'bg-gray-100 text-gray-600'
                  }`}
                >
                  {properties.length}
                </span>
                {pendingPropertyCount > 0 && (
                  <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                    {pendingPropertyCount} pending
                  </span>
                )}
              </button>
            </div>
            <p className="hidden items-center gap-1.5 text-xs text-gray-500 sm:flex">
              <ArrowLeft className="h-3.5 w-3.5" />
              Swipe left or right between Rooms and Properties
              <ArrowRight className="h-3.5 w-3.5" />
            </p>
          </div>

          <div
            className="mt-4"
            style={{ touchAction: 'pan-y' }}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            {activePage === 'rooms' ? (
              <div role="tabpanel" aria-label="Rooms">
                <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-semibold text-gray-900">Rooms</h2>
                      <p className="text-xs text-gray-500">
                        Independent rooms only — rooms inside a property are reviewed on the
                        Properties page.
                      </p>
                    </div>
                    <span className="text-xs text-gray-500">
                      {filteredRooms.length} of {independentRooms.length} shown
                      {pendingIndependentCount > 0
                        ? ` · ${pendingIndependentCount} pending approval first`
                        : ''}
                    </span>
                  </div>

                  {(searchActive || hasRoomHiddenFilters) && (
                    <div className="mt-3 rounded-lg bg-blue-50 p-2.5 text-xs text-blue-700">
                      {searchActive
                        ? `${filteredRooms.length} independent room${
                            filteredRooms.length === 1 ? '' : 's'
                          } match "${searchQuery}". `
                        : ''}
                      {hasRoomHiddenFilters
                        ? 'Some room categories are hidden by the metric eye toggles.'
                        : ''}
                    </div>
                  )}

                  {independentRooms.length === 0 ? (
                    <div className="py-10 text-center">
                      <div className="mb-3 text-5xl text-gray-300">🏠</div>
                      <h3 className="mb-1 text-base font-semibold text-gray-900">
                        No independent rooms yet
                      </h3>
                      <p className="mx-auto max-w-md text-sm text-gray-500">
                        Rooms belonging to a property are reviewed inside that property on the
                        Properties page.
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-3"
                        onClick={() => setActivePage('properties')}
                      >
                        Go to Properties
                      </Button>
                    </div>
                  ) : (
                    <>
                      {pendingIndependentCount > 0 && (
                        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                          {pendingIndependentCount} room
                          {pendingIndependentCount === 1 ? '' : 's'} pending approval shown
                          first. Approved rooms follow below.
                        </p>
                      )}

                      <div className="mt-4">
                        <DragDropContext
                          onDragStart={() => {
                            dragActiveRef.current = true;
                          }}
                          onDragEnd={(result) => {
                            dragActiveRef.current = false;
                            lastDragEndRef.current = Date.now();
                            void handleDragEnd(result);
                          }}
                        >
                          <Droppable droppableId="rooms-droppable" direction="vertical">
                            {(provided) => (
                              <div
                                className="grid max-w-full grid-cols-1 gap-6 overflow-x-hidden px-1 sm:px-2 md:grid-cols-2 md:px-4 lg:grid-cols-3"
                                ref={provided.innerRef}
                                {...provided.droppableProps}
                              >
                                {filteredRooms.map((room, index) => (
                                  <Draggable
                                    key={room.id}
                                    draggableId={room.id}
                                    index={index}
                                    isDragDisabled={dragLocked}
                                  >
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
                                          className={`w-full cursor-pointer transition-shadow hover:shadow-lg ${
                                            !room.verification
                                              ? 'border-amber-300 ring-1 ring-amber-100'
                                              : ''
                                          }`}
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
                                                  <Home className="h-3 w-3 shrink-0" />
                                                  <span>Independent room</span>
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
                                                <span className="truncate text-sm">
                                                  {room.location || '—'}
                                                </span>
                                              </div>
                                              <div className="flex items-center justify-between gap-3">
                                                <span className="text-sm text-gray-600">Uploader:</span>
                                                <span className="truncate font-mono text-xs">
                                                  {room.user_phone?.trim() || 'Not set'}
                                                </span>
                                              </div>
                                              <div className="flex items-center justify-between gap-3">
                                                <span className="text-sm text-gray-600">Room ID:</span>
                                                <span className="font-mono text-xs">
                                                  {room.room_id || '—'}
                                                </span>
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
                                ))}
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
                                ? `No independent rooms match "${searchQuery}". Try a title, room ID or phone number.`
                                : 'No rooms match the current filters.'}
                            </p>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
                <p className="mt-2 text-center text-[11px] text-gray-400 sm:hidden">
                  Swipe left for Properties →
                </p>
              </div>
            ) : (
              <div role="tabpanel" aria-label="Properties">
                <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-semibold text-gray-900">Properties</h2>
                      <p className="text-xs text-gray-500">
                        Property pages with their own rooms. Pending properties, pending edits and
                        pending rooms are shown first.
                      </p>
                    </div>
                    <span className="text-xs text-gray-500">
                      {filteredProperties.length} of {properties.length} shown
                      {pendingPropertyCount > 0
                        ? ` · ${pendingPropertyCount} awaiting review`
                        : ''}
                    </span>
                  </div>

                  {searchActive && !propertiesHidden && (
                    <div className="mt-3 rounded-lg bg-blue-50 p-2.5 text-xs text-blue-700">
                      {`${filteredProperties.length} ${
                        filteredProperties.length === 1
                          ? 'property matches'
                          : 'properties match'
                      } "${searchQuery}".`}
                    </div>
                  )}

                  {propertiesHidden ? (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
                      <p className="text-sm text-amber-800">
                        Property pages are hidden by the Properties metric eye toggle.
                      </p>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => toggleHidden('properties')}
                      >
                        Show properties
                      </Button>
                    </div>
                  ) : properties.length === 0 ? (
                    <div className="py-10 text-center">
                      <Building2 className="mx-auto h-10 w-10 text-gray-300" />
                      <p className="mt-2 text-sm font-medium text-gray-700">
                        No property pages have been created yet.
                      </p>
                    </div>
                  ) : filteredProperties.length === 0 ? (
                    <p className="mt-4 rounded-lg bg-gray-50 p-3 text-sm text-gray-500">
                      No property pages match this search. Clear the search to see all properties.
                    </p>
                  ) : (
                    <div className="mt-4 grid gap-3 md:grid-cols-2">
                      {filteredProperties.map((property) => {
                        const roomsHere = rooms.filter(
                          (room) => room.property_id === property.id
                        );
                        const statsHere = getPropertyRoomStats(roomsHere);
                        const pendingSummary = getPropertyPendingSummary(property);
                        const awaitingReview =
                          !property.verification || pendingSummary.hasAnyPendingChanges;
                        const coverImage = getPropertyCoverImage(property, roomsHere);
                        return (
                          <div
                            key={property.id}
                            className={`flex items-start gap-3 rounded-xl border p-3 ${
                              awaitingReview
                                ? 'border-amber-200 bg-amber-50/30'
                                : 'border-gray-100 bg-white'
                            }`}
                          >
                            <RoomImage
                              src={coverImage}
                              alt={property.name}
                              containerClassName="h-20 w-24 shrink-0 rounded-lg"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="truncate font-semibold text-gray-900">
                                  {property.name}
                                </p>
                                <PropertyStatusBadge property={property} rooms={roomsHere} />
                              </div>
                              <p className="truncate text-xs text-gray-500">
                                {property.location || 'Kisii'}
                              </p>
                              <p className="truncate text-xs text-gray-500">
                                {property.user_phone}
                              </p>
                              <p className="mt-1 text-xs font-medium text-gray-700">
                                {statsHere.total} room{statsHere.total === 1 ? '' : 's'} ·{' '}
                                {statsHere.live} live · {statsHere.occupied} unavailable
                                {statsHere.pendingApproval > 0
                                  ? ` · ${statsHere.pendingApproval} pending approval`
                                  : ''}
                              </p>

                              {!property.verification ? (
                                <p className="mt-1.5 inline-flex rounded-md bg-amber-100 px-2 py-1 text-[11px] font-medium text-amber-800">
                                  New property page awaiting initial approval
                                </p>
                              ) : pendingSummary.hasAnyPendingChanges ? (
                                <div className="mt-1.5 flex flex-wrap gap-1">
                                  {pendingSummary.counts.details > 0 && (
                                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                      Details ({pendingSummary.counts.details})
                                    </span>
                                  )}
                                  {pendingSummary.counts.rules > 0 && (
                                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                      Rules
                                    </span>
                                  )}
                                  {pendingSummary.counts.images > 0 && (
                                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                      Photos ({pendingSummary.counts.images})
                                    </span>
                                  )}
                                </div>
                              ) : null}

                              {property.verification && statsHere.live === 0 && (
                                <p className="mt-1.5 rounded-md bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700">
                                  Property not live — no available approved room.
                                </p>
                              )}
                              {statsHere.scheduled > 0 && (
                                <p className="mt-1 text-[11px] font-medium text-sky-700">
                                  {statsHere.scheduled} room
                                  {statsHere.scheduled === 1 ? '' : 's'} scheduled to re-list.
                                </p>
                              )}

                              <div className="mt-2 flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setReviewingProperty(property)}
                                  className="text-xs font-medium text-blue-600 underline"
                                >
                                  {!property.verification
                                    ? 'Review new property'
                                    : pendingSummary.hasAnyPendingChanges
                                      ? `Review pending edits (${pendingSummary.pendingParts} part${
                                          pendingSummary.pendingParts === 1 ? '' : 's'
                                        })`
                                      : 'Review details & rooms'}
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
                                {!property.verification && (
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
                <p className="mt-2 text-center text-[11px] text-gray-400 sm:hidden">
                  ← Swipe right for Rooms
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Property review modal with granular details/rules/photo review */}
      <PropertyReviewModal
        property={reviewingProperty}
        rooms={reviewPropertyRooms}
        onClose={() => setReviewingProperty(null)}
        onPropertyChange={handlePropertyChange}
        onApproveInitial={handleApproveProperty}
        onApproveRoom={handleApproveRoom}
      />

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
