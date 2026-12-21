import { createClient } from '@supabase/supabase-js'
import { compressImage } from './imageCompression'
import { validateUsername } from './username'

// Direct Supabase configuration - no environment variables needed
const supabaseUrl = 'https://cmeqhzuagqjqamgmbutx.supabase.co'
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNtZXFoenVhZ3FqcWFtZ21idXR4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTA5ODIyNjgsImV4cCI6MjA2NjU1ODI2OH0.pgNEPH46pZV6gb_NvO7BWsMb1bCGwZXU6h8kY4kV9Bs'

// Debug logging
console.log('Supabase URL:', supabaseUrl)
console.log('Supabase Anon Key:', supabaseAnonKey ? '***' + supabaseAnonKey.slice(-4) : 'undefined')

export const supabase = createClient(supabaseUrl, supabaseAnonKey)

// Database types
export type ManagerRole = 'sourcer' | 'owner'

export interface ManagerProfile {
  id: string
  username: string
  phone_number: string
  email?: string | null
  manager_role?: ManagerRole | null
}

export const parseManagerRole = (value: unknown): ManagerRole | null =>
  value === 'sourcer' || value === 'owner' ? value : null

// True when the database has not had add_manager_roles_and_device_locks.sql
// applied yet, so optional role/device calls can degrade gracefully.
export function isMissingMigrationError(error: unknown): boolean {
  if (!error) return false
  if (typeof error === 'string') {
    return /could not find the function|schema cache|does not exist/i.test(error)
  }
  const e = error as { code?: string; message?: string; details?: string; hint?: string }
  const text = `${e.message || ''} ${e.details || ''} ${e.hint || ''}`
  return (
    e.code === 'PGRST202' ||
    e.code === 'PGRST203' ||
    e.code === '42P01' ||
    e.code === '42703' ||
    e.code === '42883' ||
    /could not find the function/i.test(text) ||
    /schema cache/i.test(text) ||
    /does not exist/i.test(text)
  )
}

export interface PropertyImage {
  url: string
  caption?: string
}

export interface PropertyDetailsPending {
  name?: string
  location?: string
  distance_from_campus?: string
  time_from_campus?: string
  description?: string
}

export interface Property {
  id: string
  public_slug: string
  user_phone: string
  name: string
  description: string
  location: string
  distance_from_campus: string
  time_from_campus: string
  rules: string
  rules_pending?: string | null
  shared_images: PropertyImage[]
  shared_images_pending?: PropertyImage[] | null
  details_pending?: PropertyDetailsPending | null
  /** Admin approval / publication gate for the property page. */
  verification: boolean
  pending_review: boolean
  created_at: string
  updated_at: string
}

export interface Room {
  id: string
  room_id: string // Auto-generated sequential room identifier (e.g., "00200", "00201")
  property_id?: string | null
  listing_source?: 'landlord' | 'hustler' | 'independent'
  title: string
  price: number
  deposit?: number
  time_from_campus: string
  distance_from_campus: string
  /** Admin approval / publication gate. Live when also status='vacant'. */
  verification: boolean
  /** Manually controlled premium Verified badge. Independent of approval. */
  is_verified: boolean
  status: 'vacant' | 'occupied' | 'pending' | 'maintenance'
  /** Set when an approved, hidden room is scheduled to return as vacant. */
  go_live_at?: string | null
  room_type: 'bedsitter' | 'single' | 'apartment' | 'studio' | 'shared'
  location: string
  payment_type: 'monthly' | 'quarterly' | 'semester' | 'yearly'
  floor: string
  interior_water_supply: boolean
  ceiling: boolean
  size: string
  sink: boolean
  working_toilet: boolean
  flashable_toilets: boolean
  security_rating: number
  wifi: boolean
  additional_info: string
  landlord_phone: string
  position: number
  images: string[]
  created_at: string
  updated_at: string
  user_phone: string // uploader's phone number
  terms?: string;
}

export interface User {
  id: string
  email: string
  full_name: string
  phone: string
  avatar_url?: string
  created_at: string
}

export interface Booking {
  id: string
  user_id: string
  room_id: string
  check_in_date: string
  check_out_date: string
  status: 'pending' | 'confirmed' | 'cancelled'
  total_amount: number
  created_at: string
}

// Database functions
export const roomsApi = {
  // Get all rooms with optional filters
  async getRooms(filters?: {
    roomType?: string
    area?: string
    priceRange?: string
    status?: string
    verification?: boolean
    user_phone?: string
    property_id?: string
    listing_source?: string
  }) {
    let query = supabase
      .from('rooms')
      .select('*')
      .order('created_at', { ascending: false })

    if (filters?.roomType && filters.roomType !== 'all') {
      query = query.eq('room_type', filters.roomType)
    }

    if (filters?.status && filters.status !== 'all') {
      query = query.eq('status', filters.status)
    }

    if (filters?.verification !== undefined) {
      query = query.eq('verification', filters.verification)
    }

    if (filters?.area && filters.area !== 'all') {
      // Case-insensitive partial match for area/location
      query = query.ilike('location', `%${filters.area}%`);
    }

    if (filters?.priceRange && filters.priceRange !== 'all') {
      // Accepts formats like '2K-4K', '8K+', or numeric '0-10000'
      const range = filters.priceRange.toUpperCase().replace('K', '000').replace('+', '');
      if (range.includes('-')) {
        const [minStr, maxStr] = range.split('-');
        const min = parseInt(minStr);
        const max = parseInt(maxStr);
        if (!isNaN(min)) query = query.gte('price', min);
        if (!isNaN(max)) query = query.lte('price', max);
      } else {
        const min = parseInt(range);
        if (!isNaN(min)) query = query.gte('price', min);
      }
    }

    if (filters?.user_phone) {
      query = query.eq('user_phone', filters.user_phone);
    }

    if (filters?.property_id) {
      query = query.eq('property_id', filters.property_id)
    }

    if (filters?.listing_source) {
      query = query.eq('listing_source', filters.listing_source)
    }

    const { data, error } = await query
    return { data, error }
  },

  // Get a single room by ID
  async getRoom(id: string) {
    const { data, error } = await supabase
      .from('rooms')
      .select('*')
      .eq('id', id)
      .single()
    return { data, error }
  },

  // Public listing URL uses the human room code (for example "00200")
  async getRoomByCode(roomId: string) {
    const { data, error } = await supabase
      .from('rooms')
      .select('*')
      .eq('room_id', roomId)
      .eq('verification', true)
      // Occupied and maintenance rooms are hidden from the public site
      // until the landlord marks them vacant again in Manager.
      .eq('status', 'vacant')
      .limit(1)
      .maybeSingle()
    return { data, error }
  },

  // Create a new room (admin only)
  async createRoom(room: Omit<Room, 'id' | 'created_at' | 'updated_at'>) {
    console.log('Creating room with data:', room);
    
    const { data, error } = await supabase
      .from('rooms')
      .insert([room])
      .select()
      .single()
    
    if (error) {
      console.error('Supabase create room error:', error);
      return { data: null, error }
    }
    
    console.log('Room created successfully:', data);
    return { data, error: null }
  },

  // Update a room (admin direct update: edits and status changes apply immediately).
  async updateRoom(id: string, updates: Partial<Room>) {
    const { data, error } = await supabase
      .from('rooms')
      .update(updates)
      .eq('id', id)
      .select()
      .single()
    return { data, error }
  },

  // Room availability change through the lifecycle RPC:
  //   * taking an approved room off the site (anything other than vacant) is immediate;
  //   * returning an approved room as vacant schedules it 90-120 minutes out
  //     (status stays hidden and go_live_at is set) so it cannot go live early;
  //   * unapproved rooms update directly; admin approval publishes a vacant
  //     room immediately.
  async setRoomStatus(id: string, status: Room['status']) {
    const { data, error } = await supabase.rpc('set_room_status', {
      p_room_id: id,
      p_status: status,
    })
    const room = Array.isArray(data) ? (data[0] as Room | undefined) : (data as Room | null)
    return { data: room ?? null, error }
  },

  // Manager edit form: saves the room fields and applies the same delayed
  // re-list / immediate takedown rules to any status change. Manager requests
  // cannot change verification, is_verified, room_id, user_phone or position.
  async managerUpdateRoom(id: string, changes: Partial<Room>) {
    const { data, error } = await supabase.rpc('manager_update_room', {
      p_room_id: id,
      p_changes: changes,
    })
    const room = Array.isArray(data) ? (data[0] as Room | undefined) : (data as Room | null)
    return { data: room ?? null, error }
  },

  // Delete a room (admin only)
  async deleteRoom(id: string) {
    const { error } = await supabase
      .from('rooms')
      .delete()
      .eq('id', id)
    return { error }
  }
}

// Rental property (compound) functions
const slugify = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'property'

export const propertiesApi = {
  async getProperties(filters?: { user_phone?: string; verification?: boolean }) {
    let query = supabase
      .from('properties')
      .select('*')
      .order('created_at', { ascending: false })

    if (filters?.user_phone) {
      query = query.eq('user_phone', filters.user_phone)
    }
    if (filters?.verification !== undefined) {
      query = query.eq('verification', filters.verification)
    }

    const { data, error } = await query
    return { data: data as Property[] | null, error }
  },

  async getPropertyBySlug(slug: string) {
    const { data, error } = await supabase
      .from('properties')
      .select('*')
      .eq('public_slug', slug)
      .eq('verification', true)
      .maybeSingle()
    return { data: data as Property | null, error }
  },

  // Loads the public property page and its rooms in one round trip so the
  // hero image can start downloading as soon as the first response arrives.
  async getPropertyPage(slug: string) {
    const { data, error } = await supabase
      .from('properties')
      .select('*, rooms(*)')
      .eq('public_slug', slug)
      .eq('verification', true)
      .maybeSingle()
    return { data: data as (Property & { rooms?: Room[] }) | null, error }
  },

  async getPropertyById(id: string) {
    const { data, error } = await supabase
      .from('properties')
      .select('*')
      .eq('id', id)
      .maybeSingle()
    return { data: data as Property | null, error }
  },

  async createProperty(property: {
    user_phone: string
    name: string
    description?: string
    location?: string
    distance_from_campus?: string
    time_from_campus?: string
    rules?: string
    shared_images?: PropertyImage[]
  }) {
    const base = slugify(property.name)
    let slug = base

    for (let i = 2; i <= 100; i++) {
      const { data, error: existingError } = await supabase
        .from('properties')
        .select('id')
        .eq('public_slug', slug)
        .maybeSingle()
      if (existingError) return { data: null, error: existingError }
      if (!data) break
      slug = `${base}-${i}`
    }

    const { data, error } = await supabase
      .from('properties')
      .insert([{
        public_slug: slug,
        user_phone: property.user_phone,
        name: property.name,
        description: property.description || '',
        location: property.location || '',
        distance_from_campus: property.distance_from_campus || '',
        time_from_campus: property.time_from_campus || '',
        rules: property.rules || '',
        shared_images: property.shared_images || [],
        verification: false,
        pending_review: false,
      }])
      .select()
      .single()

    return { data: data as Property | null, error }
  },

  async updateProperty(id: string, updates: Partial<Property>) {
    const { data, error } = await supabase
      .from('properties')
      .update(updates)
      .eq('id', id)
      .select()
      .single()
    return { data: data as Property | null, error }
  },

  async deleteProperty(id: string) {
    const { error } = await supabase.from('properties').delete().eq('id', id)
    return { error }
  },

  // Approves a new property page, or promotes every pending part in one step.
  // The admin dashboard resolves approved-property edits part by part instead.
  async approveProperty(id: string) {
    const { data: property, error: fetchError } = await supabase
      .from('properties')
      .select('*')
      .eq('id', id)
      .single()
    if (fetchError || !property) return { data: null, error: fetchError }

    const pendingDetails =
      property.details_pending && typeof property.details_pending === 'object'
        ? (property.details_pending as PropertyDetailsPending)
        : null
    const detailUpdates: Record<string, unknown> = {}
    if (pendingDetails) {
      for (const [key, value] of Object.entries(pendingDetails)) {
        if (typeof value === 'string') detailUpdates[key] = value
      }
    }

    const updates: Record<string, unknown> = {
      ...detailUpdates,
      verification: true,
      pending_review: false,
      rules_pending: null,
      shared_images_pending: null,
      details_pending: null,
      rules: property.rules_pending ?? property.rules,
      shared_images: property.shared_images_pending ?? property.shared_images,
    }

    const { data, error } = await supabase
      .from('properties')
      .update(updates)
      .eq('id', id)
      .select()
      .single()
    return { data: data as Property | null, error }
  },
}

// Storage functions for image upload
export const storageApi = {
  // Upload image to Supabase storage
  async uploadImage(file: File, fileName?: string): Promise<{ url: string; error: any }> {
    const fileExt = file.name.split('.').pop()
    const fileNameWithExt = fileName || `${Date.now()}.${fileExt}`
    
    const { data, error } = await supabase.storage
      .from('images')
      .upload(fileNameWithExt, file, {
        cacheControl: '3600',
        upsert: false
      })

    if (error) {
      return { url: '', error }
    }

    // Get public URL
    const { data: { publicUrl } } = supabase.storage
      .from('images')
      .getPublicUrl(fileNameWithExt)

    return { url: publicUrl, error: null }
  },

  // Upload several gallery photos at once. Images are downsized one at a time
  // (to avoid phone memory spikes) and then uploaded in parallel.
  async uploadImages(
    files: File[],
    onProgress?: (progress: {
      done: number
      total: number
      phase: 'preparing' | 'uploading'
    }) => void
  ): Promise<{ urls: string[]; errors: unknown[] }> {
    if (files.length === 0) {
      return { urls: [], errors: [] }
    }

    const prepared: File[] = []
    for (let index = 0; index < files.length; index++) {
      prepared.push(await compressImage(files[index]))
      onProgress?.({ done: index + 1, total: files.length, phase: 'preparing' })
    }

    let completed = 0
    const results = await Promise.allSettled(
      prepared.map(async (file, index) => {
        const ext =
          (file.name.split('.').pop() || 'jpg')
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '') || 'jpg'
        const fileName = `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 8)}.${ext}`

        const { error } = await supabase.storage
          .from('images')
          .upload(fileName, file, {
            cacheControl: '3600',
            upsert: false,
          })
        if (error) throw error

        completed += 1
        onProgress?.({ done: completed, total: files.length, phase: 'uploading' })

        const { data: { publicUrl } } = supabase.storage
          .from('images')
          .getPublicUrl(fileName)
        return publicUrl
      })
    )

    const urls: string[] = []
    const errors: unknown[] = []
    results.forEach((result) => {
      if (result.status === 'fulfilled') {
        urls.push(result.value)
      } else {
        errors.push(result.reason)
      }
    })

    return { urls, errors }
  },

  // Delete image from storage
  async deleteImage(fileName: string) {
    const { error } = await supabase.storage
      .from('images')
      .remove([fileName])
    return { error }
  },

  // Get public URL for an image
  getImageUrl(fileName: string): string {
    const { data: { publicUrl } } = supabase.storage
      .from('images')
      .getPublicUrl(fileName)
    return publicUrl
  }
}

export const authApi = {
  // Sign up user
  async signUp(
    username: string,
    phone: string,
    password: string,
    email?: string,
    deviceHash?: string | null
  ) {
    const usernameError = validateUsername(username)
    if (usernameError) return { data: null, error: usernameError }

    const args: Record<string, unknown> = {
      p_username: username,
      p_phone_number: phone,
      p_password: password,
      p_email: email ?? null,
    }
    if (deviceHash) args.p_device_hash = deviceHash

    const { data, error } = await supabase.rpc('create_user', args)
    if (error && deviceHash && isMissingMigrationError(error)) {
      // Migration pending: keep signup working until the SQL is applied.
      const legacy = await supabase.rpc('create_user', {
        p_username: username,
        p_phone_number: phone,
        p_password: password,
        p_email: email ?? null,
      })
      return { data: legacy.data, error: legacy.error }
    }
    return { data, error }
  },

  // Sign in user
  async signIn(username: string, phone: string, password: string) {
    const { data, error } = await supabase.rpc('authenticate_user', {
      p_username: username,
      p_phone_number: phone,
      p_password: password
    })
    return { data, error }
  },

  // Sign in admin
  async signInAdmin(username: string, phone: string, password: string) {
    console.log('🚀 authApi.signInAdmin RPC call:', { username, phone, password: '***' + password.slice(-2) });
    
    const { data, error } = await supabase.rpc('authenticate_admin', {
      p_username: username,
      p_phone_number: phone,
      p_password: password
    })
    
    console.log('🚀 authenticate_admin RPC response:', { data, error });
    return { data, error }
  },

  // Reset user password
  async resetPassword(username: string, phone: string, newPassword: string, confirmPassword: string) {
    const { data, error } = await supabase.rpc('reset_user_password', {
      p_username: username,
      p_phone_number: phone,
      p_new_password: newPassword,
      p_confirm_password: confirmPassword
    })
    return { data, error }
  },

  // Sign out (we'll handle this with local state since we're not using Supabase auth)
  async signOut() {
    // Clear local storage or state
    return { error: null }
  },

  // Get current user (we'll handle this with local state)
  async getCurrentUser() {
    // Get user from local storage or state
    const userStr = localStorage.getItem('currentUser')
    const user = userStr ? JSON.parse(userStr) : null
    return { user, error: null }
  },

  // Listen to auth changes (we'll handle this with local state)
  onAuthStateChange(callback: (event: string, session: any) => void) {
    // We'll implement this with local state management
    return { data: { subscription: { unsubscribe: () => {} } } }
  }
}

export const managerApi = {
  // Locks an account into a niche. Only succeeds while manager_role is null.
  async setRole(userId: string, role: ManagerRole) {
    const { data, error } = await supabase.rpc('set_manager_role', {
      p_user_id: userId,
      p_role: role,
    })
    return { data, error }
  },

  // Best-effort device fingerprint gate: one identity per device.
  async claimDevice(userId: string, deviceHash: string) {
    const { data, error } = await supabase.rpc('claim_device', {
      p_user_id: userId,
      p_device_hash: deviceHash,
    })
    return { data, error }
  },
}

export const bookingsApi = {
  // Get user bookings
  async getUserBookings(userId: string) {
    const { data, error } = await supabase
      .from('bookings')
      .select(`
        *,
        rooms (*)
      `)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
    return { data, error }
  },

  // Create a booking
  async createBooking(booking: Omit<Booking, 'id' | 'created_at'>) {
    const { data, error } = await supabase
      .from('bookings')
      .insert([booking])
      .select()
      .single()
    return { data, error }
  },

  // Update booking status
  async updateBookingStatus(id: string, status: Booking['status']) {
    const { data, error } = await supabase
      .from('bookings')
      .update({ status })
      .eq('id', id)
      .select()
      .single()
    return { data, error }
  }
}

export const userApi = {
  // Get user by phone number
  async getUserByPhone(phone: string) {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('phone_number', phone)
      .single()
    return { data, error }
  },

  // Role-aware profile lookup. Falls back before the role migration is applied.
  async getUserProfile(userId: string) {
    const { data, error } = await supabase
      .from('users')
      .select('id,username,phone_number,email,manager_role')
      .eq('id', userId)
      .maybeSingle();

    if (error && isMissingMigrationError(error)) {
      const legacy = await supabase
        .from('users')
        .select('id,username,phone_number,email')
        .eq('id', userId)
        .maybeSingle();
      return {
        data: legacy.data ? { ...legacy.data, manager_role: null, _role_column_missing: true } : legacy.data,
        error: legacy.error,
      };
    }
    return { data, error };
  },

  // Get admin by phone number
  async getAdminByPhone(phone: string) {
    const { data, error } = await supabase
      .from('admins')
      .select('*')
      .eq('phone_number', phone)
      .single()
    return { data, error }
  },

  // Update user
  async updateUser(id: string, updates: any) {
    const { data, error } = await supabase
      .from('users')
      .update(updates)
      .eq('id', id)
      .select()
      .single()
    return { data, error }
  },

  // Update admin
  async updateAdmin(id: string, updates: any) {
    const { data, error } = await supabase
      .from('admins')
      .update(updates)
      .eq('id', id)
      .select()
      .single()
    return { data, error }
  },

  // Get user by username and phone number
  async getUserByUsernameAndPhone(username: string, phone: string) {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('username', username)
      .eq('phone_number', phone)
      .single();
    return { data, error };
  },

  // Public hustler/sourcer + property manager page lookup
  async getUserByUsername(username: string) {
    const { data, error } = await supabase
      .from('users')
      .select('id,username,phone_number,email,manager_role')
      .eq('username', username)
      .maybeSingle();

    if (error && isMissingMigrationError(error)) {
      const legacy = await supabase
        .from('users')
        .select('id,username,phone_number,email')
        .eq('username', username)
        .maybeSingle();
      return {
        data: legacy.data ? { ...legacy.data, manager_role: null } : legacy.data,
        error: legacy.error,
      };
    }
    return { data, error };
  },

  // Finds the account that uploaded a listing. Phones are stored in different
  // formats (07…, +254…, with spaces), so match on the last 9 digits.
  async getUserByPhoneKey(phone: string) {
    const key = (phone || '').replace(/\D/g, '').slice(-9);
    if (key.length < 9) return { data: null, error: null };

    const { data, error } = await supabase
      .from('users')
      .select('id,username,phone_number')
      .ilike('phone_number', `%${key}`)
      .limit(1)
      .maybeSingle();

    return { data, error };
  }
} 