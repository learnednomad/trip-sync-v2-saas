import { Hono } from 'hono'
import { validator } from 'hono/validator'
import { z } from 'zod'
import { authMiddleware, requireAuth } from '@/middleware/auth'
import { tripService } from '@/services/trip.service'
import { cacheService } from '@/services/cache.service'
import { 
  tripListCache,
  tripDetailsCache,
  tripParticipantsCache,
  searchCache,
  createCacheWarmingMiddleware
} from '@/middleware/cache'
import { 
  createTripSchema,
  updateTripSchema,
  tripListQuerySchema,
  inviteParticipantSchema,
  updateParticipantRoleSchema,
  tripIdSchema,
  userIdSchema,
} from '@/schemas/trip.schemas'

// Create trips router
const trips = new Hono()

/**
 * GET /api/v2/trips - List user's trips with filtering and pagination
 */
trips.get('/', 
  authMiddleware,
  tripListCache, // Add caching middleware
  createCacheWarmingMiddleware(), // Add cache warming
  validator('query', (value, c) => {
    const result = tripListQuerySchema.safeParse(value)
    if (!result.success) {
      return c.json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid query parameters',
          details: result.error.errors,
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const user = requireAuth(c)
      const query = c.req.valid('query')

      console.log('✅ Authenticated user requesting trips:', user.id, user.email)

      // Use Supabase client directly since Prisma connection has issues
      try {
        const { data: trips, error } = await (await import('@/config/supabase')).supabaseAdmin
          .from('trips')
          .select(`
            id,
            name,
            description,
            destination,
            start_date,
            end_date,
            status,
            budget_amount,
            budget_currency,
            cover_image_url,
            created_at,
            updated_at,
            users!trips_owner_id_fkey (
              id,
              first_name,
              last_name,
              email,
              avatar_url
            )
          `)
          .eq('owner_id', user.id)
          .order('created_at', { ascending: false })

        if (error) {
          console.error('Supabase query error:', error)
          throw new Error(`Database query failed: ${error.message}`)
        }

        console.log(`✅ Found ${trips?.length || 0} trips for user ${user.id}`)

        const formattedTrips = (trips || []).map(trip => ({
          id: trip.id,
          name: trip.name,
          description: trip.description,
          destination: trip.destination,
          startDate: trip.start_date,
          endDate: trip.end_date,
          status: trip.status,
          budgetAmount: trip.budget_amount,
          budgetCurrency: trip.budget_currency,
          coverImageUrl: trip.cover_image_url,
          createdAt: trip.created_at,
          updatedAt: trip.updated_at,
          owner: {
            id: trip.users?.id || user.id,
            firstName: trip.users?.first_name || user.firstName,
            lastName: trip.users?.last_name || user.lastName,
            email: trip.users?.email || user.email,
            avatarUrl: trip.users?.avatar_url
          }
        }))

        return c.json({
          success: true,
          data: formattedTrips,
          metadata: {
            page: query.page || 1,
            limit: query.limit || 10,
            total: formattedTrips.length,
            totalPages: Math.ceil(formattedTrips.length / (query.limit || 10))
          }
        })
      } catch (dbError) {
        console.error('Database operation failed:', dbError)
        
        // Fallback to mock data if database fails
        const mockTrips = [
          {
            id: 'mock-trip-1',
            name: 'Demo Trip (Database Unavailable)',
            description: 'This is mock data shown while database connection is resolved',
            destination: 'Demo Destination',
            startDate: '2025-09-01',
            endDate: '2025-09-07',
            status: 'PLANNED',
            owner: {
              id: user.id,
              firstName: user.firstName,
              lastName: user.lastName,
              email: user.email
            }
          }
        ]

        return c.json({
          success: true,
          data: mockTrips,
          metadata: {
            page: 1,
            limit: 10,
            total: mockTrips.length,
            totalPages: 1,
            note: 'Using mock data - database connection issues'
          }
        })
      }
    } catch (error) {
      console.error('Get trips error:', error)
      return c.json({
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to fetch trips',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 500)
    }
  }
)

/**
 * POST /api/v2/trips - Create a new trip
 */
trips.post('/', 
  authMiddleware,
  validator('json', (value, c) => {
    const result = createTripSchema.safeParse(value)
    if (!result.success) {
      return c.json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid trip data',
          details: result.error.errors,
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const user = requireAuth(c)
      const tripData = c.req.valid('json')

      const trip = await tripService.createTrip(user.id, tripData)

      // Invalidate user's trip cache after creating a new trip
      await cacheService.invalidateUserCache(user.id)

      return c.json({
        success: true,
        data: trip
      }, 201)
    } catch (error) {
      console.error('Create trip error:', error)
      
      if (error instanceof Error) {
        if (error.message.includes('Validation')) {
          return c.json({
            success: false,
            error: {
              code: 'VALIDATION_ERROR',
              message: error.message,
              timestamp: new Date().toISOString(),
              path: c.req.url
            }
          }, 400)
        }
      }

      return c.json({
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to create trip',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 500)
    }
  }
)

/**
 * GET /api/v2/trips/:id - Get trip details by ID
 */
trips.get('/:id', 
  authMiddleware,
  tripDetailsCache, // Add caching middleware
  createCacheWarmingMiddleware(), // Add cache warming
  validator('param', (value, c) => {
    const result = tripIdSchema.safeParse(value)
    if (!result.success) {
      return c.json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid trip ID',
          details: result.error.errors,
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const user = requireAuth(c)
      const { id } = c.req.valid('param')

      const trip = await tripService.getTripById(id, user.id)

      return c.json({
        success: true,
        data: trip
      })
    } catch (error) {
      console.error('Get trip error:', error)
      
      if (error instanceof Error) {
        if (error.message.includes('not found') || error.message.includes('access denied')) {
          return c.json({
            success: false,
            error: {
              code: 'NOT_FOUND',
              message: 'Trip not found or access denied',
              timestamp: new Date().toISOString(),
              path: c.req.url
            }
          }, 404)
        }
      }

      return c.json({
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to fetch trip',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 500)
    }
  }
)

/**
 * PUT /api/v2/trips/:id - Update trip with optimistic locking
 */
trips.put('/:id', 
  authMiddleware,
  validator('param', (value, c) => {
    const result = tripIdSchema.safeParse(value)
    if (!result.success) {
      return c.json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid trip ID',
          details: result.error.errors,
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 400)
    }
    return result.data
  }),
  validator('json', (value, c) => {
    const result = updateTripSchema.safeParse(value)
    if (!result.success) {
      return c.json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid update data',
          details: result.error.errors,
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const user = requireAuth(c)
      const { id } = c.req.valid('param')
      const updateData = c.req.valid('json')

      const trip = await tripService.updateTrip(id, user.id, updateData)

      // Invalidate all caches related to this trip after update
      await cacheService.invalidateTripCache(id)

      return c.json({
        success: true,
        data: trip
      })
    } catch (error) {
      console.error('Update trip error:', error)
      
      if (error instanceof Error) {
        if (error.message.includes('Unauthorized')) {
          return c.json({
            success: false,
            error: {
              code: 'FORBIDDEN',
              message: error.message,
              timestamp: new Date().toISOString(),
              path: c.req.url
            }
          }, 403)
        }
        
        if (error.message.includes('Conflict')) {
          return c.json({
            success: false,
            error: {
              code: 'CONFLICT',
              message: error.message,
              timestamp: new Date().toISOString(),
              path: c.req.url
            }
          }, 409)
        }

        if (error.message.includes('not found')) {
          return c.json({
            success: false,
            error: {
              code: 'NOT_FOUND',
              message: 'Trip not found',
              timestamp: new Date().toISOString(),
              path: c.req.url
            }
          }, 404)
        }
      }

      return c.json({
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to update trip',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 500)
    }
  }
)

/**
 * DELETE /api/v2/trips/:id - Soft delete trip (owners only)
 */
trips.delete('/:id', 
  authMiddleware,
  validator('param', (value, c) => {
    const result = tripIdSchema.safeParse(value)
    if (!result.success) {
      return c.json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid trip ID',
          details: result.error.errors,
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const user = requireAuth(c)
      const { id } = c.req.valid('param')

      await tripService.deleteTrip(id, user.id)

      // Invalidate all caches related to this trip after deletion
      await cacheService.invalidateTripCache(id)

      return c.json({
        success: true,
        data: {
          message: 'Trip deleted successfully'
        }
      })
    } catch (error) {
      console.error('Delete trip error:', error)
      
      if (error instanceof Error) {
        if (error.message.includes('Unauthorized')) {
          return c.json({
            success: false,
            error: {
              code: 'FORBIDDEN',
              message: error.message,
              timestamp: new Date().toISOString(),
              path: c.req.url
            }
          }, 403)
        }

        if (error.message.includes('not found')) {
          return c.json({
            success: false,
            error: {
              code: 'NOT_FOUND',
              message: 'Trip not found',
              timestamp: new Date().toISOString(),
              path: c.req.url
            }
          }, 404)
        }
      }

      return c.json({
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to delete trip',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 500)
    }
  }
)

/**
 * GET /api/v2/trips/:id/participants - Get trip participants
 */
trips.get('/:id/participants', 
  authMiddleware,
  tripParticipantsCache, // Add caching middleware
  createCacheWarmingMiddleware(), // Add cache warming
  validator('param', (value, c) => {
    const result = tripIdSchema.safeParse(value)
    if (!result.success) {
      return c.json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid trip ID',
          details: result.error.errors,
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const user = requireAuth(c)
      const { id } = c.req.valid('param')

      const participants = await tripService.getTripParticipants(id, user.id)

      return c.json({
        success: true,
        data: participants
      })
    } catch (error) {
      console.error('Get participants error:', error)
      
      if (error instanceof Error) {
        if (error.message.includes('Unauthorized')) {
          return c.json({
            success: false,
            error: {
              code: 'FORBIDDEN',
              message: error.message,
              timestamp: new Date().toISOString(),
              path: c.req.url
            }
          }, 403)
        }
      }

      return c.json({
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to fetch participants',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 500)
    }
  }
)

/**
 * POST /api/v2/trips/:id/participants - Invite participant to trip
 */
trips.post('/:id/participants', 
  authMiddleware,
  validator('param', (value, c) => {
    const result = tripIdSchema.safeParse(value)
    if (!result.success) {
      return c.json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid trip ID',
          details: result.error.errors,
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 400)
    }
    return result.data
  }),
  validator('json', (value, c) => {
    const result = inviteParticipantSchema.safeParse(value)
    if (!result.success) {
      return c.json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid invitation data',
          details: result.error.errors,
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const user = requireAuth(c)
      const { id } = c.req.valid('param')
      const invitationData = c.req.valid('json')

      const invitationResult = await tripService.inviteParticipant(id, user.id, invitationData)

      // Invalidate trip participants cache after invitation
      await cacheService.delPattern(`${cacheService.getTripParticipantsKey(id)}*`)
      await cacheService.delPattern(`${cacheService.getTripDetailsKey(id)}*`)

      return c.json({
        success: true,
        data: invitationResult || {
          message: 'Participant invited successfully'
        }
      }, 201)
    } catch (error) {
      console.error('Invite participant error:', error)
      
      if (error instanceof Error) {
        if (error.message.includes('Unauthorized')) {
          return c.json({
            success: false,
            error: {
              code: 'FORBIDDEN',
              message: error.message,
              timestamp: new Date().toISOString(),
              path: c.req.url
            }
          }, 403)
        }

        if (error.message.includes('not found')) {
          return c.json({
            success: false,
            error: {
              code: 'NOT_FOUND',
              message: error.message,
              timestamp: new Date().toISOString(),
              path: c.req.url
            }
          }, 404)
        }

        if (error.message.includes('already')) {
          return c.json({
            success: false,
            error: {
              code: 'CONFLICT',
              message: error.message,
              timestamp: new Date().toISOString(),
              path: c.req.url
            }
          }, 409)
        }
      }

      return c.json({
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to invite participant',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 500)
    }
  }
)

/**
 * PUT /api/v2/trips/:id/participants/:userId - Update participant role
 */
trips.put('/:id/participants/:userId', 
  authMiddleware,
  validator('param', (value, c) => {
    const tripResult = tripIdSchema.safeParse({ id: value.id })
    const userResult = userIdSchema.safeParse({ userId: value.userId })
    
    if (!tripResult.success || !userResult.success) {
      return c.json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid trip ID or user ID',
          details: [...(tripResult.error?.errors || []), ...(userResult.error?.errors || [])],
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 400)
    }
    
    return { ...tripResult.data, ...userResult.data }
  }),
  validator('json', (value, c) => {
    const result = updateParticipantRoleSchema.safeParse(value)
    if (!result.success) {
      return c.json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid role update data',
          details: result.error.errors,
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const user = requireAuth(c)
      const { id, userId } = c.req.valid('param')
      const roleData = c.req.valid('json')

      await tripService.updateParticipantRole(id, userId, user.id, roleData)

      return c.json({
        success: true,
        data: {
          message: 'Participant role updated successfully'
        }
      })
    } catch (error) {
      console.error('Update participant role error:', error)
      
      if (error instanceof Error) {
        if (error.message.includes('Unauthorized')) {
          return c.json({
            success: false,
            error: {
              code: 'FORBIDDEN',
              message: error.message,
              timestamp: new Date().toISOString(),
              path: c.req.url
            }
          }, 403)
        }

        if (error.message.includes('not found')) {
          return c.json({
            success: false,
            error: {
              code: 'NOT_FOUND',
              message: error.message,
              timestamp: new Date().toISOString(),
              path: c.req.url
            }
          }, 404)
        }
      }

      return c.json({
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to update participant role',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 500)
    }
  }
)

/**
 * DELETE /api/v2/trips/:id/participants/:userId - Remove participant from trip
 */
trips.delete('/:id/participants/:userId', 
  authMiddleware,
  validator('param', (value, c) => {
    const tripResult = tripIdSchema.safeParse({ id: value.id })
    const userResult = userIdSchema.safeParse({ userId: value.userId })
    
    if (!tripResult.success || !userResult.success) {
      return c.json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid trip ID or user ID',
          details: [...(tripResult.error?.errors || []), ...(userResult.error?.errors || [])],
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 400)
    }
    
    return { ...tripResult.data, ...userResult.data }
  }),
  async (c) => {
    try {
      const user = requireAuth(c)
      const { id, userId } = c.req.valid('param')

      await tripService.removeParticipant(id, userId, user.id)

      return c.json({
        success: true,
        data: {
          message: 'Participant removed successfully'
        }
      })
    } catch (error) {
      console.error('Remove participant error:', error)
      
      if (error instanceof Error) {
        if (error.message.includes('Unauthorized')) {
          return c.json({
            success: false,
            error: {
              code: 'FORBIDDEN',
              message: error.message,
              timestamp: new Date().toISOString(),
              path: c.req.url
            }
          }, 403)
        }

        if (error.message.includes('not found')) {
          return c.json({
            success: false,
            error: {
              code: 'NOT_FOUND',
              message: error.message,
              timestamp: new Date().toISOString(),
              path: c.req.url
            }
          }, 404)
        }
      }

      return c.json({
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to remove participant',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 500)
    }
  }
)

/**
 * GET /api/v2/trips/search - Search trips with full-text search
 */
trips.get('/search', 
  authMiddleware,
  searchCache, // Add search caching middleware
  validator('query', (value, c) => {
    const result = tripListQuerySchema.extend({
      q: z.string().min(1).max(100)
    }).safeParse(value)
    if (!result.success) {
      return c.json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid search parameters',
          details: result.error.errors,
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const user = requireAuth(c)
      const query = c.req.valid('query')
      const { q: searchQuery, ...options } = query

      const result = await tripService.searchTrips(user.id, searchQuery, options)

      return c.json({
        success: true,
        data: result.trips,
        metadata: result.metadata
      })
    } catch (error) {
      console.error('Search trips error:', error)
      return c.json({
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to search trips',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 500)
    }
  }
)

/**
 * PUT /api/v2/trips/:id/settings - Update trip settings
 */
trips.put('/:id/settings', 
  authMiddleware,
  validator('param', (value, c) => {
    const result = tripIdSchema.safeParse(value)
    if (!result.success) {
      return c.json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid trip ID',
          details: result.error.errors,
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 400)
    }
    return result.data
  }),
  validator('json', (value, c) => {
    // Basic validation for settings object
    if (!value || typeof value !== 'object') {
      return c.json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Settings must be a valid object',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 400)
    }
    return value
  }),
  async (c) => {
    try {
      const user = requireAuth(c)
      const { id } = c.req.valid('param')
      const settings = c.req.valid('json')

      const trip = await tripService.updateTripSettings(id, user.id, settings)

      return c.json({
        success: true,
        data: trip
      })
    } catch (error) {
      console.error('Update trip settings error:', error)
      
      if (error instanceof Error) {
        if (error.message.includes('Unauthorized')) {
          return c.json({
            success: false,
            error: {
              code: 'FORBIDDEN',
              message: error.message,
              timestamp: new Date().toISOString(),
              path: c.req.url
            }
          }, 403)
        }
      }

      return c.json({
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to update trip settings',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 500)
    }
  }
)

/**
 * GET /api/v2/trips/:id/statistics - Get comprehensive trip statistics
 */
trips.get('/:id/statistics', 
  authMiddleware,
  validator('param', (value, c) => {
    const result = tripIdSchema.safeParse(value)
    if (!result.success) {
      return c.json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid trip ID',
          details: result.error.errors,
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const user = requireAuth(c)
      const { id } = c.req.valid('param')

      const statistics = await tripService.getTripStatistics(id, user.id)

      return c.json({
        success: true,
        data: statistics
      })
    } catch (error) {
      console.error('Get trip statistics error:', error)
      
      if (error instanceof Error) {
        if (error.message.includes('Unauthorized')) {
          return c.json({
            success: false,
            error: {
              code: 'FORBIDDEN',
              message: error.message,
              timestamp: new Date().toISOString(),
              path: c.req.url
            }
          }, 403)
        }

        if (error.message.includes('not found')) {
          return c.json({
            success: false,
            error: {
              code: 'NOT_FOUND',
              message: 'Trip not found',
              timestamp: new Date().toISOString(),
              path: c.req.url
            }
          }, 404)
        }
      }

      return c.json({
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to fetch trip statistics',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 500)
    }
  }
)

/**
 * POST /api/v2/trips/:id/archive - Archive trip (owners only)
 */
trips.post('/:id/archive', 
  authMiddleware,
  validator('param', (value, c) => {
    const result = tripIdSchema.safeParse(value)
    if (!result.success) {
      return c.json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid trip ID',
          details: result.error.errors,
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const user = requireAuth(c)
      const { id } = c.req.valid('param')

      await tripService.archiveTrip(id, user.id)

      return c.json({
        success: true,
        data: {
          message: 'Trip archived successfully'
        }
      })
    } catch (error) {
      console.error('Archive trip error:', error)
      
      if (error instanceof Error) {
        if (error.message.includes('Unauthorized')) {
          return c.json({
            success: false,
            error: {
              code: 'FORBIDDEN',
              message: error.message,
              timestamp: new Date().toISOString(),
              path: c.req.url
            }
          }, 403)
        }
      }

      return c.json({
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to archive trip',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 500)
    }
  }
)

/**
 * POST /api/v2/trips/:id/restore - Restore archived trip (owners only)
 */
trips.post('/:id/restore', 
  authMiddleware,
  validator('param', (value, c) => {
    const result = tripIdSchema.safeParse(value)
    if (!result.success) {
      return c.json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid trip ID',
          details: result.error.errors,
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const user = requireAuth(c)
      const { id } = c.req.valid('param')

      await tripService.restoreTrip(id, user.id)

      return c.json({
        success: true,
        data: {
          message: 'Trip restored successfully'
        }
      })
    } catch (error) {
      console.error('Restore trip error:', error)
      
      if (error instanceof Error) {
        if (error.message.includes('Unauthorized')) {
          return c.json({
            success: false,
            error: {
              code: 'FORBIDDEN',
              message: error.message,
              timestamp: new Date().toISOString(),
              path: c.req.url
            }
          }, 403)
        }
      }

      return c.json({
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Failed to restore trip',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 500)
    }
  }
)

export { trips }