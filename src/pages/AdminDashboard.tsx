import { useState, useEffect } from 'react';
import { Plus, Edit, Trash2, Eye, LogOut, Users, Search, EyeOff, Building2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useRooms } from '@/hooks/useSupabase';
import { roomsApi, propertiesApi } from '@/lib/supabase';
import type { Room, Property } from '@/lib/supabase';
import RoomEditModal from '@/components/RoomEditModal';
import { useNavigate } from 'react-router-dom';
import { DragDropContext, Droppable, Draggable, DropResult } from 'react-beautiful-dnd';

interface AdminDashboardProps {
  onLogout: () => void;
  onViewModeChange: (mode: 'admin' | 'user') => void;
}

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
  const [searchType, setSearchType] = useState<'title' | 'roomId' | 'landlordPhone' | 'unverified'>('title');
  
  // Individual privacy states for each statistics card
  const [showTotalRooms, setShowTotalRooms] = useState(false);
  const [showVacantRooms, setShowVacantRooms] = useState(false);
  const [showOccupiedRooms, setShowOccupiedRooms] = useState(false);
  const [showVerifiedRooms, setShowVerifiedRooms] = useState(false);

  // Fetch rooms
  const fetchRooms = async () => {
    try {
      setLoading(true);
      const { data, error } = await roomsApi.getRooms();
      if (error) throw error;
      // Sort by position if available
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
      alert('Property page approved and live. Rooms still need their own approval.');
    } catch (err) {
      console.error('Failed to approve property:', err);
      alert('Failed to approve property');
    }
  };

  // Handle drag end
  const handleDragEnd = async (result: DropResult) => {
    if (!result.destination) return;
    const reordered = Array.from(rooms);
    const [removed] = reordered.splice(result.source.index, 1);
    reordered.splice(result.destination.index, 0, removed);
    // Update positions in local state
    setRooms(reordered.map((room, idx) => ({ ...room, position: idx + 1 })));
    // Persist new order to backend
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

  // Filter rooms by search query and type
  const filteredRooms =
    searchType === 'unverified'
      ? rooms.filter(room => !room.verification)
      : searchQuery.trim()
    ? rooms.filter(room => {
        if (searchType === 'title') {
          return room.title.toLowerCase().includes(searchQuery.toLowerCase());
        } else if (searchType === 'roomId') {
          return room.id && room.id.toLowerCase().includes(searchQuery.toLowerCase());
        } else if (searchType === 'landlordPhone') {
          return room.landlord_phone && room.landlord_phone.toLowerCase().includes(searchQuery.toLowerCase());
        }
        return false;
      })
    : rooms;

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
      await fetchRooms(); // Refresh the list
    } catch (err) {
      console.error('Failed to delete room:', err);
      alert('Failed to delete room');
    }
  };

  const handleApproveRoom = async (roomId: string) => {
    try {
      await roomsApi.updateRoom(roomId, { verification: true });
      await fetchRooms();
      alert('Room approved and now visible to users!');
    } catch (err) {
      alert('Failed to approve room.');
    }
  };

  const handleModalClose = () => {
    setIsEditModalOpen(false);
    setSelectedRoom(null);
    setIsCreateMode(false);
  };

  const handleRoomSaved = () => {
    fetchRooms(); // Refresh the list
    handleModalClose();
  };

  const handleViewAsUser = () => {
    onViewModeChange('user');
    navigate('/');
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'vacant': return 'bg-green-100 text-green-800';
      case 'occupied': return 'bg-red-100 text-red-800';
      case 'pending': return 'bg-yellow-100 text-yellow-800';
      case 'maintenance': return 'bg-orange-100 text-orange-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  const getRoomTypeColor = (type: string) => {
    switch (type) {
      case 'bedsitter': return 'bg-purple-100 text-purple-800';
      case 'single': return 'bg-blue-100 text-blue-800';
      case 'apartment': return 'bg-indigo-100 text-indigo-800';
      case 'studio': return 'bg-pink-100 text-pink-800';
      case 'shared': return 'bg-teal-100 text-teal-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 overflow-x-hidden max-w-full">
      {/* Header */}
      <div className="bg-white shadow-sm border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row justify-between items-center py-4">
            <div className="mb-4 sm:mb-0">
              <h1 className="text-2xl font-bold text-gray-900">Admin Dashboard</h1>
              <p className="text-gray-600">Manage your room listings</p>
            </div>
            <div className="flex flex-col gap-2 w-full sm:w-auto sm:flex-row sm:items-center sm:gap-4 max-w-xs sm:max-w-none">
              <Button onClick={handleViewAsUser} variant="outline" className="border-gray-300 w-full sm:w-auto">
                <Users className="w-4 h-4 mr-2" />
                View as User
              </Button>
              <Button onClick={handleCreateRoom} className="bg-blue-600 hover:bg-blue-700 w-full sm:w-auto">
                <Plus className="w-4 h-4 mr-2" />
                Add New Room
              </Button>
              <Button onClick={onLogout} variant="outline" className="w-full sm:w-auto">
                <LogOut className="w-4 h-4 mr-2" />
                Logout
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Search Bar */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
        <div className="relative max-w-md flex gap-2 items-center">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-4 h-4" />
          <Input
            type="text"
            placeholder={
              searchType === 'title' ? 'Search rooms by title...' :
              searchType === 'roomId' ? 'Search by Room ID...' :
              'Search by Landlord Phone...'
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
          />
          <select
            aria-label="Search type"
            value={searchType}
            onChange={e => setSearchType(e.target.value as 'title' | 'roomId' | 'landlordPhone' | 'unverified')}
            className="border rounded px-2 py-1 text-sm bg-white"
            style={{ minWidth: 120 }}
          >
            <option value="title">Room Title</option>
            <option value="roomId">Room ID</option>
            <option value="landlordPhone">Landlord Phone</option>
            <option value="unverified">Unverified Rooms</option>
          </select>
        </div>
      </div>

      {/* Stats */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-2xl font-bold text-blue-600">
                    {showTotalRooms ? rooms.length : 'XX'}
                  </div>
                  <div className="text-sm text-gray-600">Total Rooms</div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowTotalRooms(!showTotalRooms)}
                  className="p-1"
                >
                  {showTotalRooms ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </Button>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-2xl font-bold text-green-600">
                    {showVacantRooms ? rooms.filter(r => r.status === 'vacant').length : 'XX'}
                  </div>
                  <div className="text-sm text-gray-600">Vacant</div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowVacantRooms(!showVacantRooms)}
                  className="p-1"
                >
                  {showVacantRooms ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </Button>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-2xl font-bold text-red-600">
                    {showOccupiedRooms ? rooms.filter(r => r.status === 'occupied').length : 'XX'}
                  </div>
                  <div className="text-sm text-gray-600">Occupied</div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowOccupiedRooms(!showOccupiedRooms)}
                  className="p-1"
                >
                  {showOccupiedRooms ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </Button>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-2xl font-bold text-yellow-600">
                    {showVerifiedRooms ? rooms.filter(r => r.verification).length : 'XX'}
                  </div>
                  <div className="text-sm text-gray-600">Verified</div>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowVerifiedRooms(!showVerifiedRooms)}
                  className="p-1"
                >
                  {showVerifiedRooms ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Property pages awaiting review or live */}
        <div className="mb-6 rounded-xl border bg-white p-4">
          <div className="mb-3 flex items-center gap-2">
            <Building2 className="h-5 w-5 text-blue-600" />
            <h2 className="text-lg font-semibold text-gray-900">Property pages</h2>
            <span className="ml-auto text-xs text-gray-500">
              {properties.filter((property) => !property.verification || property.pending_review).length} awaiting review
            </span>
          </div>

          {properties.length === 0 ? (
            <p className="text-sm text-gray-500">No property pages have been created yet.</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {properties.map((property) => {
                const pending = !property.verification || property.pending_review;
                return (
                  <div key={property.id} className="flex items-start gap-3 rounded-lg border border-gray-100 p-3">
                    <div className="h-14 w-16 shrink-0 overflow-hidden rounded-md bg-gray-100">
                      {property.shared_images?.[0]?.url ? (
                        <img
                          src={property.shared_images[0].url}
                          alt={property.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <Building2 className="h-5 w-5 text-gray-300" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start gap-2">
                        <p className="truncate font-semibold text-gray-900">{property.name}</p>
                        {property.verification && !property.pending_review && (
                          <Badge className="bg-green-600 text-white">Live</Badge>
                        )}
                        {!property.verification && (
                          <Badge className="bg-amber-500 text-white">New</Badge>
                        )}
                        {property.verification && property.pending_review && (
                          <Badge className="bg-amber-500 text-white">Edits</Badge>
                        )}
                      </div>
                      <p className="truncate text-xs text-gray-500">{property.location || 'Kisii'}</p>
                      <p className="truncate text-xs text-gray-500">{property.user_phone}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setReviewingProperty(property)}
                          className="text-xs font-medium text-blue-600 underline"
                        >
                          Review details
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
                        {pending && (
                          <Button
                            size="sm"
                            className="h-7 bg-green-600 px-2 text-xs text-white hover:bg-green-700"
                            onClick={() => handleApproveProperty(property)}
                          >
                            Approve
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

        {/* Search Results Info */}
        {searchQuery.trim() && (
          <div className="mb-4 p-3 bg-blue-50 rounded-lg">
            <p className="text-sm text-blue-700">
              Found {filteredRooms.length} room{filteredRooms.length !== 1 ? 's' : ''} for "{searchQuery}"
            </p>
          </div>
        )}

        {/* Rooms Grid */}
        <DragDropContext onDragEnd={handleDragEnd}>
          <Droppable droppableId="rooms-droppable" direction="vertical">
            {(provided) => (
              <div
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 px-1 sm:px-2 md:px-4 max-w-full overflow-x-hidden"
                ref={provided.innerRef}
                {...provided.droppableProps}
              >
                {filteredRooms.map((room, index) => (
                  <Draggable key={room.id} draggableId={room.id} index={index}>
                    {(dragProvided, dragSnapshot) => (
                      <div
                        ref={dragProvided.innerRef}
                        {...dragProvided.draggableProps}
                        {...dragProvided.dragHandleProps}
                        style={{
                          ...dragProvided.draggableProps.style,
                          boxShadow: dragSnapshot.isDragging ? '0 4px 16px rgba(0,0,0,0.15)' : undefined,
                        }}
                      >
            <Card 
                          className="hover:shadow-lg transition-shadow cursor-pointer w-full"
              onClick={() => handleEditRoom(room)}
            >
                          {/* Room Image */}
                          <div className="w-full h-40 bg-gray-100 flex items-center justify-center overflow-hidden rounded-t-lg">
                            <img
                              src={room.images && room.images.length > 0 ? room.images[0] : '/placeholder.svg'}
                              alt={room.title}
                              className="w-full h-full object-cover"
                              onError={(e) => { e.currentTarget.src = '/placeholder.svg'; }}
                            />
                          </div>
              <CardHeader className="pb-3">
                <div className="flex justify-between items-start">
                  <CardTitle className="text-lg">{room.title}</CardTitle>
                  <div className="flex gap-1">
                    <Badge className={getStatusColor(room.status)}>
                      {room.status}
                    </Badge>
                    <Badge className={getRoomTypeColor(room.room_type)}>
                      {room.room_type}
                    </Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-gray-600">Price:</span>
                  <span className="font-semibold text-green-600">
                    KES {room.price.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-gray-600">Location:</span>
                  <span className="text-sm">{room.location}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-gray-600">Landlord:</span>
                  <span className="text-sm">{room.landlord_phone || 'Not set'}</span>
                </div>
                <div className="flex items-center gap-2">
                  {room.verification && (
                    <Badge variant="secondary" className="bg-blue-500 text-white text-xs">
                      Verified
                    </Badge>
                  )}
                  {room.wifi && (
                    <Badge variant="outline" className="text-xs">WiFi</Badge>
                  )}
                </div>
                {/* Action Buttons */}
                <div className="flex gap-2 pt-2" onClick={(e) => e.stopPropagation()}>
                  <Button
                    onClick={() => handleEditRoom(room)}
                    size="sm"
                    className="flex-1"
                  >
                    <Edit className="w-4 h-4 mr-1" />
                    Edit
                  </Button>
                  <Button
                    onClick={() => handleDeleteRoom(room.id)}
                    size="sm"
                    variant="destructive"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                              {!room.verification && (
                                <Button
                                  onClick={(e) => { e.stopPropagation(); handleApproveRoom(room.id); }}
                                  size="sm"
                                  variant="default"
                                  className="bg-green-600 hover:bg-green-700 text-white"
                                >
                                  Approve
                                </Button>
                              )}
                </div>
              </CardContent>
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

        {/* Empty State */}
        {filteredRooms.length === 0 && searchQuery.trim() && (
          <div className="text-center py-12">
            <div className="text-gray-400 text-6xl mb-4">🔍</div>
            <h3 className="text-lg font-medium text-gray-900 mb-2">No rooms found</h3>
            <p className="text-gray-500">No rooms match your search for "{searchQuery}"</p>
          </div>
        )}
      </div>

      {/* Property review modal */}
      <Dialog open={!!reviewingProperty} onOpenChange={(open) => { if (!open) setReviewingProperty(null); }}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          {reviewingProperty && (
            <>
              <DialogHeader>
                <DialogTitle>{reviewingProperty.name}</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div className="text-sm text-gray-600">
                  <p>{reviewingProperty.location || 'Kisii'}</p>
                  <p className="font-mono text-xs">{reviewingProperty.user_phone}</p>
                  <p className="mt-1 text-xs">
                    {reviewingProperty.verification
                      ? reviewingProperty.pending_review
                        ? 'Approved property with new edits waiting for review'
                        : 'Live property page'
                      : 'New property page awaiting approval'}
                  </p>
                </div>

                {reviewingProperty.description && (
                  <p className="text-sm text-gray-700">{reviewingProperty.description}</p>
                )}

                <div>
                  <p className="mb-2 text-sm font-semibold text-gray-900">Shared facility photos</p>
                  {(reviewingProperty.shared_images_pending ?? reviewingProperty.shared_images ?? []).length === 0 ? (
                    <p className="text-xs text-gray-500">No shared facility photos.</p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      {(reviewingProperty.shared_images_pending ?? reviewingProperty.shared_images ?? []).map((image, index) => (
                        <figure key={`${image.url}-${index}`} className="overflow-hidden rounded-lg border bg-gray-50">
                          <img src={image.url} alt={image.caption || 'Shared facility'} className="aspect-[4/3] w-full object-cover" />
                          {image.caption && (
                            <figcaption className="px-2 py-1 text-[11px] text-gray-600">{image.caption}</figcaption>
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
                      Approve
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
                  <Button variant="outline" className="ml-auto" onClick={() => setReviewingProperty(null)}>
                    Close
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Edit Modal */}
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