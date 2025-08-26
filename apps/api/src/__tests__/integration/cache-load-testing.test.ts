import { describe, test, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals'
import { prisma } from '@trip-sync/database'
import { cacheService } from '@/services/cache.service'
import { createServer } from 'http'
import type { AddressInfo } from 'net'
import app from '@/index'

// Test server setup
let testServer: any
let baseUrl: string

// Test data
const testUsers = Array.from({ length: 50 }, (_, i) => ({
  id: `load-test-user-${i}`,
  email: `loadtest${i}@example.com`,
  name: `Load Test User ${i}`
}))

const testTripsData = Array.from({ length: 20 }, (_, i) => ({
  title: `Cache Load Test Trip ${i + 1}`,
  description: `A test trip for cache load testing - ${i + 1}`,
  destination: `Test Destination ${i + 1}`,
  startDate: new Date(Date.now() + i * 24 * 60 * 60 * 1000).toISOString(),
  endDate: new Date(Date.now() + (i + 5) * 24 * 60 * 60 * 1000).toISOString(),
  budget: 1000 + (i * 100),
  currency: 'USD',
  status: 'PLANNING' as const,
  creatorId: testUsers[i % testUsers.length].id
}))

describe('Cache Load Testing Integration', () => {
  let createdTripIds: string[] = []

  beforeAll(async () => {
    // Start test server
    const server = createServer(app.fetch)
    testServer = server.listen(0)
    const address = testServer.address() as AddressInfo
    baseUrl = `http://localhost:${address.port}`

    // Setup test database
    await prisma.$executeRaw`DELETE FROM trip_participants WHERE trip_id IN (SELECT id FROM trips WHERE title LIKE 'Cache Load Test%')`
    await prisma.$executeRaw`DELETE FROM trips WHERE title LIKE 'Cache Load Test%'`
    
    // Clean up test users
    const userEmails = testUsers.map(u => `'${u.email}'`).join(',')
    await prisma.$executeRaw`DELETE FROM users WHERE email IN (${userEmails})`
    
    // Create test users
    await prisma.user.createMany({
      data: testUsers
    })

    console.log(`Test server started on ${baseUrl}`)
    console.log(`Created ${testUsers.length} test users`)
  })

  afterAll(async () => {
    // Cleanup test data
    await prisma.$executeRaw`DELETE FROM trip_participants WHERE trip_id IN (SELECT id FROM trips WHERE title LIKE 'Cache Load Test%')`
    await prisma.$executeRaw`DELETE FROM trips WHERE title LIKE 'Cache Load Test%')`
    
    // Clean up test users
    const userEmails = testUsers.map(u => `'${u.email}'`).join(',')
    await prisma.$executeRaw`DELETE FROM users WHERE email IN (${userEmails})`
    
    // Stop test server
    if (testServer) {
      testServer.close()
    }
    
    await prisma.$disconnect()
    cacheService.destroy()
  })

  beforeEach(async () => {
    // Create test trips
    createdTripIds = []
    for (const tripData of testTripsData) {
      const headers = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': tripData.creatorId
      }

      const createResponse = await fetch(`${baseUrl}/api/v2/trips`, {
        method: 'POST',
        headers,
        body: JSON.stringify(tripData)
      })

      if (createResponse.ok) {
        const createdTrip = await createResponse.json()
        createdTripIds.push(createdTrip.data.id)
      }
    }

    // Reset cache metrics
    cacheService.resetMetrics()
    console.log(`Created ${createdTripIds.length} test trips`)
  })

  afterEach(async () => {
    // Cleanup trips and participants
    if (createdTripIds.length > 0) {
      await prisma.tripParticipant.deleteMany({
        where: { tripId: { in: createdTripIds } }
      })
      await prisma.trip.deleteMany({
        where: { id: { in: createdTripIds } }
      })
    }

    // Clear cache
    await cacheService.delPattern('trips:*')
    await cacheService.delPattern('users:*')
  })

  describe('High Volume Read Operations', () => {
    test('should handle concurrent trip list requests efficiently', async () => {
      const concurrentRequests = 50
      const userHeaders = testUsers.slice(0, 10).map(user => ({
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': user.id
      }))

      // First round - cache misses
      console.log('Starting first round (cache misses)...')
      const startTime1 = Date.now()
      const firstRoundPromises = Array.from({ length: concurrentRequests }, (_, i) => {
        const headers = userHeaders[i % userHeaders.length]
        return fetch(`${baseUrl}/api/v2/trips?page=1&limit=10`, { headers })
      })

      const firstRoundResponses = await Promise.all(firstRoundPromises)
      const firstRoundTime = Date.now() - startTime1

      // Verify all requests succeeded
      expect(firstRoundResponses.every(r => r.status === 200)).toBe(true)
      console.log(`First round: ${concurrentRequests} requests in ${firstRoundTime}ms (avg: ${firstRoundTime/concurrentRequests}ms per request)`)

      // Check cache metrics after first round
      const metricsAfterFirst = cacheService.getMetrics()
      console.log(`Cache metrics after first round:`, metricsAfterFirst)

      // Second round - should benefit from caching
      console.log('Starting second round (cache hits expected)...')
      const startTime2 = Date.now()
      const secondRoundPromises = Array.from({ length: concurrentRequests }, (_, i) => {
        const headers = userHeaders[i % userHeaders.length]
        return fetch(`${baseUrl}/api/v2/trips?page=1&limit=10`, { headers })
      })

      const secondRoundResponses = await Promise.all(secondRoundPromises)
      const secondRoundTime = Date.now() - startTime2

      // Verify all requests succeeded
      expect(secondRoundResponses.every(r => r.status === 200)).toBe(true)
      console.log(`Second round: ${concurrentRequests} requests in ${secondRoundTime}ms (avg: ${secondRoundTime/concurrentRequests}ms per request)`)

      // Cache should provide significant performance improvement
      expect(secondRoundTime).toBeLessThan(firstRoundTime * 0.8) // At least 20% improvement

      // Check final cache metrics
      const finalMetrics = cacheService.getMetrics()
      console.log(`Final cache metrics:`, finalMetrics)
      
      expect(finalMetrics.hits).toBeGreaterThan(0)
      expect(parseFloat(finalMetrics.hitRate)).toBeGreaterThan(20) // At least 20% hit rate
    })

    test('should handle concurrent trip details requests', async () => {
      const concurrentRequests = 30
      const selectedTripIds = createdTripIds.slice(0, 10) // Use first 10 trips
      const userHeaders = testUsers.slice(0, 5).map(user => ({
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': user.id
      }))

      // Create concurrent requests for trip details
      const startTime = Date.now()
      const detailsPromises = Array.from({ length: concurrentRequests }, (_, i) => {
        const tripId = selectedTripIds[i % selectedTripIds.length]
        const headers = userHeaders[i % userHeaders.length]
        return fetch(`${baseUrl}/api/v2/trips/${tripId}`, { headers })
      })

      const detailsResponses = await Promise.all(detailsPromises)
      const totalTime = Date.now() - startTime

      // Verify all requests succeeded
      expect(detailsResponses.every(r => r.status === 200)).toBe(true)
      console.log(`Trip details: ${concurrentRequests} requests in ${totalTime}ms`)

      // Check cache effectiveness
      const cacheHeaders = detailsResponses.map(r => r.headers.get('X-Cache'))
      const hitCount = cacheHeaders.filter(h => h === 'HIT').length
      const missCount = cacheHeaders.filter(h => h === 'MISS').length

      console.log(`Cache performance - Hits: ${hitCount}, Misses: ${missCount}`)
      expect(hitCount).toBeGreaterThan(0) // Should have some cache hits due to repeated requests
    })
  })

  describe('Cache Invalidation Under Load', () => {
    test('should handle rapid update and invalidation cycles', async () => {
      const tripId = createdTripIds[0]
      const updaterUserId = testUsers[0].id
      const readerUserIds = testUsers.slice(1, 11).map(u => u.id) // 10 readers
      
      const updaterHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': updaterUserId
      }

      // Start background readers
      let readOperations = 0
      let cacheHits = 0
      const readerPromises = readerUserIds.map((userId, index) => {
        return new Promise<void>((resolve) => {
          const readerHeaders = {
            'Authorization': `Bearer mock-jwt-token`,
            'Content-Type': 'application/json',
            'X-User-ID': userId
          }

          const readInterval = setInterval(async () => {
            try {
              const response = await fetch(`${baseUrl}/api/v2/trips/${tripId}`, {
                headers: readerHeaders
              })
              if (response.ok) {
                readOperations++
                if (response.headers.get('X-Cache') === 'HIT') {
                  cacheHits++
                }
              }
            } catch (error) {
              console.error(`Reader ${index} error:`, error)
            }
          }, 100) // Read every 100ms

          // Stop reading after 3 seconds
          setTimeout(() => {
            clearInterval(readInterval)
            resolve()
          }, 3000)
        })
      })

      // Perform rapid updates while readers are active
      const updatePromises = Array.from({ length: 10 }, async (_, i) => {
        await new Promise(resolve => setTimeout(resolve, i * 300)) // Stagger updates
        
        return fetch(`${baseUrl}/api/v2/trips/${tripId}`, {
          method: 'PUT',
          headers: updaterHeaders,
          body: JSON.stringify({
            title: `Rapid Update ${i + 1}`,
            budget: 1000 + i * 100
          })
        })
      })

      // Wait for both readers and updaters to complete
      const startTime = Date.now()
      const [updateResponses] = await Promise.all([
        Promise.all(updatePromises),
        Promise.all(readerPromises)
      ])
      const totalTime = Date.now() - startTime

      // Verify all updates succeeded
      expect(updateResponses.every(r => r.status === 200)).toBe(true)

      console.log(`Completed in ${totalTime}ms`)
      console.log(`Read operations: ${readOperations}`)
      console.log(`Cache hits: ${cacheHits}`)
      console.log(`Cache hit rate: ${((cacheHits / readOperations) * 100).toFixed(2)}%`)

      // Verify cache invalidation worked (some reads should have been cache misses after updates)
      expect(readOperations).toBeGreaterThan(50) // Should have had many read operations
      expect(cacheHits).toBeGreaterThan(0) // Should have some cache hits
      expect(cacheHits / readOperations).toBeLessThan(0.8) // Not all reads should be cache hits due to invalidations
    })

    test('should handle bulk participant operations with cache invalidation', async () => {
      const tripId = createdTripIds[0]
      const creatorUserId = testUsers[0].id
      const participantUsers = testUsers.slice(1, 21) // 20 participants

      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': creatorUserId
      }

      // Add participants concurrently (should trigger cache invalidations)
      console.log('Adding participants concurrently...')
      const startTime = Date.now()
      
      const addParticipantPromises = participantUsers.map(user => 
        fetch(`${baseUrl}/api/v2/trips/${tripId}/participants`, {
          method: 'POST',
          headers: creatorHeaders,
          body: JSON.stringify({
            email: user.email,
            role: 'PARTICIPANT'
          })
        })
      )

      const addResponses = await Promise.all(addParticipantPromises)
      const addTime = Date.now() - startTime

      // Verify all additions succeeded
      const successfulAdds = addResponses.filter(r => r.status === 201).length
      expect(successfulAdds).toBe(participantUsers.length)
      console.log(`Added ${successfulAdds} participants in ${addTime}ms`)

      // Get participants list (should be fresh due to cache invalidation)
      const participantsResponse = await fetch(`${baseUrl}/api/v2/trips/${tripId}/participants`, {
        headers: creatorHeaders
      })

      expect(participantsResponse.status).toBe(200)
      expect(participantsResponse.headers.get('X-Cache')).toBe('MISS') // Should be cache miss due to invalidation

      const participants = await participantsResponse.json()
      expect(participants.data.length).toBe(participantUsers.length + 1) // +1 for creator

      // Test concurrent participant status updates
      console.log('Updating participant statuses concurrently...')
      const participantRecords = participants.data.filter((p: any) => p.user.id !== creatorUserId)
      
      const statusUpdatePromises = participantRecords.map((participant: any, index: number) => {
        const participantHeaders = {
          'Authorization': `Bearer mock-jwt-token`,
          'Content-Type': 'application/json',
          'X-User-ID': participant.user.id
        }

        const status = index % 2 === 0 ? 'ACCEPTED' : 'DECLINED'
        return fetch(`${baseUrl}/api/v2/trips/${tripId}/participants/${participant.id}`, {
          method: 'PUT',
          headers: participantHeaders,
          body: JSON.stringify({ status })
        })
      })

      const updateStartTime = Date.now()
      const statusUpdateResponses = await Promise.all(statusUpdatePromises)
      const updateTime = Date.now() - updateStartTime

      // Verify status updates
      const successfulUpdates = statusUpdateResponses.filter(r => r.status === 200).length
      expect(successfulUpdates).toBe(participantRecords.length)
      console.log(`Updated ${successfulUpdates} participant statuses in ${updateTime}ms`)

      // Cache metrics should show significant invalidation activity
      const finalMetrics = cacheService.getMetrics()
      console.log('Final cache metrics:', finalMetrics)
      expect(finalMetrics.deletes).toBeGreaterThan(20) // Should have many cache deletions
    })
  })

  describe('Memory Pressure Testing', () => {
    test('should handle cache memory pressure gracefully', async () => {
      // Create many cache entries to test memory pressure
      const cacheEntries = 1000
      const userHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers[0].id
      }

      console.log(`Creating ${cacheEntries} cache entries...`)
      
      // Generate unique cache keys by using different query parameters
      const cacheKeyPromises = Array.from({ length: cacheEntries }, (_, i) => {
        const params = new URLSearchParams({
          page: String(Math.floor(i / 20) + 1),
          limit: String(10 + (i % 5)),
          status: i % 3 === 0 ? 'PLANNING' : i % 3 === 1 ? 'CONFIRMED' : 'COMPLETED',
          search: i % 7 === 0 ? `search${i}` : ''
        }).toString()

        return fetch(`${baseUrl}/api/v2/trips?${params}`, {
          headers: userHeaders
        })
      })

      const startTime = Date.now()
      const responses = await Promise.all(cacheKeyPromises)
      const totalTime = Date.now() - startTime

      const successfulRequests = responses.filter(r => r.status === 200).length
      expect(successfulRequests).toBe(cacheEntries)
      console.log(`Created ${cacheEntries} cache entries in ${totalTime}ms`)

      // Test cache performance under memory pressure
      const testReadPromises = Array.from({ length: 100 }, (_, i) => {
        const params = new URLSearchParams({
          page: String(Math.floor(i / 20) + 1),
          limit: String(10 + (i % 5)),
          status: i % 3 === 0 ? 'PLANNING' : 'CONFIRMED'
        }).toString()

        return fetch(`${baseUrl}/api/v2/trips?${params}`, {
          headers: userHeaders
        })
      })

      const readStartTime = Date.now()
      const readResponses = await Promise.all(testReadPromises)
      const readTime = Date.now() - readStartTime

      const successfulReads = readResponses.filter(r => r.status === 200).length
      expect(successfulReads).toBe(100)

      // Check cache hit rate under memory pressure
      const cacheHits = readResponses.filter(r => r.headers.get('X-Cache') === 'HIT').length
      const hitRate = (cacheHits / readResponses.length) * 100

      console.log(`Read performance under memory pressure: ${readTime}ms for 100 requests`)
      console.log(`Cache hit rate under memory pressure: ${hitRate.toFixed(2)}%`)

      // System should still function efficiently
      expect(readTime).toBeLessThan(5000) // Should complete within 5 seconds
      expect(hitRate).toBeGreaterThan(30) // Should maintain reasonable hit rate
    })
  })

  describe('Cache Performance Metrics', () => {
    test('should provide accurate performance metrics under load', async () => {
      const testDuration = 5000 // 5 seconds
      const requestInterval = 50 // Request every 50ms
      let requestCount = 0
      let successCount = 0

      const userHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers[0].id
      }

      // Reset metrics
      cacheService.resetMetrics()

      console.log('Starting sustained load test...')
      const startTime = Date.now()

      // Create sustained load
      const loadTest = new Promise<void>((resolve) => {
        const interval = setInterval(async () => {
          if (Date.now() - startTime >= testDuration) {
            clearInterval(interval)
            resolve()
            return
          }

          try {
            requestCount++
            const tripId = createdTripIds[requestCount % createdTripIds.length]
            const response = await fetch(`${baseUrl}/api/v2/trips/${tripId}`, {
              headers: userHeaders
            })

            if (response.ok) {
              successCount++
            }
          } catch (error) {
            console.error('Load test request failed:', error)
          }
        }, requestInterval)
      })

      await loadTest
      const actualDuration = Date.now() - startTime

      console.log(`Load test completed: ${requestCount} requests in ${actualDuration}ms`)
      console.log(`Success rate: ${((successCount / requestCount) * 100).toFixed(2)}%`)
      console.log(`Requests per second: ${(requestCount / (actualDuration / 1000)).toFixed(2)}`)

      // Get final metrics
      const metrics = cacheService.getMetrics()
      console.log('Final performance metrics:', metrics)

      // Verify metrics accuracy
      expect(metrics.hits + metrics.misses).toBe(successCount)
      expect(parseFloat(metrics.hitRate)).toBeGreaterThanOrEqual(0)
      expect(parseFloat(metrics.hitRate)).toBeLessThanOrEqual(100)

      // Performance expectations
      expect(successCount / requestCount).toBeGreaterThan(0.95) // 95% success rate
      expect(requestCount / (actualDuration / 1000)).toBeGreaterThan(10) // At least 10 RPS
    })
  })
})