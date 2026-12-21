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
  LogOut,
  Users,
  Search,
  Building,
  Building2,
  Home,
  BedDouble,
  BedSingle,
  BadgeCheck,
  Clock,
  DoorOpen,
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
import {
  ADMIN_DASHBOARD_PAGE_ORDER,
  reorderRoomsOnDashboard,
  roomMatchesDashboardPage,
  type AdminDashboardPage,
} from '@/lib/adminDashboard';
import { useNavigate } from 'react-router-dom';
import { DragDropContext, Droppable, Draggable, type DropResult } from 'react-beautiful-dnd';

interface AdminDashboardProps {
  onLogout: () => void;
  onViewModeChange: (mode: 'admin' | 'user') => void;
}

interface DashboardPageConfig {
  key: AdminDashboardPage;
  label: string;
  description: string;
  emptyTitle: string;
  emptyDescription: string;
  icon: LucideIcon;
  color: string;
}

const DASHBOARD_PAGE_DETAILS: Record<
  AdminDashboardPage,
  Omit<DashboardPageConfig, 'key'>
> = {
  total: {
    label: 'Total rooms',
    description: 'Every room in the database, including rooms inside properties.',
    emptyTitle: 'No rooms yet',
    emptyDescription: 'Add a room to see it on the dashboard.',
    icon: Home,
    color: 'text-blue-600',
  },
  available: {
    label: 'Available',
    description: 'Rooms currently marked available, including rooms inside properties.',
    emptyTitle: 'No available rooms',
    emptyDescription: 'No rooms are currently marked available.',
    icon: DoorOpen,
    color: 'text-green-600',
  },
  verified: {
    label: 'Verified',
    description:
      'Rooms manually marked with the premium Verified badge. Approval does not set this badge.',
    emptyTitle: 'No verified rooms',
    emptyDescription: 'Tick Verified on a room card to add the premium badge.',
    icon: BadgeCheck,
    color: 'text-emerald-600',
  },
  unverified: {
    label: 'Unverified',
    description:
      'Rooms without the premium Verified badge, including rooms inside properties.',
    emptyTitle: 'No unverified rooms',
    emptyDescription: 'Every room has the Verified badge.',
    icon: Clock,
    color: 'text-amber-600',
  },
  properties: {
    label: 'Properties',
    description:
      'Property pages with their own rooms. Pending properties, pending edits and pending rooms are shown first.',
    emptyTitle: 'No property pages yet',
    emptyDescription: 'Property pages created by owners will appear here.',
    icon: Building2,
    color: 'text-indigo-600',
  },
  apartments: {
    label: 'Apartments',
    description: 'Rooms with room type Apartment, including rooms inside properties.',
    emptyTitle: 'No apartments',
    emptyDescription: 'No rooms have room type Apartment.',
    icon: Building,
    color: 'text-rose-600',
  },
  single: {
    label: 'Single rooms',
    description: 'Rooms with room type Single, including rooms inside properties.',
    emptyTitle: 'No single rooms',
    emptyDescription: 'No rooms have room type Single.',
    icon: BedSingle,
    color: 'text-sky-600',
  },
  bedsitter: {
    label: 'Bedsitters',
    description: 'Rooms with room type Bedsitter, including rooms inside properties.',
    emptyTitle: 'No bedsitters',
    emptyDescription: 'No rooms have room type Bedsitter.',
    icon: BedDouble,
    color: 'text-purple-600',
  },
};

const DASHBOARD_PAGES: DashboardPageConfig[] = ADMIN_DASHBOARD_PAGE_ORDER.map(
  (key) => ({ key, ...DASHBOARD_PAGE_DETAILS[key] })
);

const digitsOnly = (value?: string | null) => (value || '').replace(/\D/g, '');

const matchesRoomSearch = (room: Room, rawQuery: string, propertyName?: string) => {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return true;

  const queryDigits = digitsOnly(query);
  const textValues = [
    room.title,
    room.room_id,
    room.id,
    room.landlord_phone,
    room.user_phone,
    propertyName,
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
  const [activePage, setActivePage] = useState<AdminDashboardPage>('total');
  const [verifiedUpdatingIds, setVerifiedUpdatingIds] = useState<Set<string>>(new Set());
  const pagePanelRef = useRef<HTMLDivElement | null>(null);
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

  // Card totals are derived from the same page predicates as the page lists.
  const stats = useMemo(() => {
    const next = {} as Record<AdminDashboardPage, number>;
    for (const page of ADMIN_DASHBOARD_PAGE_ORDER) {
      next[page] =
        page === 'properties'
          ? properties.length
          : rooms.filter((room) => roomMatchesDashboardPage(room, page)).length;
    }
    return next;
  }, [rooms, properties]);

  const sortedRooms = useMemo(() => sortRoomsPendingFirst(rooms), [rooms]);

  const propertyNameById = useMemo(
    () => new Map(properties.map((property) => [property.id, property.name])),
    [properties]
  );

  // Every metric card is its own page. Room pages include independent rooms
  // and rooms inside properties; the Properties page lists property cards.
  const pageRooms = useMemo(() => {
    if (activePage === 'properties') return [];
    return sortedRooms.filter((room) => roomMatchesDashboardPage(room, activePage));
  }, [sortedRooms, activePage]);

  const filteredRooms = useMemo(
    () =>
      pageRooms.filter((room) =>
        matchesRoomSearch(
          room,
          searchQuery,
          room.property_id ? propertyNameById.get(room.property_id) : undefined
        )
      ),
    [pageRooms, searchQuery, propertyNameById]
  );

  const pendingPageCount = useMemo(
    () => pageRooms.filter((room) => !room.verification).length,
    [pageRooms]
  );

  const filteredPendingCount = useMemo(
    () => filteredRooms.filter((room) => !room.verification).length,
    [filteredRooms]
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
    if (!searchQuery.trim()) return sortedProperties;

    return sortedProperties.filter(
      (property) =>
        matchesPropertySearch(property, searchQuery) ||
        rooms.some(
          (room) =>
            room.property_id === property.id &&
            matchesRoomSearch(room, searchQuery, property.name)
        )
    );
  }, [sortedProperties, rooms, searchQuery]);

  const reviewPropertyRooms = useMemo(
    () =>
      reviewingProperty
        ? rooms.filter((room) => room.property_id === reviewingProperty.id)
        : [],
    [reviewingProperty, rooms]
  );

  const handleDragEnd = async (result: DropResult) => {
    if (!result.destination) return;
    // Reordering while search is active would move rooms hidden by the search.
    if (searchQuery.trim() || activePage === 'properties') return;

    const reordered = reorderRoomsOnDashboard(
      sortedRooms,
      pageRooms,
      result.source.index,
      result.destination.index
    );
    if (!reordered) return;

    const positionById = new Map(reordered.map((room, idx) => [room.id, idx + 1]));

    setRooms((prev) =>
      prev.map((room) =>
        positionById.has(room.id)
          ? { ...room, position: positionById.get(room.id) as number }
          : room
      )
    );

    for (const room of reordered) {
      const nextPosition = positionById.get(room.id) as number;
      if (room.position === nextPosition) continue;
      try {
        const { error } = await roomsApi.updateRoom(room.id, {
          position: nextPosition,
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
      // Approval only sets the publication gate; the premium Verified badge
      // (is_verified) is always controlled manually per room.
      const { error } = await roomsApi.updateRoom(room.id, { verification: true });
      if (error) throw error;
      await fetchRooms();
      alert(
        room.status === 'vacant'
          ? 'Room approved and live now! The Verified badge stays under manual control.'
          : 'Room approved. It will go live as soon as it is marked available. The Verified badge stays under manual control.'
      );
    } catch (err) {
      console.error('Failed to approve room:', err);
      alert('Failed to approve room.');
    }
  };

  const handleToggleRoomVerified = async (room: Room, checked: boolean) => {
    if (verifiedUpdatingIds.has(room.id)) return;
    setVerifiedUpdatingIds((prev) => new Set(prev).add(room.id));
    setRooms((prev) =>
      prev.map((item) =>
        item.id === room.id ? { ...item, is_verified: checked } : item
      )
    );
    try {
      const { error } = await roomsApi.updateRoom(room.id, { is_verified: checked });
      if (error) throw error;
    } catch (err) {
      console.error('Failed to update verified badge:', err);
      setRooms((prev) =>
        prev.map((item) =>
          item.id === room.id ? { ...item, is_verified: !checked } : item
        )
      );
      alert('Failed to update the Verified badge.');
    } finally {
      setVerifiedUpdatingIds((prev) => {
        const next = new Set(prev);
        next.delete(room.id);
        return next;
      });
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

  const stepPage = (direction: -1 | 1) => {
    setActivePage((current) => {
      const index = ADMIN_DASHBOARD_PAGE_ORDER.indexOf(current);
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= ADMIN_DASHBOARD_PAGE_ORDER.length) return current;
      return ADMIN_DASHBOARD_PAGE_ORDER[nextIndex];
    });
  };

  const openDashboardPage = (page: AdminDashboardPage) => {
    setActivePage(page);
    const panel = pagePanelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    if (rect.top < 0 || rect.top > window.innerHeight - 160) {
      panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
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

    if (deltaX < 0) {
      stepPage(1);
    } else if (deltaX > 0) {
      stepPage(-1);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <div className="h-12 w-12 animate-spin rounded-full border-b-2 border-blue-600"></div>
      </div>
    );
  }

  const activePageIndex = DASHBOARD_PAGES.findIndex((page) => page.key === activePage);
  const activePageConfig = DASHBOARD_PAGES[activePageIndex] ?? DASHBOARD_PAGES[0];
  const ActivePageIcon = activePageConfig.icon;
  const previousPage = activePageIndex > 0 ? DASHBOARD_PAGES[activePageIndex - 1] : null;
  const nextPage =
    activePageIndex >= 0 && activePageIndex < DASHBOARD_PAGES.length - 1
      ? DASHBOARD_PAGES[activePageIndex + 1]
      : null;
  const searchActive = searchQuery.trim().length > 0;
  const dragLocked = searchActive;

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

        {/* Metric cards — tap a card to open its page */}
        <div className="mt-6">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              Overview
            </p>
            <p className="text-xs text-gray-500">Tap a card to open its page</p>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {DASHBOARD_PAGES.map((page) => {
              const Icon = page.icon;
              const active = activePage === page.key;
              return (
                <button
                  key={page.key}
                  type="button"
                  onClick={() => openDashboardPage(page.key)}
                  aria-pressed={active}
                  aria-label={`${page.label}: ${stats[page.key]} — open page`}
                  className="rounded-lg text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
                >
                  <Card
                    className={`h-full transition-all ${
                      active
                        ? 'border-blue-500 bg-blue-50/50 ring-2 ring-blue-100'
                        : 'hover:border-blue-200 hover:shadow-sm'
                    }`}
                  >
                    <CardContent className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className={`text-2xl font-bold ${page.color}`}>
                            {stats[page.key]}
                          </div>
                          <div className="truncate text-sm font-medium text-gray-600">
                            {page.label}
                          </div>
                        </div>
                        <Icon
                          className={`h-4 w-4 shrink-0 ${page.color} ${
                            active ? 'opacity-100' : 'opacity-50'
                          }`}
                        />
                      </div>
                    </CardContent>
                  </Card>
                </button>
              );
            })}
          </div>
        </div>

        {/* Swipeable metric pages */}
        <div
          ref={pagePanelRef}
          className="mt-6 scroll-mt-4"
          style={{ touchAction: 'pan-y' }}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex min-w-0 items-center gap-2 rounded-lg bg-blue-600 px-3 py-1.5 text-white shadow-sm">
              <ActivePageIcon className="h-4 w-4 shrink-0" />
              <span className="truncate text-sm font-semibold">
                {activePageConfig.label}
              </span>
              <span className="shrink-0 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-bold">
                Page {activePageIndex + 1} of {DASHBOARD_PAGES.length}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => stepPage(-1)}
                disabled={!previousPage}
                aria-label={
                  previousPage ? `Previous page: ${previousPage.label}` : 'Previous page'
                }
                title={previousPage ? `Previous: ${previousPage.label}` : undefined}
              >
                <ArrowLeft className="h-4 w-4 sm:mr-1" />
                <span className="hidden sm:inline">Previous</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => stepPage(1)}
                disabled={!nextPage}
                aria-label={nextPage ? `Next page: ${nextPage.label}` : 'Next page'}
                title={nextPage ? `Next: ${nextPage.label}` : undefined}
              >
                <span className="hidden sm:inline">Next</span>
                <ArrowRight className="h-4 w-4 sm:ml-1" />
              </Button>
            </div>
          </div>
          <p className="mt-1.5 hidden text-xs text-gray-500 sm:block">
            Swipe left or right to move between metric pages. Tap an overview card to jump to its
            page.
          </p>

          <div className="mt-3">
            {activePage !== 'properties' ? (
              <div role="region" aria-label={`${activePageConfig.label} page`}>
                <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-semibold text-gray-900">
                        {activePageConfig.label}
                      </h2>
                      <p className="text-xs text-gray-500">{activePageConfig.description}</p>
                    </div>
                    <span className="text-xs text-gray-500">
                      {filteredRooms.length} of {pageRooms.length} shown
                      {pendingPageCount > 0
                        ? ` · ${pendingPageCount} pending approval`
                        : ''}
                    </span>
                  </div>

                  {searchActive && pageRooms.length > 0 && (
                    <div className="mt-3 rounded-lg bg-blue-50 p-2.5 text-xs text-blue-700">
                      {filteredRooms.length} room{filteredRooms.length === 1 ? '' : 's'} on this page
                      match &quot;{searchQuery}&quot;.
                    </div>
                  )}

                  {pageRooms.length === 0 ? (
                    <div className="py-10 text-center">
                      <div className="mb-3 text-5xl text-gray-300">🏠</div>
                      <h3 className="mb-1 text-base font-semibold text-gray-900">
                        {activePageConfig.emptyTitle}
                      </h3>
                      <p className="mx-auto max-w-md text-sm text-gray-500">
                        {activePageConfig.emptyDescription}
                      </p>
                      {activePage === 'total' && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="mt-3"
                          onClick={handleCreateRoom}
                        >
                          <Plus className="mr-1 h-4 w-4" />
                          Add New Room
                        </Button>
                      )}
                    </div>
                  ) : (
                    <>
                      {filteredPendingCount > 0 &&
                        filteredPendingCount < filteredRooms.length && (
                          <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                            {filteredPendingCount} room
                            {filteredPendingCount === 1 ? '' : 's'} pending approval shown first.
                            Approved rooms follow below.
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
                                                  {room.property_id ? (
                                                    <>
                                                      <Building2 className="h-3 w-3 shrink-0" />
                                                      <span className="truncate">
                                                        {propertyNameById.get(room.property_id)
                                                          ? `Inside ${propertyNameById.get(
                                                              room.property_id
                                                            )}`
                                                          : 'Inside a property'}
                                                      </span>
                                                    </>
                                                  ) : (
                                                    <>
                                                      <Home className="h-3 w-3 shrink-0" />
                                                      <span className="shrink-0">
                                                        Independent room
                                                      </span>
                                                    </>
                                                  )}
                                                  {room.listing_source === 'hustler' && (
                                                    <span className="shrink-0 rounded-full bg-purple-100 px-1.5 py-0.5 text-[10px] font-semibold text-purple-700">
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
                                              <div className="flex flex-wrap items-center gap-2">
                                                {room.verification ? (
                                                  <Badge
                                                    variant="secondary"
                                                    className="bg-blue-500 text-xs text-white"
                                                  >
                                                    Approved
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

                                              <label
                                                className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2"
                                                title="Manually add or remove the premium Verified badge. This does not change approval or public visibility."
                                                onClick={(e) => e.stopPropagation()}
                                                onMouseDown={(e) => e.stopPropagation()}
                                                onTouchStart={(e) => e.stopPropagation()}
                                              >
                                                <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                                                  <BadgeCheck className="h-4 w-4 shrink-0 text-emerald-600" />
                                                  Verified
                                                  <span className="font-normal text-emerald-700/80">
                                                    (premium badge)
                                                  </span>
                                                </span>
                                                <input
                                                  type="checkbox"
                                                  checked={Boolean(room.is_verified)}
                                                  onChange={(e) =>
                                                    void handleToggleRoomVerified(
                                                      room,
                                                      e.target.checked
                                                    )
                                                  }
                                                  disabled={verifiedUpdatingIds.has(room.id)}
                                                  aria-label={`Verified badge for ${room.title}`}
                                                  className="h-5 w-5 shrink-0 cursor-pointer accent-emerald-600 disabled:cursor-wait"
                                                />
                                              </label>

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
                                ? `No rooms on this page match "${searchQuery}". Try a title, property name, room ID or phone number.`
                                : 'No rooms match this page.'}
                            </p>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
                {(previousPage || nextPage) && (
                  <p className="mt-2 text-center text-[11px] text-gray-400 sm:hidden">
                    {previousPage ? `← Swipe right for ${previousPage.label}` : ''}
                    {previousPage && nextPage ? ' · ' : ''}
                    {nextPage ? `Swipe left for ${nextPage.label} →` : ''}
                  </p>
                )}
              </div>
            ) : (
              <div role="region" aria-label="Properties page">
                <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-semibold text-gray-900">Properties</h2>
                      <p className="text-xs text-gray-500">{activePageConfig.description}</p>
                    </div>
                    <span className="text-xs text-gray-500">
                      {filteredProperties.length} of {properties.length} shown
                      {pendingPropertyCount > 0
                        ? ` · ${pendingPropertyCount} awaiting review`
                        : ''}
                    </span>
                  </div>

                  {searchActive && properties.length > 0 && (
                    <div className="mt-3 rounded-lg bg-blue-50 p-2.5 text-xs text-blue-700">
                      {`${filteredProperties.length} ${
                        filteredProperties.length === 1
                          ? 'property matches'
                          : 'properties match'
                      } "${searchQuery}".`}
                    </div>
                  )}

                  {properties.length === 0 ? (
                    <div className="py-10 text-center">
                      <Building2 className="mx-auto h-10 w-10 text-gray-300" />
                      <p className="mt-2 text-sm font-medium text-gray-700">
                        {activePageConfig.emptyTitle}
                      </p>
                      <p className="mx-auto mt-1 max-w-md text-xs text-gray-500">
                        {activePageConfig.emptyDescription}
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
                {(previousPage || nextPage) && (
                  <p className="mt-2 text-center text-[11px] text-gray-400 sm:hidden">
                    {previousPage ? `← Swipe right for ${previousPage.label}` : ''}
                    {previousPage && nextPage ? ' · ' : ''}
                    {nextPage ? `Swipe left for ${nextPage.label} →` : ''}
                  </p>
                )}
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
        onToggleRoomVerified={handleToggleRoomVerified}
        verifiedUpdatingIds={verifiedUpdatingIds}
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
