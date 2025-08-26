import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { 
  tripRealtimeManager, 
  createActivityFeedItem,
  type TripUpdateEvent,
  type ParticipantPresence,
  type ActivityFeedItem 
} from '../utils/realtime'
import { authMiddleware } from '../middleware/auth'
import { supabaseAdmin } from '../config/supabase'

const realtimeRoutes = new Hono()

// Apply authentication to all realtime routes
realtimeRoutes.use('/*', authMiddleware)

// Subscription request schema
const subscriptionSchema = z.object({
  tripId: z.string().uuid('Trip ID must be a valid UUID')
})

// Presence update schema
const presenceUpdateSchema = z.object({
  tripId: z.string().uuid('Trip ID must be a valid UUID'),
  status: z.enum(['online', 'away', 'offline']),
  metadata: z.object({
    device: z.string().optional(),
    location: z.string().optional()
  }).optional()
})

// Operation schema for conflict resolution
const operationSchema = z.object({
  tripId: z.string().uuid('Trip ID must be a valid UUID'),
  type: z.enum(['insert', 'update', 'delete']),
  path: z.string().min(1, 'Path is required'),
  value: z.any().optional(),
  oldValue: z.any().optional(),
  operationId: z.string().min(1, 'Operation ID is required')
})

// Broadcast event schema
const broadcastEventSchema = z.object({
  tripId: z.string().uuid('Trip ID must be a valid UUID'),
  eventType: z.enum(['trip_updated', 'participant_joined', 'participant_left', 'participant_role_changed']),
  changes: z.record(z.any()),
  metadata: z.record(z.any()).optional()
})

/**
 * POST /api/v2/realtime/subscribe
 * Subscribe to real-time updates for a specific trip
 */
realtimeRoutes.post(
  '/subscribe',
  zValidator('json', subscriptionSchema),
  async (c) => {
    try {
      const { tripId } = c.req.valid('json')
      const user = c.get('user')
      
      // Verify user has access to this trip
      const { data: participant, error } = await supabaseAdmin
        .from('trip_participants')
        .select('id, role, status')
        .eq('trip_id', tripId)
        .eq('user_id', user.id)
        .single()

      if (error || !participant) {
        return c.json({
          success: false,
          error: {
            code: 'FORBIDDEN',
            message: 'You do not have access to this trip',
            timestamp: new Date().toISOString(),
            path: c.req.path,
            requestId: crypto.randomUUID()
          }
        }, 403)
      }

      if (participant.status !== 'ACCEPTED') {
        return c.json({
          success: false,
          error: {
            code: 'TRIP_ACCESS_PENDING',
            message: 'Trip invitation is still pending',
            timestamp: new Date().toISOString(),
            path: c.req.path,
            requestId: crypto.randomUUID()
          }
        }, 403)
      }

      // Set up real-time subscription
      const channel = await tripRealtimeManager.subscribeToTripUpdates(
        tripId,
        (event: TripUpdateEvent) => {
          console.log(`📡 Trip event for ${tripId}:`, event.eventType)
        }
      )

      // Track user presence
      await tripRealtimeManager.trackParticipantPresence(
        tripId,
        user.id,
        'online',
        {
          device: c.req.header('User-Agent')?.substring(0, 100) || 'unknown',
          location: c.req.header('CF-IPCountry') || 'unknown'
        }
      )

      return c.json({
        success: true,
        data: {
          tripId,
          subscriptionId: `trip:${tripId}`,
          message: 'Successfully subscribed to real-time updates',
          timestamp: new Date().toISOString()
        }
      }, 200)

    } catch (error) {
      console.error('❌ Realtime subscription error:', error)
      return c.json({
        success: false,
        error: {
          code: 'SUBSCRIPTION_ERROR',
          message: 'Failed to set up real-time subscription',
          timestamp: new Date().toISOString(),
          path: c.req.path,
          requestId: crypto.randomUUID()
        }
      }, 500)
    }
  }
)

/**
 * POST /api/v2/realtime/unsubscribe
 * Unsubscribe from real-time updates for a specific trip
 */
realtimeRoutes.post(
  '/unsubscribe',
  zValidator('json', subscriptionSchema),
  async (c) => {
    try {
      const { tripId } = c.req.valid('json')
      const user = c.get('user')

      // Update user presence to offline
      await tripRealtimeManager.trackParticipantPresence(
        tripId,
        user.id,
        'offline'
      )

      // Note: We don't fully unsubscribe here as other users might still be subscribed
      // The subscription is managed at the server level
      
      return c.json({
        success: true,
        data: {
          tripId,
          message: 'Successfully unsubscribed from real-time updates',
          timestamp: new Date().toISOString()
        }
      }, 200)

    } catch (error) {
      console.error('❌ Realtime unsubscription error:', error)
      return c.json({
        success: false,
        error: {
          code: 'UNSUBSCRIPTION_ERROR',
          message: 'Failed to unsubscribe from real-time updates',
          timestamp: new Date().toISOString(),
          path: c.req.path,
          requestId: crypto.randomUUID()
        }
      }, 500)
    }
  }
)

/**
 * PUT /api/v2/realtime/presence
 * Update participant presence status
 */
realtimeRoutes.put(
  '/presence',
  zValidator('json', presenceUpdateSchema),
  async (c) => {
    try {
      const { tripId, status, metadata } = c.req.valid('json')
      const user = c.get('user')

      // Verify user has access to this trip
      const { data: participant, error } = await supabaseAdmin
        .from('trip_participants')
        .select('id, role')
        .eq('trip_id', tripId)
        .eq('user_id', user.id)
        .single()

      if (error || !participant) {
        return c.json({
          success: false,
          error: {
            code: 'FORBIDDEN',
            message: 'You do not have access to this trip',
            timestamp: new Date().toISOString(),
            path: c.req.path,
            requestId: crypto.randomUUID()
          }
        }, 403)
      }

      // Update presence
      await tripRealtimeManager.trackParticipantPresence(
        tripId,
        user.id,
        status,
        metadata
      )

      return c.json({
        success: true,
        data: {
          tripId,
          userId: user.id,
          status,
          timestamp: new Date().toISOString()
        }
      }, 200)

    } catch (error) {
      console.error('❌ Presence update error:', error)
      return c.json({
        success: false,
        error: {
          code: 'PRESENCE_UPDATE_ERROR',
          message: 'Failed to update presence status',
          timestamp: new Date().toISOString(),
          path: c.req.path,
          requestId: crypto.randomUUID()
        }
      }, 500)
    }
  }
)

/**
 * GET /api/v2/realtime/trips/:tripId/presence
 * Get current presence status of all trip participants
 */
realtimeRoutes.get(
  '/trips/:tripId/presence',
  zValidator('param', z.object({
    tripId: z.string().uuid('Trip ID must be a valid UUID')
  })),
  async (c) => {
    try {
      const { tripId } = c.req.valid('param')
      const user = c.get('user')

      // Verify user has access to this trip
      const { data: participant, error } = await supabaseAdmin
        .from('trip_participants')
        .select('id, role')
        .eq('trip_id', tripId)
        .eq('user_id', user.id)
        .single()

      if (error || !participant) {
        return c.json({
          success: false,
          error: {
            code: 'FORBIDDEN',
            message: 'You do not have access to this trip',
            timestamp: new Date().toISOString(),
            path: c.req.path,
            requestId: crypto.randomUUID()
          }
        }, 403)
      }

      // Get presence data
      const presence = tripRealtimeManager.getTripPresence(tripId)

      // Enhance with participant details
      const { data: participants, error: participantError } = await supabaseAdmin
        .from('trip_participants')
        .select(`
          user_id,
          role,
          users!inner (
            name,
            avatar_url
          )
        `)
        .eq('trip_id', tripId)
        .eq('status', 'ACCEPTED')

      if (participantError) {
        console.error('❌ Failed to fetch participants:', participantError)
      }

      // Merge presence with participant data
      const enrichedPresence = presence.map(p => {
        const participantInfo = participants?.find(part => part.user_id === p.userId)
        return {
          ...p,
          name: (participantInfo?.users as any)?.name || 'Unknown User',
          avatarUrl: (participantInfo?.users as any)?.avatar_url,
          role: participantInfo?.role
        }
      })

      return c.json({
        success: true,
        data: {
          tripId,
          presence: enrichedPresence,
          totalOnline: presence.filter(p => p.status === 'online').length,
          timestamp: new Date().toISOString()
        }
      }, 200)

    } catch (error) {
      console.error('❌ Presence fetch error:', error)
      return c.json({
        success: false,
        error: {
          code: 'PRESENCE_FETCH_ERROR',
          message: 'Failed to fetch presence information',
          timestamp: new Date().toISOString(),
          path: c.req.path,
          requestId: crypto.randomUUID()
        }
      }, 500)
    }
  }
)

/**
 * POST /api/v2/realtime/operations
 * Apply operational transformation for conflict resolution
 */
realtimeRoutes.post(
  '/operations',
  zValidator('json', operationSchema),
  async (c) => {
    try {
      const operationData = c.req.valid('json')
      const user = c.get('user')

      // Verify user has access to this trip
      const { data: participant, error } = await supabaseAdmin
        .from('trip_participants')
        .select('id, role')
        .eq('trip_id', operationData.tripId)
        .eq('user_id', user.id)
        .single()

      if (error || !participant) {
        return c.json({
          success: false,
          error: {
            code: 'FORBIDDEN',
            message: 'You do not have access to this trip',
            timestamp: new Date().toISOString(),
            path: c.req.path,
            requestId: crypto.randomUUID()
          }
        }, 403)
      }

      // Apply operation with conflict resolution
      const operation = {
        ...operationData,
        userId: user.id,
        timestamp: new Date().toISOString()
      }

      const success = await tripRealtimeManager.applyOperation(
        operationData.tripId,
        operation
      )

      if (!success) {
        return c.json({
          success: false,
          error: {
            code: 'OPERATION_FAILED',
            message: 'Failed to apply operation',
            timestamp: new Date().toISOString(),
            path: c.req.path,
            requestId: crypto.randomUUID()
          }
        }, 409)
      }

      return c.json({
        success: true,
        data: {
          operationId: operation.operationId,
          applied: true,
          timestamp: operation.timestamp
        }
      }, 200)

    } catch (error) {
      console.error('❌ Operation application error:', error)
      return c.json({
        success: false,
        error: {
          code: 'OPERATION_ERROR',
          message: 'Failed to process operation',
          timestamp: new Date().toISOString(),
          path: c.req.path,
          requestId: crypto.randomUUID()
        }
      }, 500)
    }
  }
)

/**
 * POST /api/v2/realtime/broadcast
 * Broadcast custom event to trip participants
 */
realtimeRoutes.post(
  '/broadcast',
  zValidator('json', broadcastEventSchema),
  async (c) => {
    try {
      const eventData = c.req.valid('json')
      const user = c.get('user')

      // Verify user has access to this trip
      const { data: participant, error } = await supabaseAdmin
        .from('trip_participants')
        .select('id, role')
        .eq('trip_id', eventData.tripId)
        .eq('user_id', user.id)
        .single()

      if (error || !participant) {
        return c.json({
          success: false,
          error: {
            code: 'FORBIDDEN',
            message: 'You do not have access to this trip',
            timestamp: new Date().toISOString(),
            path: c.req.path,
            requestId: crypto.randomUUID()
          }
        }, 403)
      }

      // Broadcast event to all trip participants
      await tripRealtimeManager.broadcastTripEvent(eventData.tripId, {
        ...eventData,
        updatedBy: user.id
      })

      return c.json({
        success: true,
        data: {
          tripId: eventData.tripId,
          eventType: eventData.eventType,
          broadcasted: true,
          timestamp: new Date().toISOString()
        }
      }, 200)

    } catch (error) {
      console.error('❌ Event broadcast error:', error)
      return c.json({
        success: false,
        error: {
          code: 'BROADCAST_ERROR',
          message: 'Failed to broadcast event',
          timestamp: new Date().toISOString(),
          path: c.req.path,
          requestId: crypto.randomUUID()
        }
      }, 500)
    }
  }
)

/**
 * GET /api/v2/realtime/trips/:tripId/activity
 * Get real-time activity feed for a trip
 */
realtimeRoutes.get(
  '/trips/:tripId/activity',
  zValidator('param', z.object({
    tripId: z.string().uuid('Trip ID must be a valid UUID')
  })),
  zValidator('query', z.object({
    limit: z.string().transform(val => parseInt(val, 10)).pipe(z.number().min(1).max(100)).optional().default('20'),
    cursor: z.string().optional()
  })),
  async (c) => {
    try {
      const { tripId } = c.req.valid('param')
      const { limit, cursor } = c.req.valid('query')
      const user = c.get('user')

      // Verify user has access to this trip
      const { data: participant, error } = await supabaseAdmin
        .from('trip_participants')
        .select('id, role')
        .eq('trip_id', tripId)
        .eq('user_id', user.id)
        .single()

      if (error || !participant) {
        return c.json({
          success: false,
          error: {
            code: 'FORBIDDEN',
            message: 'You do not have access to this trip',
            timestamp: new Date().toISOString(),
            path: c.req.path,
            requestId: crypto.randomUUID()
          }
        }, 403)
      }

      // Fetch activity feed from database
      let query = supabaseAdmin
        .from('activity_feed')
        .select(`
          id,
          action_type,
          action_target,
          description,
          created_at,
          users!inner (
            name,
            avatar_url
          )
        `)
        .eq('trip_id', tripId)
        .order('created_at', { ascending: false })
        .limit(limit)

      if (cursor) {
        query = query.lt('created_at', cursor)
      }

      const { data: activities, error: activityError } = await query

      if (activityError) {
        console.error('❌ Failed to fetch activity feed:', activityError)
        return c.json({
          success: false,
          error: {
            code: 'ACTIVITY_FETCH_ERROR',
            message: 'Failed to fetch activity feed',
            timestamp: new Date().toISOString(),
            path: c.req.path,
            requestId: crypto.randomUUID()
          }
        }, 500)
      }

      const hasMore = activities.length === limit
      const nextCursor = hasMore && activities.length > 0 
        ? activities[activities.length - 1].created_at 
        : null

      return c.json({
        success: true,
        data: {
          activities: activities.map(activity => ({
            id: activity.id,
            actionType: activity.action_type,
            actionTarget: activity.action_target,
            description: activity.description,
            timestamp: activity.created_at,
            user: {
              name: (activity.users as any)?.name || 'Unknown User',
              avatarUrl: (activity.users as any)?.avatar_url
            }
          })),
          hasMore,
          nextCursor
        }
      }, 200)

    } catch (error) {
      console.error('❌ Activity feed error:', error)
      return c.json({
        success: false,
        error: {
          code: 'ACTIVITY_FEED_ERROR',
          message: 'Failed to fetch activity feed',
          timestamp: new Date().toISOString(),
          path: c.req.path,
          requestId: crypto.randomUUID()
        }
      }, 500)
    }
  }
)

/**
 * GET /api/v2/realtime/status
 * Get real-time system status and active subscriptions
 */
realtimeRoutes.get('/status', async (c) => {
  try {
    const user = c.get('user')
    const activeSubscriptions = tripRealtimeManager.getActiveSubscriptions()

    return c.json({
      success: true,
      data: {
        userId: user.id,
        activeSubscriptions: activeSubscriptions.length,
        subscriptions: activeSubscriptions,
        serverTime: new Date().toISOString(),
        status: 'connected'
      }
    }, 200)

  } catch (error) {
    console.error('❌ Status check error:', error)
    return c.json({
      success: false,
      error: {
        code: 'STATUS_ERROR',
        message: 'Failed to get real-time status',
        timestamp: new Date().toISOString(),
        path: c.req.path,
        requestId: crypto.randomUUID()
      }
    }, 500)
  }
})

export default realtimeRoutes