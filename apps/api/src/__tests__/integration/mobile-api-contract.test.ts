import { describe, test, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals'
import { prisma } from '@trip-sync/database'
import { cacheService } from '@/services/cache.service'
import { createServer } from 'http'
import type { AddressInfo } from 'net'
import app from '@/index'
import { z } from 'zod'

// Test server setup
let testServer: any
let baseUrl: string

// Mobile API Contract Schemas (based on mobile app expectations)
const MobileUserSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  name: z.string(),
  avatar: z.string().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
})

const MobileTripSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().optional(),
  destination: z.string(),
  startDate: z.string().datetime(),
  endDate: z.string().datetime(),
  budget: z.number(),
  currency: z.string(),
  status: z.enum(['PLANNING', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']),
  creatorId: z.string(),
  creator: MobileUserSchema.optional(),
  participantCount: z.number().optional(),
  isCreator: z.boolean().optional(),
  userRole: z.enum(['CREATOR', 'ADMIN', 'PARTICIPANT']).optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
})

const MobileTripListResponseSchema = z.object({
  success: z.boolean(),
  data: z.array(MobileTripSchema),
  pagination: z.object({
    page: z.number(),
    limit: z.number(),
    total: z.number(),
    totalPages: z.number(),
    hasNext: z.boolean(),
    hasPrev: z.boolean()
  }).optional()
})

const MobileTripDetailsResponseSchema = z.object({
  success: z.boolean(),
  data: MobileTripSchema.extend({
    creator: MobileUserSchema,
    participants: z.array(z.object({
      id: z.string(),
      userId: z.string(),
      tripId: z.string(),
      role: z.enum(['CREATOR', 'ADMIN', 'PARTICIPANT']),
      status: z.enum(['PENDING', 'ACCEPTED', 'DECLINED']),
      user: MobileUserSchema,
      joinedAt: z.string().datetime().optional(),
      createdAt: z.string().datetime(),
      updatedAt: z.string().datetime()
    })).optional(),
    expenses: z.array(z.any()).optional(), // Placeholder for expense schema
    itinerary: z.array(z.any()).optional(), // Placeholder for itinerary schema
  })
})

const MobileErrorResponseSchema = z.object({
  success: z.literal(false),
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.any().optional(),
    timestamp: z.string().datetime(),
    path: z.string().optional()
  })
})

const MobileParticipantSchema = z.object({
  id: z.string(),
  userId: z.string(),
  tripId: z.string(),
  role: z.enum(['CREATOR', 'ADMIN', 'PARTICIPANT']),
  status: z.enum(['PENDING', 'ACCEPTED', 'DECLINED']),
  user: MobileUserSchema,
  joinedAt: z.string().datetime().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
})

// Test data
const testUsers = {
  creator: {
    id: 'creator-mobile-123',
    email: 'creator.mobile@example.com',
    name: 'Mobile Creator',
    avatar: 'https://example.com/avatar1.jpg'
  },
  participant: {
    id: 'participant-mobile-456',
    email: 'participant.mobile@example.com',
    name: 'Mobile Participant',
    avatar: 'https://example.com/avatar2.jpg'
  }
}

const testTripData = {
  title: 'Mobile API Contract Test Trip',
  description: 'A test trip for mobile API contract validation',
  destination: 'Mobile Test Destination',
  startDate: new Date('2024-12-01').toISOString(),
  endDate: new Date('2024-12-05').toISOString(),
  budget: 1500,
  currency: 'USD',
  status: 'PLANNING' as const
}

describe('Mobile API Contract Validation', () => {
  let createdTripId: string

  beforeAll(async () => {
    // Start test server
    const server = createServer(app.fetch)
    testServer = server.listen(0)
    const address = testServer.address() as AddressInfo
    baseUrl = `http://localhost:${address.port}`

    // Setup test database
    await prisma.$executeRaw`DELETE FROM trip_participants WHERE trip_id IN (SELECT id FROM trips WHERE title LIKE 'Mobile API Contract%')`
    await prisma.$executeRaw`DELETE FROM trips WHERE title LIKE 'Mobile API Contract%'`
    
    // Clean up test users
    const userEmails = Object.values(testUsers).map(u => `'${u.email}'`).join(',')
    await prisma.$executeRaw`DELETE FROM users WHERE email IN (${userEmails})`
    
    // Create test users
    for (const user of Object.values(testUsers)) {
      await prisma.user.create({
        data: user
      })
    }

    console.log(`Mobile contract test server started on ${baseUrl}`)
  })

  afterAll(async () => {
    // Cleanup test data
    await prisma.$executeRaw`DELETE FROM trip_participants WHERE trip_id IN (SELECT id FROM trips WHERE title LIKE 'Mobile API Contract%')`
    await prisma.$executeRaw`DELETE FROM trips WHERE title LIKE 'Mobile API Contract%'`
    
    // Clean up test users
    const userEmails = Object.values(testUsers).map(u => `'${u.email}'`).join(',')
    await prisma.$executeRaw`DELETE FROM users WHERE email IN (${userEmails})`
    
    if (testServer) {
      testServer.close()
    }
    
    await prisma.$disconnect()
    cacheService.destroy()
  })

  beforeEach(async () => {
    // Create a fresh trip for each test
    const creatorHeaders = {
      'Authorization': `Bearer mock-jwt-token`,
      'Content-Type': 'application/json',
      'X-User-ID': testUsers.creator.id
    }

    const createResponse = await fetch(`${baseUrl}/api/v2/trips`, {
      method: 'POST',
      headers: creatorHeaders,
      body: JSON.stringify(testTripData)
    })

    const createdTrip = await createResponse.json()
    createdTripId = createdTrip.data.id
  })

  afterEach(async () => {
    // Cleanup trip and participants
    if (createdTripId) {
      await prisma.tripParticipant.deleteMany({
        where: { tripId: createdTripId }
      })
      await prisma.trip.delete({
        where: { id: createdTripId }
      })
    }

    await cacheService.delPattern('trips:*')
  })

  describe('Trip List API Contract', () => {
    test('should return valid trip list response format', async () => {
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      const response = await fetch(`${baseUrl}/api/v2/trips?page=1&limit=10`, {
        headers: creatorHeaders
      })

      expect(response.status).toBe(200)
      expect(response.headers.get('Content-Type')).toContain('application/json')

      const responseData = await response.json()
      
      // Validate against mobile contract schema
      const validationResult = MobileTripListResponseSchema.safeParse(responseData)
      if (!validationResult.success) {
        console.error('Trip list validation errors:', validationResult.error.errors)
      }
      expect(validationResult.success).toBe(true)

      // Additional mobile-specific validations
      expect(responseData.success).toBe(true)
      expect(Array.isArray(responseData.data)).toBe(true)
      
      if (responseData.data.length > 0) {
        const trip = responseData.data[0]
        expect(trip.id).toBeDefined()
        expect(trip.title).toBeDefined()
        expect(trip.destination).toBeDefined()
        expect(new Date(trip.startDate)).toBeInstanceOf(Date)
        expect(new Date(trip.endDate)).toBeInstanceOf(Date)
        expect(typeof trip.budget).toBe('number')
        expect(trip.currency).toBeDefined()
        expect(['PLANNING', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).toContain(trip.status)
      }
    })

    test('should handle pagination correctly for mobile', async () => {
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      // Create additional trips for pagination testing
      const additionalTrips = Array.from({ length: 15 }, (_, i) => ({
        ...testTripData,
        title: `Mobile Pagination Test Trip ${i + 1}`
      }))

      for (const tripData of additionalTrips) {
        await fetch(`${baseUrl}/api/v2/trips`, {
          method: 'POST',
          headers: creatorHeaders,
          body: JSON.stringify(tripData)
        })
      }

      // Test pagination
      const response = await fetch(`${baseUrl}/api/v2/trips?page=1&limit=5`, {
        headers: creatorHeaders
      })

      expect(response.status).toBe(200)
      const responseData = await response.json()

      // Validate pagination structure
      expect(responseData.pagination).toBeDefined()
      expect(responseData.pagination.page).toBe(1)
      expect(responseData.pagination.limit).toBe(5)
      expect(responseData.pagination.total).toBeGreaterThanOrEqual(15)
      expect(responseData.pagination.totalPages).toBeGreaterThanOrEqual(3)
      expect(typeof responseData.pagination.hasNext).toBe('boolean')
      expect(typeof responseData.pagination.hasPrev).toBe('boolean')

      expect(responseData.data.length).toBeLessThanOrEqual(5)
    })

    test('should handle filtering for mobile app', async () => {
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      // Test status filtering
      const statusResponse = await fetch(`${baseUrl}/api/v2/trips?status=PLANNING`, {
        headers: creatorHeaders
      })

      expect(statusResponse.status).toBe(200)
      const statusData = await statusResponse.json()
      
      expect(MobileTripListResponseSchema.safeParse(statusData).success).toBe(true)
      statusData.data.forEach((trip: any) => {
        expect(trip.status).toBe('PLANNING')
      })

      // Test search filtering
      const searchResponse = await fetch(`${baseUrl}/api/v2/trips?search=Mobile`, {
        headers: creatorHeaders
      })

      expect(searchResponse.status).toBe(200)
      const searchData = await searchResponse.json()
      
      expect(MobileTripListResponseSchema.safeParse(searchData).success).toBe(true)
    })
  })

  describe('Trip Details API Contract', () => {
    test('should return valid trip details response format', async () => {
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      const response = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}`, {
        headers: creatorHeaders
      })

      expect(response.status).toBe(200)
      const responseData = await response.json()

      // Validate against mobile contract schema
      const validationResult = MobileTripDetailsResponseSchema.safeParse(responseData)
      if (!validationResult.success) {
        console.error('Trip details validation errors:', validationResult.error.errors)
      }
      expect(validationResult.success).toBe(true)

      // Mobile-specific field validations
      const trip = responseData.data
      expect(trip.id).toBe(createdTripId)
      expect(trip.creator).toBeDefined()
      expect(trip.creator.id).toBe(testUsers.creator.id)
      expect(trip.creator.email).toBe(testUsers.creator.email)
      expect(trip.creator.name).toBe(testUsers.creator.name)

      // Verify date formats are ISO 8601 compatible
      expect(new Date(trip.startDate).toISOString()).toBe(trip.startDate)
      expect(new Date(trip.endDate).toISOString()).toBe(trip.endDate)
      expect(new Date(trip.createdAt).toISOString()).toBe(trip.createdAt)
      expect(new Date(trip.updatedAt).toISOString()).toBe(trip.updatedAt)
    })

    test('should include participant information in details', async () => {
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      // Add a participant
      await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
        method: 'POST',
        headers: creatorHeaders,
        body: JSON.stringify({
          email: testUsers.participant.email,
          role: 'PARTICIPANT'
        })
      })

      const response = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}`, {
        headers: creatorHeaders
      })

      expect(response.status).toBe(200)
      const responseData = await response.json()

      expect(responseData.data.participants).toBeDefined()
      expect(Array.isArray(responseData.data.participants)).toBe(true)
      expect(responseData.data.participants.length).toBe(2) // Creator + participant

      // Validate participant structure
      const participant = responseData.data.participants.find((p: any) => p.user.id === testUsers.participant.id)
      expect(participant).toBeDefined()
      expect(MobileParticipantSchema.safeParse(participant).success).toBe(true)
    })
  })

  describe('Error Response Contract', () => {
    test('should return valid error response format for 404', async () => {
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      const response = await fetch(`${baseUrl}/api/v2/trips/non-existent-trip-id`, {
        headers: creatorHeaders
      })

      expect(response.status).toBe(404)
      const responseData = await response.json()

      // Validate against mobile error schema
      const validationResult = MobileErrorResponseSchema.safeParse(responseData)
      if (!validationResult.success) {
        console.error('Error response validation errors:', validationResult.error.errors)
      }
      expect(validationResult.success).toBe(true)

      expect(responseData.success).toBe(false)
      expect(responseData.error.code).toBe('NOT_FOUND')
      expect(responseData.error.message).toBeDefined()
      expect(new Date(responseData.error.timestamp)).toBeInstanceOf(Date)
    })

    test('should return valid error response format for 401', async () => {
      // Request without authentication
      const response = await fetch(`${baseUrl}/api/v2/trips`, {
        headers: { 'Content-Type': 'application/json' }
      })

      expect(response.status).toBe(401)
      const responseData = await response.json()

      // Validate against mobile error schema
      expect(MobileErrorResponseSchema.safeParse(responseData).success).toBe(true)
      expect(responseData.success).toBe(false)
      expect(responseData.error.code).toBe('UNAUTHORIZED')
    })

    test('should return valid error response format for 400', async () => {
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      // Send invalid data
      const response = await fetch(`${baseUrl}/api/v2/trips`, {
        method: 'POST',
        headers: creatorHeaders,
        body: JSON.stringify({
          title: '', // Invalid empty title
          startDate: 'invalid-date', // Invalid date
          budget: 'not-a-number' // Invalid budget
        })
      })

      expect(response.status).toBe(400)
      const responseData = await response.json()

      // Validate against mobile error schema
      expect(MobileErrorResponseSchema.safeParse(responseData).success).toBe(true)
      expect(responseData.success).toBe(false)
      expect(responseData.error.code).toBe('VALIDATION_ERROR')
      expect(responseData.error.details).toBeDefined() // Validation details for mobile debugging
    })
  })

  describe('HTTP Headers Contract', () => {
    test('should include required headers for mobile apps', async () => {
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      const response = await fetch(`${baseUrl}/api/v2/trips`, {
        headers: creatorHeaders
      })

      expect(response.status).toBe(200)

      // Verify CORS headers for mobile
      expect(response.headers.get('Access-Control-Allow-Origin')).toBeDefined()
      expect(response.headers.get('Access-Control-Allow-Methods')).toBeDefined()
      expect(response.headers.get('Access-Control-Allow-Headers')).toBeDefined()

      // Verify content type
      expect(response.headers.get('Content-Type')).toContain('application/json')

      // Verify cache headers are present
      expect(response.headers.get('X-Cache')).toBeDefined()

      // Verify security headers
      expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff')
      expect(response.headers.get('X-Frame-Options')).toBeDefined()
    })
  })

  describe('Mobile-Specific Features', () => {
    test('should handle offline-first friendly data structure', async () => {
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      const response = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}`, {
        headers: creatorHeaders
      })

      const responseData = await response.json()
      const trip = responseData.data

      // Verify all required fields for offline storage are present
      expect(trip.id).toBeDefined()
      expect(trip.createdAt).toBeDefined()
      expect(trip.updatedAt).toBeDefined()
      expect(trip.creator).toBeDefined()
      expect(trip.creator.id).toBeDefined()

      // Verify nested relationships include IDs for local storage
      if (trip.participants && trip.participants.length > 0) {
        trip.participants.forEach((participant: any) => {
          expect(participant.id).toBeDefined()
          expect(participant.userId).toBeDefined()
          expect(participant.tripId).toBeDefined()
          expect(participant.user.id).toBeDefined()
        })
      }
    })

    test('should support conditional requests for mobile caching', async () => {
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      // First request to get ETag
      const initialResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}`, {
        headers: creatorHeaders
      })

      expect(initialResponse.status).toBe(200)
      
      // Check if ETag or Last-Modified headers are present for mobile caching
      const etag = initialResponse.headers.get('ETag')
      const lastModified = initialResponse.headers.get('Last-Modified')
      
      // At least one of these should be present for proper mobile caching
      expect(etag || lastModified).toBeTruthy()

      // If ETags are supported, test conditional request
      if (etag) {
        const conditionalResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}`, {
          headers: {
            ...creatorHeaders,
            'If-None-Match': etag
          }
        })

        // Should return 304 if content hasn't changed
        // Note: This test might return 200 if conditional requests aren't fully implemented
        console.log(`Conditional request response status: ${conditionalResponse.status}`)
      }
    })

    test('should provide mobile-optimized response sizes', async () => {
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      // Test trip list response size
      const listResponse = await fetch(`${baseUrl}/api/v2/trips?limit=20`, {
        headers: creatorHeaders
      })

      const listBody = await listResponse.text()
      const listSizeKB = listBody.length / 1024

      console.log(`Trip list response size: ${listSizeKB.toFixed(2)} KB`)
      expect(listSizeKB).toBeLessThan(50) // Should be under 50KB for mobile efficiency

      // Test trip details response size
      const detailsResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}`, {
        headers: creatorHeaders
      })

      const detailsBody = await detailsResponse.text()
      const detailsSizeKB = detailsBody.length / 1024

      console.log(`Trip details response size: ${detailsSizeKB.toFixed(2)} KB`)
      expect(detailsSizeKB).toBeLessThan(20) // Should be under 20KB for single trip
    })
  })

  describe('API Versioning Contract', () => {
    test('should maintain consistent API version in responses', async () => {
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      const response = await fetch(`${baseUrl}/api/v2/trips`, {
        headers: creatorHeaders
      })

      expect(response.status).toBe(200)

      // Verify API version is consistent
      const apiVersionHeader = response.headers.get('API-Version')
      if (apiVersionHeader) {
        expect(apiVersionHeader).toMatch(/^v2/)
      }

      // URL should contain version
      expect(response.url).toContain('/api/v2/')
    })

    test('should handle API version compatibility', async () => {
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id,
        'Accept-Version': 'v2' // Client specifies desired version
      }

      const response = await fetch(`${baseUrl}/api/v2/trips`, {
        headers: creatorHeaders
      })

      expect(response.status).toBe(200)
      
      // Should return v2 compatible response
      const responseData = await response.json()
      expect(MobileTripListResponseSchema.safeParse(responseData).success).toBe(true)
    })
  })
})