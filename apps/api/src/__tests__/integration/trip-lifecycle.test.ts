import { describe, test, expect, beforeAll, afterAll, beforeEach, afterEach, jest } from '@jest/globals'
import { Hono } from 'hono'
import { serve } from '@hono/node-server'
import { prisma } from '@trip-sync/database'
import { cacheService } from '@/services/cache.service'
import app from '@/index'
import { createServer } from 'http'
import type { AddressInfo } from 'net'

// Test server setup
let testServer: any
let baseUrl: string

// Test data
const testUser = {
  id: 'test-user-123',
  email: 'test@example.com',
  name: 'Test User'
}

const testTripData = {
  title: 'Integration Test Trip',
  description: 'A test trip for integration testing',
  destination: 'Test Destination',
  startDate: new Date('2024-12-01').toISOString(),
  endDate: new Date('2024-12-05').toISOString(),
  budget: 1000,
  currency: 'USD',
  status: 'PLANNING' as const
}

describe('Trip Lifecycle Integration Tests', () => {
  beforeAll(async () => {
    // Start test server
    const server = createServer(app.fetch)
    testServer = server.listen(0)
    const address = testServer.address() as AddressInfo
    baseUrl = `http://localhost:${address.port}`

    // Setup test database
    await prisma.$executeRaw`DELETE FROM trips WHERE title LIKE 'Integration Test%'`
    await prisma.$executeRaw`DELETE FROM users WHERE email = 'test@example.com'`
    
    // Create test user
    await prisma.user.create({
      data: testUser
    })
    
    console.log(`Test server started on ${baseUrl}`)
  })

  afterAll(async () => {
    // Cleanup test data
    await prisma.$executeRaw`DELETE FROM trips WHERE title LIKE 'Integration Test%'`
    await prisma.$executeRaw`DELETE FROM users WHERE email = 'test@example.com'`
    
    // Stop test server
    if (testServer) {
      testServer.close()
    }
    
    // Disconnect Prisma
    await prisma.$disconnect()
    
    // Cleanup cache
    cacheService.destroy()
  })

  beforeEach(() => {
    // Reset cache metrics before each test
    cacheService.resetMetrics()
  })

  afterEach(async () => {
    // Clear cache after each test
    await cacheService.delPattern('trips:*')
    await cacheService.delPattern('users:*')
  })

  describe('Complete Trip Lifecycle', () => {
    let createdTripId: string
    let authHeaders: Record<string, string>

    beforeEach(() => {
      // Mock authentication headers
      authHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUser.id
      }
    })

    test('should create, read, update, and delete a trip successfully', async () => {
      // Step 1: Create Trip
      const createResponse = await fetch(`${baseUrl}/api/v2/trips`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(testTripData)
      })

      expect(createResponse.status).toBe(201)
      const createdTrip = await createResponse.json()
      expect(createdTrip.success).toBe(true)
      expect(createdTrip.data.title).toBe(testTripData.title)
      expect(createdTrip.data.creatorId).toBe(testUser.id)
      
      createdTripId = createdTrip.data.id

      // Verify cache invalidation after create
      const cacheMetrics = cacheService.getMetrics()
      expect(cacheMetrics.deletes).toBeGreaterThan(0)

      // Step 2: Read Trip (should cache the result)
      const readResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}`, {
        headers: authHeaders
      })

      expect(readResponse.status).toBe(200)
      const fetchedTrip = await readResponse.json()
      expect(fetchedTrip.success).toBe(true)
      expect(fetchedTrip.data.id).toBe(createdTripId)
      expect(fetchedTrip.data.title).toBe(testTripData.title)

      // Check cache headers
      expect(readResponse.headers.get('X-Cache')).toBe('MISS') // First read

      // Step 3: Read Trip Again (should hit cache)
      const cachedReadResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}`, {
        headers: authHeaders
      })

      expect(cachedReadResponse.status).toBe(200)
      expect(cachedReadResponse.headers.get('X-Cache')).toBe('HIT') // Cached read

      // Step 4: Update Trip
      const updateData = {
        title: 'Updated Integration Test Trip',
        budget: 1500,
        status: 'CONFIRMED'
      }

      const updateResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify(updateData)
      })

      expect(updateResponse.status).toBe(200)
      const updatedTrip = await updateResponse.json()
      expect(updatedTrip.success).toBe(true)
      expect(updatedTrip.data.title).toBe(updateData.title)
      expect(updatedTrip.data.budget).toBe(updateData.budget)
      expect(updatedTrip.data.status).toBe(updateData.status)

      // Step 5: Verify Cache Invalidation After Update
      const reReadResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}`, {
        headers: authHeaders
      })

      expect(reReadResponse.status).toBe(200)
      const reReadTrip = await reReadResponse.json()
      expect(reReadTrip.data.title).toBe(updateData.title) // Should reflect updates
      expect(reReadResponse.headers.get('X-Cache')).toBe('MISS') // Cache was invalidated

      // Step 6: Delete Trip
      const deleteResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}`, {
        method: 'DELETE',
        headers: authHeaders
      })

      expect(deleteResponse.status).toBe(200)
      const deleteResult = await deleteResponse.json()
      expect(deleteResult.success).toBe(true)

      // Step 7: Verify Trip is Deleted
      const deletedReadResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}`, {
        headers: authHeaders
      })

      expect(deletedReadResponse.status).toBe(404)
      const notFoundResult = await deletedReadResponse.json()
      expect(notFoundResult.success).toBe(false)
      expect(notFoundResult.error.code).toBe('NOT_FOUND')
    })

    test('should handle trip list caching correctly during lifecycle', async () => {
      // Create multiple trips
      const trip1Response = await fetch(`${baseUrl}/api/v2/trips`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ ...testTripData, title: 'Integration Test Trip 1' })
      })
      const trip1 = await trip1Response.json()

      const trip2Response = await fetch(`${baseUrl}/api/v2/trips`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ ...testTripData, title: 'Integration Test Trip 2' })
      })
      const trip2 = await trip2Response.json()

      // Get trip list (should be cached)
      const listResponse1 = await fetch(`${baseUrl}/api/v2/trips`, {
        headers: authHeaders
      })

      expect(listResponse1.status).toBe(200)
      expect(listResponse1.headers.get('X-Cache')).toBe('MISS')
      const tripList1 = await listResponse1.json()
      expect(tripList1.data.length).toBeGreaterThanOrEqual(2)

      // Get trip list again (should hit cache)
      const listResponse2 = await fetch(`${baseUrl}/api/v2/trips`, {
        headers: authHeaders
      })

      expect(listResponse2.status).toBe(200)
      expect(listResponse2.headers.get('X-Cache')).toBe('HIT')

      // Update one trip (should invalidate list cache)
      await fetch(`${baseUrl}/api/v2/trips/${trip1.data.id}`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({ title: 'Updated Trip 1' })
      })

      // Get trip list again (should be cache miss due to invalidation)
      const listResponse3 = await fetch(`${baseUrl}/api/v2/trips`, {
        headers: authHeaders
      })

      expect(listResponse3.status).toBe(200)
      expect(listResponse3.headers.get('X-Cache')).toBe('MISS')

      // Cleanup
      await fetch(`${baseUrl}/api/v2/trips/${trip1.data.id}`, {
        method: 'DELETE',
        headers: authHeaders
      })
      await fetch(`${baseUrl}/api/v2/trips/${trip2.data.id}`, {
        method: 'DELETE',
        headers: authHeaders
      })
    })
  })

  describe('Error Handling in Lifecycle', () => {
    test('should handle database errors gracefully', async () => {
      const authHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUser.id
      }

      // Test with invalid data (missing required fields)
      const invalidCreateResponse = await fetch(`${baseUrl}/api/v2/trips`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          title: '', // Invalid empty title
          startDate: 'invalid-date' // Invalid date format
        })
      })

      expect(invalidCreateResponse.status).toBe(400)
      const errorResult = await invalidCreateResponse.json()
      expect(errorResult.success).toBe(false)
      expect(errorResult.error.code).toBe('VALIDATION_ERROR')
    })

    test('should handle unauthorized access attempts', async () => {
      // Test without authorization headers
      const unauthorizedResponse = await fetch(`${baseUrl}/api/v2/trips`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(testTripData)
      })

      expect(unauthorizedResponse.status).toBe(401)
      const errorResult = await unauthorizedResponse.json()
      expect(errorResult.success).toBe(false)
      expect(errorResult.error.code).toBe('UNAUTHORIZED')
    })

    test('should handle non-existent trip operations', async () => {
      const authHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUser.id
      }

      const nonExistentId = 'non-existent-trip-id'

      // Test GET non-existent trip
      const getResponse = await fetch(`${baseUrl}/api/v2/trips/${nonExistentId}`, {
        headers: authHeaders
      })

      expect(getResponse.status).toBe(404)

      // Test UPDATE non-existent trip
      const updateResponse = await fetch(`${baseUrl}/api/v2/trips/${nonExistentId}`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({ title: 'Updated Title' })
      })

      expect(updateResponse.status).toBe(404)

      // Test DELETE non-existent trip
      const deleteResponse = await fetch(`${baseUrl}/api/v2/trips/${nonExistentId}`, {
        method: 'DELETE',
        headers: authHeaders
      })

      expect(deleteResponse.status).toBe(404)
    })
  })

  describe('Performance Testing', () => {
    test('should handle concurrent trip operations', async () => {
      const authHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUser.id
      }

      // Create multiple trips concurrently
      const createPromises = Array.from({ length: 10 }, (_, i) =>
        fetch(`${baseUrl}/api/v2/trips`, {
          method: 'POST',
          headers: authHeaders,
          body: JSON.stringify({
            ...testTripData,
            title: `Concurrent Test Trip ${i + 1}`
          })
        })
      )

      const startTime = Date.now()
      const createResponses = await Promise.all(createPromises)
      const createTime = Date.now() - startTime

      // All requests should succeed
      expect(createResponses.every(r => r.status === 201)).toBe(true)
      console.log(`Created 10 trips concurrently in ${createTime}ms`)

      // Get created trip IDs
      const createdTrips = await Promise.all(
        createResponses.map(r => r.json())
      )
      const tripIds = createdTrips.map(t => t.data.id)

      // Read trips concurrently
      const readStartTime = Date.now()
      const readPromises = tripIds.map(id =>
        fetch(`${baseUrl}/api/v2/trips/${id}`, { headers: authHeaders })
      )
      const readResponses = await Promise.all(readPromises)
      const readTime = Date.now() - readStartTime

      expect(readResponses.every(r => r.status === 200)).toBe(true)
      console.log(`Read 10 trips concurrently in ${readTime}ms`)

      // Cleanup
      const deletePromises = tripIds.map(id =>
        fetch(`${baseUrl}/api/v2/trips/${id}`, {
          method: 'DELETE',
          headers: authHeaders
        })
      )
      await Promise.all(deletePromises)
    })
  })
})