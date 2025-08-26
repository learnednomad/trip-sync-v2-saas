import { describe, test, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals'
import { prisma } from '@trip-sync/database'
import { cacheService } from '@/services/cache.service'
import { createServer } from 'http'
import type { AddressInfo } from 'net'
import app from '@/index'

// Test server setup
let testServer: any
let baseUrl: string

// Performance thresholds
const PERFORMANCE_THRESHOLDS = {
  TRIP_CREATION_MS: 2000, // 2 seconds max for trip creation
  BULK_PARTICIPANT_ADD_MS: 10000, // 10 seconds max for 1000 participants
  LARGE_TRIP_LIST_MS: 3000, // 3 seconds max for trip list with 1000+ participants
  TRIP_DETAILS_WITH_PARTICIPANTS_MS: 1500, // 1.5 seconds max for details with all participants
  PARTICIPANT_UPDATE_MS: 500, // 500ms max for single participant update
  CACHE_HIT_IMPROVEMENT: 0.5 // Cache should provide 50%+ improvement
}

// Test data generators
function generateUsers(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: `perf-user-${String(i).padStart(5, '0')}`,
    email: `perfuser${String(i).padStart(5, '0')}@example.com`,
    name: `Performance User ${i + 1}`,
    avatar: `https://example.com/avatars/user${i + 1}.jpg`
  }))
}

function generateTripsData(count: number, creatorIds: string[]) {
  return Array.from({ length: count }, (_, i) => ({
    title: `Performance Test Trip ${i + 1}`,
    description: `Large-scale performance testing trip - ${i + 1}`,
    destination: `Destination ${i + 1}`,
    startDate: new Date(Date.now() + (i + 30) * 24 * 60 * 60 * 1000).toISOString(),
    endDate: new Date(Date.now() + (i + 35) * 24 * 60 * 60 * 1000).toISOString(),
    budget: 1000 + (i * 100),
    currency: 'USD',
    status: ['PLANNING', 'CONFIRMED', 'IN_PROGRESS'][i % 3] as 'PLANNING' | 'CONFIRMED' | 'IN_PROGRESS',
    creatorId: creatorIds[i % creatorIds.length]
  }))
}

describe('Large Dataset Performance Integration Tests', () => {
  const USERS_COUNT = 1000
  const TRIPS_COUNT = 50
  const PARTICIPANTS_PER_TRIP = 20 // Will create one trip with 1000+ participants for stress testing

  let testUsers: any[] = []
  let testTrips: any[] = []
  let createdTripIds: string[] = []
  let largeTestTripId: string = ''

  beforeAll(async () => {
    console.log('🚀 Starting large dataset performance tests setup...')
    
    // Start test server
    const server = createServer(app.fetch)
    testServer = server.listen(0)
    const address = testServer.address() as AddressInfo
    baseUrl = `http://localhost:${address.port}`

    // Setup test database - cleanup first
    console.log('🧹 Cleaning up existing test data...')
    await prisma.$executeRaw`DELETE FROM trip_participants WHERE trip_id IN (SELECT id FROM trips WHERE title LIKE 'Performance Test%')`
    await prisma.$executeRaw`DELETE FROM trips WHERE title LIKE 'Performance Test%'`
    await prisma.$executeRaw`DELETE FROM users WHERE email LIKE 'perfuser%@example.com'`

    // Generate and create test users
    console.log(`👥 Creating ${USERS_COUNT} test users...`)
    testUsers = generateUsers(USERS_COUNT)
    
    const batchSize = 100
    for (let i = 0; i < testUsers.length; i += batchSize) {
      const batch = testUsers.slice(i, i + batchSize)
      await prisma.user.createMany({
        data: batch,
        skipDuplicates: true
      })
      console.log(`   Created users batch ${Math.floor(i/batchSize) + 1}/${Math.ceil(testUsers.length/batchSize)}`)
    }

    console.log(`Test server started on ${baseUrl}`)
    console.log(`✅ Setup complete with ${USERS_COUNT} users ready for testing`)
  }, 60000) // Increase timeout for setup

  afterAll(async () => {
    console.log('🧹 Cleaning up large dataset performance tests...')
    
    // Cleanup test data
    await prisma.$executeRaw`DELETE FROM trip_participants WHERE trip_id IN (SELECT id FROM trips WHERE title LIKE 'Performance Test%')`
    await prisma.$executeRaw`DELETE FROM trips WHERE title LIKE 'Performance Test%'`
    await prisma.$executeRaw`DELETE FROM users WHERE email LIKE 'perfuser%@example.com'`
    
    // Stop test server
    if (testServer) {
      testServer.close()
    }
    
    await prisma.$disconnect()
    cacheService.destroy()
    console.log('✅ Cleanup complete')
  }, 30000)

  beforeEach(() => {
    // Reset cache metrics before each test
    cacheService.resetMetrics()
  })

  afterEach(async () => {
    // Clear cache after each test
    await cacheService.delPattern('trips:*')
    await cacheService.delPattern('users:*')
  })

  describe('Trip Creation Performance with Large User Base', () => {
    test('should create trips efficiently with large user pool', async () => {
      console.log(`📝 Creating ${TRIPS_COUNT} trips...`)
      
      const creatorIds = testUsers.slice(0, 10).map(u => u.id) // Use first 10 users as creators
      const tripsToCreate = generateTripsData(TRIPS_COUNT, creatorIds)
      
      const startTime = Date.now()
      createdTripIds = []

      // Create trips with performance tracking
      for (const [index, tripData] of tripsToCreate.entries()) {
        const headers = {
          'Authorization': `Bearer mock-jwt-token`,
          'Content-Type': 'application/json',
          'X-User-ID': tripData.creatorId
        }

        const tripStartTime = Date.now()
        const response = await fetch(`${baseUrl}/api/v2/trips`, {
          method: 'POST',
          headers,
          body: JSON.stringify(tripData)
        })

        const tripCreationTime = Date.now() - tripStartTime
        
        expect(response.status).toBe(201)
        expect(tripCreationTime).toBeLessThan(PERFORMANCE_THRESHOLDS.TRIP_CREATION_MS)

        if (response.ok) {
          const createdTrip = await response.json()
          createdTripIds.push(createdTrip.data.id)
        }

        if ((index + 1) % 10 === 0) {
          console.log(`   Created ${index + 1}/${TRIPS_COUNT} trips`)
        }
      }

      const totalTime = Date.now() - startTime
      const avgTimePerTrip = totalTime / TRIPS_COUNT

      console.log(`✅ Created ${TRIPS_COUNT} trips in ${totalTime}ms (avg: ${avgTimePerTrip.toFixed(2)}ms per trip)`)
      
      expect(createdTripIds.length).toBe(TRIPS_COUNT)
      expect(avgTimePerTrip).toBeLessThan(PERFORMANCE_THRESHOLDS.TRIP_CREATION_MS)
    })
  })

  describe('Bulk Participant Management Performance', () => {
    test('should handle adding 1000+ participants to a single trip', async () => {
      // Create a test trip first
      const creatorId = testUsers[0].id
      const headers = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': creatorId
      }

      const createResponse = await fetch(`${baseUrl}/api/v2/trips`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          title: 'Performance Test Large Trip',
          description: 'Trip for testing 1000+ participants',
          destination: 'Large Event Destination',
          startDate: new Date('2024-12-01').toISOString(),
          endDate: new Date('2024-12-05').toISOString(),
          budget: 50000,
          currency: 'USD',
          status: 'PLANNING'
        })
      })

      expect(createResponse.status).toBe(201)
      const createdTrip = await createResponse.json()
      largeTestTripId = createdTrip.data.id

      console.log(`👥 Adding 1000 participants to trip ${largeTestTripId}...`)
      
      // Add participants in batches for performance
      const participantsToAdd = testUsers.slice(1, 1001) // Skip creator, use next 1000 users
      const batchSize = 50
      let totalAddTime = 0
      let successfulAdds = 0

      for (let i = 0; i < participantsToAdd.length; i += batchSize) {
        const batch = participantsToAdd.slice(i, i + batchSize)
        
        const batchStartTime = Date.now()
        const batchPromises = batch.map(user => 
          fetch(`${baseUrl}/api/v2/trips/${largeTestTripId}/participants`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              email: user.email,
              role: 'PARTICIPANT'
            })
          })
        )

        const batchResponses = await Promise.all(batchPromises)
        const batchTime = Date.now() - batchStartTime
        totalAddTime += batchTime

        const batchSuccesses = batchResponses.filter(r => r.status === 201).length
        successfulAdds += batchSuccesses

        console.log(`   Batch ${Math.floor(i/batchSize) + 1}/${Math.ceil(participantsToAdd.length/batchSize)}: ${batchSuccesses}/${batch.length} added in ${batchTime}ms`)
        
        // Allow some time between batches to prevent overwhelming the system
        if (i + batchSize < participantsToAdd.length) {
          await new Promise(resolve => setTimeout(resolve, 100))
        }
      }

      console.log(`✅ Added ${successfulAdds}/1000 participants in ${totalAddTime}ms`)
      
      expect(successfulAdds).toBeGreaterThan(950) // Allow for some failures
      expect(totalAddTime).toBeLessThan(PERFORMANCE_THRESHOLDS.BULK_PARTICIPANT_ADD_MS)

      // Verify participants were added
      const participantsResponse = await fetch(`${baseUrl}/api/v2/trips/${largeTestTripId}/participants`, {
        headers
      })

      expect(participantsResponse.status).toBe(200)
      const participants = await participantsResponse.json()
      expect(participants.data.length).toBeGreaterThan(950)

      console.log(`📊 Final participant count: ${participants.data.length}`)
    }, 120000) // 2 minute timeout for this intensive test

    test('should efficiently retrieve participant lists from large trips', async () => {
      if (!largeTestTripId) {
        console.log('⏭️  Skipping participant retrieval test - no large trip created')
        return
      }

      const headers = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers[0].id
      }

      console.log(`📋 Retrieving participants from large trip...`)

      // First request (cache miss)
      const startTime1 = Date.now()
      const response1 = await fetch(`${baseUrl}/api/v2/trips/${largeTestTripId}/participants`, {
        headers
      })
      const time1 = Date.now() - startTime1

      expect(response1.status).toBe(200)
      expect(response1.headers.get('X-Cache')).toBe('MISS')
      
      const participants1 = await response1.json()
      console.log(`   First request: ${participants1.data.length} participants in ${time1}ms (cache miss)`)

      // Second request (cache hit)
      const startTime2 = Date.now()
      const response2 = await fetch(`${baseUrl}/api/v2/trips/${largeTestTripId}/participants`, {
        headers
      })
      const time2 = Date.now() - startTime2

      expect(response2.status).toBe(200)
      expect(response2.headers.get('X-Cache')).toBe('HIT')

      const participants2 = await response2.json()
      console.log(`   Second request: ${participants2.data.length} participants in ${time2}ms (cache hit)`)

      // Performance assertions
      expect(time1).toBeLessThan(PERFORMANCE_THRESHOLDS.TRIP_DETAILS_WITH_PARTICIPANTS_MS)
      expect(time2).toBeLessThan(time1 * PERFORMANCE_THRESHOLDS.CACHE_HIT_IMPROVEMENT)
      expect(participants1.data.length).toBe(participants2.data.length)

      console.log(`✅ Cache performance improvement: ${((1 - time2/time1) * 100).toFixed(1)}%`)
    })
  })

  describe('Trip List Performance with Large Datasets', () => {
    test('should handle trip list requests efficiently with large user base', async () => {
      // Create some trips first if none exist
      if (createdTripIds.length === 0) {
        console.log('📝 Creating trips for list performance test...')
        const creatorIds = testUsers.slice(0, 5).map(u => u.id)
        const tripsToCreate = generateTripsData(20, creatorIds)
        
        for (const tripData of tripsToCreate) {
          const headers = {
            'Authorization': `Bearer mock-jwt-token`,
            'Content-Type': 'application/json',
            'X-User-ID': tripData.creatorId
          }

          const response = await fetch(`${baseUrl}/api/v2/trips`, {
            method: 'POST',
            headers,
            body: JSON.stringify(tripData)
          })

          if (response.ok) {
            const createdTrip = await response.json()
            createdTripIds.push(createdTrip.data.id)
          }
        }
      }

      // Test trip list performance for multiple users
      const testUserIds = testUsers.slice(0, 10).map(u => u.id)
      console.log(`📋 Testing trip list performance for ${testUserIds.length} users...`)

      const allRequestTimes: number[] = []
      
      for (const userId of testUserIds) {
        const headers = {
          'Authorization': `Bearer mock-jwt-token`,
          'Content-Type': 'application/json',
          'X-User-ID': userId
        }

        // First request (cache miss)
        const startTime1 = Date.now()
        const response1 = await fetch(`${baseUrl}/api/v2/trips?page=1&limit=20`, {
          headers
        })
        const time1 = Date.now() - startTime1

        expect(response1.status).toBe(200)
        allRequestTimes.push(time1)

        // Second request (cache hit)
        const startTime2 = Date.now()
        const response2 = await fetch(`${baseUrl}/api/v2/trips?page=1&limit=20`, {
          headers
        })
        const time2 = Date.now() - startTime2

        expect(response2.status).toBe(200)
        allRequestTimes.push(time2)

        if (response1.headers.get('X-Cache') === 'MISS' && response2.headers.get('X-Cache') === 'HIT') {
          console.log(`   User ${userId}: ${time1}ms (miss) → ${time2}ms (hit) - ${((1 - time2/time1) * 100).toFixed(1)}% improvement`)
        }
      }

      const avgTime = allRequestTimes.reduce((a, b) => a + b, 0) / allRequestTimes.length
      const maxTime = Math.max(...allRequestTimes)

      console.log(`✅ Trip list performance - Avg: ${avgTime.toFixed(2)}ms, Max: ${maxTime}ms`)
      
      expect(maxTime).toBeLessThan(PERFORMANCE_THRESHOLDS.LARGE_TRIP_LIST_MS)
      expect(avgTime).toBeLessThan(PERFORMANCE_THRESHOLDS.LARGE_TRIP_LIST_MS / 2)
    })

    test('should handle concurrent trip list requests efficiently', async () => {
      const concurrentUsers = 20
      const userHeaders = testUsers.slice(0, concurrentUsers).map(user => ({
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': user.id
      }))

      console.log(`🔄 Testing ${concurrentUsers} concurrent trip list requests...`)

      const startTime = Date.now()
      const concurrentPromises = userHeaders.map(headers => 
        fetch(`${baseUrl}/api/v2/trips?page=1&limit=10`, { headers })
      )

      const responses = await Promise.all(concurrentPromises)
      const totalTime = Date.now() - startTime

      // Verify all requests succeeded
      const successfulResponses = responses.filter(r => r.status === 200)
      expect(successfulResponses.length).toBe(concurrentUsers)

      console.log(`✅ ${concurrentUsers} concurrent requests completed in ${totalTime}ms (avg: ${(totalTime/concurrentUsers).toFixed(2)}ms per request)`)
      
      expect(totalTime).toBeLessThan(PERFORMANCE_THRESHOLDS.LARGE_TRIP_LIST_MS * 2) // Allow 2x time for concurrent requests
    })
  })

  describe('Database Performance Under Load', () => {
    test('should maintain consistent database performance', async () => {
      const headers = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers[0].id
      }

      console.log('💾 Testing database performance consistency...')

      // Perform 50 database-intensive operations
      const operationTimes: number[] = []
      
      for (let i = 0; i < 50; i++) {
        const startTime = Date.now()
        
        // Create a trip (write operation)
        const createResponse = await fetch(`${baseUrl}/api/v2/trips`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            title: `DB Perf Test Trip ${i + 1}`,
            description: 'Database performance testing',
            destination: `Perf Destination ${i + 1}`,
            startDate: new Date(Date.now() + (i + 60) * 24 * 60 * 60 * 1000).toISOString(),
            endDate: new Date(Date.now() + (i + 65) * 24 * 60 * 60 * 1000).toISOString(),
            budget: 1000,
            currency: 'USD',
            status: 'PLANNING'
          })
        })

        expect(createResponse.status).toBe(201)
        const createdTrip = await createResponse.json()
        const tripId = createdTrip.data.id

        // Read the trip back (read operation)
        const readResponse = await fetch(`${baseUrl}/api/v2/trips/${tripId}`, {
          headers
        })

        expect(readResponse.status).toBe(200)

        const operationTime = Date.now() - startTime
        operationTimes.push(operationTime)

        if ((i + 1) % 10 === 0) {
          console.log(`   Completed ${i + 1}/50 database operations`)
        }
      }

      const avgTime = operationTimes.reduce((a, b) => a + b, 0) / operationTimes.length
      const maxTime = Math.max(...operationTimes)
      const minTime = Math.min(...operationTimes)

      console.log(`✅ Database performance - Avg: ${avgTime.toFixed(2)}ms, Min: ${minTime}ms, Max: ${maxTime}ms`)
      
      // Performance should be consistent (max time shouldn't be more than 3x avg)
      expect(maxTime).toBeLessThan(avgTime * 3)
      expect(avgTime).toBeLessThan(PERFORMANCE_THRESHOLDS.TRIP_CREATION_MS / 2)
    })
  })

  describe('Memory and Resource Management', () => {
    test('should handle memory efficiently with large datasets', async () => {
      console.log('🧠 Testing memory efficiency...')

      const headers = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers[0].id
      }

      // Force cache to store many entries
      const cacheTestPromises = testUsers.slice(0, 100).map((user, index) => 
        fetch(`${baseUrl}/api/v2/trips?page=${index % 5 + 1}&limit=10&search=test${index}`, {
          headers: {
            ...headers,
            'X-User-ID': user.id
          }
        })
      )

      const startTime = Date.now()
      const responses = await Promise.all(cacheTestPromises)
      const totalTime = Date.now() - startTime

      const successCount = responses.filter(r => r.status === 200).length
      expect(successCount).toBe(100)

      console.log(`✅ Memory test: ${successCount} cache entries created in ${totalTime}ms`)

      // Verify system is still responsive after memory pressure
      const healthResponse = await fetch(`${baseUrl}/health`)
      expect(healthResponse.status).toBe(200)

      const healthData = await healthResponse.json()
      expect(healthData.status).toMatch(/healthy|degraded/) // Should still be operational
      
      console.log(`📊 System health after memory test: ${healthData.status}`)
    })
  })
})