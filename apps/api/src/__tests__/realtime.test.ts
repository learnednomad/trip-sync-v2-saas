import { describe, test, expect, beforeAll, afterAll, beforeEach } from '@jest/globals'
import request from 'supertest'
import app from '../index'
import { tripRealtimeManager, type TripUpdateEvent } from '../utils/realtime'

// Mock Supabase client
jest.mock('../config/supabase', () => ({
  supabase: {
    channel: jest.fn(() => ({
      on: jest.fn().mockReturnThis(),
      subscribe: jest.fn(),
      send: jest.fn(),
      track: jest.fn(),
    })),
    removeChannel: jest.fn(),
  },
  supabaseAdmin: {
    from: jest.fn(() => ({
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      single: jest.fn().mockResolvedValue({
        data: {
          id: '1',
          role: 'OWNER',
          status: 'ACCEPTED'
        },
        error: null
      }),
      limit: jest.fn().mockReturnThis(),
      order: jest.fn().mockReturnThis(),
      lt: jest.fn().mockReturnThis()
    }))
  }
}))

// Mock JWT token for testing
const mockJWT = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'

// Mock authenticated user
const mockUser = {
  id: 'user-123',
  email: 'test@example.com',
  name: 'Test User'
}

describe('Real-time API Endpoints', () => {
  const tripId = 'trip-123'
  const baseURL = '/api/v2/realtime'

  beforeAll(() => {
    // Mock auth middleware to bypass authentication in tests
    jest.doMock('../middleware/auth', () => ({
      authMiddleware: (c: any, next: any) => {
        c.set('user', mockUser)
        return next()
      }
    }))
  })

  afterAll(async () => {
    // Cleanup any subscriptions
    await tripRealtimeManager.cleanup()
  })

  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('POST /subscribe', () => {
    test('should successfully subscribe to trip updates', async () => {
      const subscribeData = {
        tripId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479'
      }

      const response = await request(app)
        .post(`${baseURL}/subscribe`)
        .set('Authorization', `Bearer ${mockJWT}`)
        .send(subscribeData)

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('tripId')
      expect(response.body.data.tripId).toBe(subscribeData.tripId)
      expect(response.body.data).toHaveProperty('subscriptionId')
      expect(response.body.data).toHaveProperty('timestamp')
    })

    test('should reject invalid trip ID format', async () => {
      const subscribeData = {
        tripId: 'invalid-uuid'
      }

      const response = await request(app)
        .post(`${baseURL}/subscribe`)
        .set('Authorization', `Bearer ${mockJWT}`)
        .send(subscribeData)

      expect(response.status).toBe(400)
      expect(response.body.success).toBe(false)
      expect(response.body.error.code).toBe('VALIDATION_ERROR')
    })

    test('should require authentication', async () => {
      const subscribeData = {
        tripId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479'
      }

      const response = await request(app)
        .post(`${baseURL}/subscribe`)
        .send(subscribeData)

      expect(response.status).toBe(401)
    })
  })

  describe('POST /unsubscribe', () => {
    test('should successfully unsubscribe from trip updates', async () => {
      const unsubscribeData = {
        tripId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479'
      }

      const response = await request(app)
        .post(`${baseURL}/unsubscribe`)
        .set('Authorization', `Bearer ${mockJWT}`)
        .send(unsubscribeData)

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('tripId')
      expect(response.body.data.tripId).toBe(unsubscribeData.tripId)
    })

    test('should validate trip ID format', async () => {
      const unsubscribeData = {
        tripId: 'not-a-uuid'
      }

      const response = await request(app)
        .post(`${baseURL}/unsubscribe`)
        .set('Authorization', `Bearer ${mockJWT}`)
        .send(unsubscribeData)

      expect(response.status).toBe(400)
    })
  })

  describe('PUT /presence', () => {
    test('should update participant presence status', async () => {
      const presenceData = {
        tripId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
        status: 'online' as const,
        metadata: {
          device: 'Chrome',
          location: 'US'
        }
      }

      const response = await request(app)
        .put(`${baseURL}/presence`)
        .set('Authorization', `Bearer ${mockJWT}`)
        .send(presenceData)

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('tripId')
      expect(response.body.data).toHaveProperty('userId')
      expect(response.body.data).toHaveProperty('status')
      expect(response.body.data.status).toBe('online')
    })

    test('should validate presence status enum', async () => {
      const presenceData = {
        tripId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
        status: 'invalid-status'
      }

      const response = await request(app)
        .put(`${baseURL}/presence`)
        .set('Authorization', `Bearer ${mockJWT}`)
        .send(presenceData)

      expect(response.status).toBe(400)
      expect(response.body.success).toBe(false)
    })
  })

  describe('GET /trips/:tripId/presence', () => {
    test('should get trip presence information', async () => {
      const tripIdUuid = 'f47ac10b-58cc-4372-a567-0e02b2c3d479'

      const response = await request(app)
        .get(`${baseURL}/trips/${tripIdUuid}/presence`)
        .set('Authorization', `Bearer ${mockJWT}`)

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('tripId')
      expect(response.body.data).toHaveProperty('presence')
      expect(response.body.data).toHaveProperty('totalOnline')
      expect(Array.isArray(response.body.data.presence)).toBe(true)
    })

    test('should validate trip ID parameter', async () => {
      const response = await request(app)
        .get(`${baseURL}/trips/invalid-uuid/presence`)
        .set('Authorization', `Bearer ${mockJWT}`)

      expect(response.status).toBe(400)
    })
  })

  describe('POST /operations', () => {
    test('should apply operational transformation', async () => {
      const operationData = {
        tripId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
        type: 'update' as const,
        path: 'name',
        value: 'Updated Trip Name',
        oldValue: 'Old Trip Name',
        operationId: 'op-123'
      }

      const response = await request(app)
        .post(`${baseURL}/operations`)
        .set('Authorization', `Bearer ${mockJWT}`)
        .send(operationData)

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('operationId')
      expect(response.body.data).toHaveProperty('applied')
      expect(response.body.data.applied).toBe(true)
    })

    test('should validate operation type', async () => {
      const operationData = {
        tripId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
        type: 'invalid-type',
        path: 'name',
        operationId: 'op-123'
      }

      const response = await request(app)
        .post(`${baseURL}/operations`)
        .set('Authorization', `Bearer ${mockJWT}`)
        .send(operationData)

      expect(response.status).toBe(400)
    })
  })

  describe('POST /broadcast', () => {
    test('should broadcast custom event to participants', async () => {
      const broadcastData = {
        tripId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
        eventType: 'trip_updated' as const,
        changes: { name: 'New Trip Name' },
        metadata: { source: 'mobile_app' }
      }

      const response = await request(app)
        .post(`${baseURL}/broadcast`)
        .set('Authorization', `Bearer ${mockJWT}`)
        .send(broadcastData)

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('tripId')
      expect(response.body.data).toHaveProperty('eventType')
      expect(response.body.data).toHaveProperty('broadcasted')
      expect(response.body.data.broadcasted).toBe(true)
    })

    test('should validate event type', async () => {
      const broadcastData = {
        tripId: 'f47ac10b-58cc-4372-a567-0e02b2c3d479',
        eventType: 'invalid_event',
        changes: {}
      }

      const response = await request(app)
        .post(`${baseURL}/broadcast`)
        .set('Authorization', `Bearer ${mockJWT}`)
        .send(broadcastData)

      expect(response.status).toBe(400)
    })
  })

  describe('GET /trips/:tripId/activity', () => {
    test('should get trip activity feed', async () => {
      const tripIdUuid = 'f47ac10b-58cc-4372-a567-0e02b2c3d479'

      const response = await request(app)
        .get(`${baseURL}/trips/${tripIdUuid}/activity`)
        .set('Authorization', `Bearer ${mockJWT}`)

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('activities')
      expect(response.body.data).toHaveProperty('hasMore')
      expect(Array.isArray(response.body.data.activities)).toBe(true)
    })

    test('should support pagination with limit and cursor', async () => {
      const tripIdUuid = 'f47ac10b-58cc-4372-a567-0e02b2c3d479'

      const response = await request(app)
        .get(`${baseURL}/trips/${tripIdUuid}/activity?limit=10&cursor=2023-12-01T00:00:00Z`)
        .set('Authorization', `Bearer ${mockJWT}`)

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
    })

    test('should validate limit parameter', async () => {
      const tripIdUuid = 'f47ac10b-58cc-4372-a567-0e02b2c3d479'

      const response = await request(app)
        .get(`${baseURL}/trips/${tripIdUuid}/activity?limit=101`)
        .set('Authorization', `Bearer ${mockJWT}`)

      expect(response.status).toBe(400)
    })
  })

  describe('GET /status', () => {
    test('should get real-time system status', async () => {
      const response = await request(app)
        .get(`${baseURL}/status`)
        .set('Authorization', `Bearer ${mockJWT}`)

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('userId')
      expect(response.body.data).toHaveProperty('activeSubscriptions')
      expect(response.body.data).toHaveProperty('status')
      expect(response.body.data.status).toBe('connected')
    })
  })
})

describe('TripRealtimeManager', () => {
  let manager: typeof tripRealtimeManager

  beforeEach(() => {
    manager = tripRealtimeManager
  })

  afterEach(async () => {
    await manager.cleanup()
  })

  describe('subscribeToTripUpdates', () => {
    test('should create a subscription channel', async () => {
      const mockCallback = jest.fn()
      const tripId = 'test-trip-123'

      const channel = await manager.subscribeToTripUpdates(tripId, mockCallback)
      
      expect(channel).toBeDefined()
      expect(manager.getActiveSubscriptions()).toContain(tripId)
    })

    test('should reuse existing channel for same trip', async () => {
      const mockCallback1 = jest.fn()
      const mockCallback2 = jest.fn()
      const tripId = 'test-trip-123'

      const channel1 = await manager.subscribeToTripUpdates(tripId, mockCallback1)
      const channel2 = await manager.subscribeToTripUpdates(tripId, mockCallback2)
      
      expect(channel1).toBe(channel2)
    })
  })

  describe('trackParticipantPresence', () => {
    test('should track participant presence', async () => {
      const tripId = 'test-trip-123'
      const userId = 'user-123'

      await manager.trackParticipantPresence(tripId, userId, 'online', {
        device: 'Chrome',
        location: 'US'
      })

      const presence = manager.getTripPresence(tripId)
      expect(presence).toHaveLength(1)
      expect(presence[0]).toMatchObject({
        userId,
        tripId,
        status: 'online'
      })
    })

    test('should update existing presence', async () => {
      const tripId = 'test-trip-123'
      const userId = 'user-123'

      await manager.trackParticipantPresence(tripId, userId, 'online')
      await manager.trackParticipantPresence(tripId, userId, 'away')

      const presence = manager.getTripPresence(tripId)
      expect(presence).toHaveLength(1)
      expect(presence[0].status).toBe('away')
    })
  })

  describe('broadcastTripEvent', () => {
    test('should broadcast event to trip channel', async () => {
      const tripId = 'test-trip-123'
      const mockCallback = jest.fn()
      
      // First subscribe to the trip
      await manager.subscribeToTripUpdates(tripId, mockCallback)

      const event: TripUpdateEvent = {
        tripId,
        eventType: 'trip_updated',
        changes: { name: 'New Trip Name' },
        updatedBy: 'user-123',
        timestamp: new Date().toISOString()
      }

      await expect(
        manager.broadcastTripEvent(tripId, event)
      ).resolves.not.toThrow()
    })

    test('should handle missing channel gracefully', async () => {
      const tripId = 'non-existent-trip'
      
      const event: TripUpdateEvent = {
        tripId,
        eventType: 'trip_updated',
        changes: {},
        updatedBy: 'user-123',
        timestamp: new Date().toISOString()
      }

      await expect(
        manager.broadcastTripEvent(tripId, event)
      ).resolves.not.toThrow()
    })
  })

  describe('applyOperation', () => {
    test('should apply operation with conflict resolution', async () => {
      const tripId = 'test-trip-123'
      const operation = {
        type: 'update' as const,
        path: 'name',
        value: 'Updated Name',
        oldValue: 'Old Name',
        timestamp: new Date().toISOString(),
        userId: 'user-123',
        operationId: 'op-123',
        tripId
      }

      const result = await manager.applyOperation(tripId, operation)
      expect(result).toBe(true)
    })
  })

  describe('cleanup', () => {
    test('should cleanup all subscriptions', async () => {
      const tripId1 = 'test-trip-1'
      const tripId2 = 'test-trip-2'
      
      await manager.subscribeToTripUpdates(tripId1, jest.fn())
      await manager.subscribeToTripUpdates(tripId2, jest.fn())
      
      expect(manager.getActiveSubscriptions()).toHaveLength(2)
      
      await manager.cleanup()
      
      expect(manager.getActiveSubscriptions()).toHaveLength(0)
    })
  })
})

describe('Activity Feed Utilities', () => {
  test('should create activity feed item from trip event', async () => {
    const { createActivityFeedItem } = await import('../utils/realtime')
    
    const event: TripUpdateEvent = {
      tripId: 'test-trip-123',
      eventType: 'participant_joined',
      changes: { user_id: 'user-456' },
      updatedBy: 'user-456',
      timestamp: new Date().toISOString(),
      metadata: { table: 'trip_participants' }
    }

    const activity = createActivityFeedItem(event, 'John Doe')

    expect(activity).toMatchObject({
      tripId: event.tripId,
      userId: event.updatedBy,
      userName: 'John Doe',
      actionType: 'joined',
      actionTarget: 'participant'
    })
    expect(activity.description).toContain('John Doe')
    expect(activity.description).toContain('joined')
  })

  test('should handle unknown user names', async () => {
    const { createActivityFeedItem } = await import('../utils/realtime')
    
    const event: TripUpdateEvent = {
      tripId: 'test-trip-123',
      eventType: 'trip_updated',
      changes: { name: 'New Name' },
      updatedBy: 'user-456',
      timestamp: new Date().toISOString()
    }

    const activity = createActivityFeedItem(event)

    expect(activity.userName).toBe('Unknown User')
    expect(activity.description).toContain('Unknown User')
  })
})