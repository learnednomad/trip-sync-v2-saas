import { describe, test, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals'
import { prisma } from '@trip-sync/database'
import { cacheService } from '@/services/cache.service'
import { tripRealtimeManager } from '@/utils/realtime'
import { createServer } from 'http'
import type { AddressInfo } from 'net'
import app from '@/index'
import { Server as SocketIOServer } from 'socket.io'
import { io as SocketIOClient, Socket as ClientSocket } from 'socket.io-client'

// Test server setup
let testServer: any
let baseUrl: string
let wsUrl: string

// Test data
const testUsers = {
  creator: {
    id: 'creator-user-123',
    email: 'creator@example.com',
    name: 'Trip Creator'
  },
  participant1: {
    id: 'participant1-user-456',
    email: 'participant1@example.com',
    name: 'Participant 1'
  },
  participant2: {
    id: 'participant2-user-789',
    email: 'participant2@example.com',
    name: 'Participant 2'
  }
}

const testTripData = {
  title: 'Real-time Updates Test Trip',
  description: 'A test trip for real-time updates testing',
  destination: 'Test Destination',
  startDate: new Date('2024-12-01').toISOString(),
  endDate: new Date('2024-12-05').toISOString(),
  budget: 1000,
  currency: 'USD',
  status: 'PLANNING' as const
}

describe('Real-time Updates Integration Tests', () => {
  let createdTripId: string
  let creatorClient: ClientSocket
  let participant1Client: ClientSocket
  let participant2Client: ClientSocket

  beforeAll(async () => {
    // Start test server
    const server = createServer(app.fetch)
    testServer = server.listen(0)
    const address = testServer.address() as AddressInfo
    const port = address.port
    baseUrl = `http://localhost:${port}`
    wsUrl = `ws://localhost:${port}`

    // Setup test database
    await prisma.$executeRaw`DELETE FROM trip_participants WHERE trip_id IN (SELECT id FROM trips WHERE title LIKE 'Real-time Updates%')`
    await prisma.$executeRaw`DELETE FROM trips WHERE title LIKE 'Real-time Updates%'`
    
    // Clean up test users
    const userEmails = Object.values(testUsers).map(u => `'${u.email}'`).join(',')
    await prisma.$executeRaw`DELETE FROM users WHERE email IN (${userEmails})`
    
    // Create test users
    for (const user of Object.values(testUsers)) {
      await prisma.user.create({
        data: user
      })
    }

    console.log(`Test server started on ${baseUrl}`)
    console.log(`WebSocket server available at ${wsUrl}`)
  })

  afterAll(async () => {
    // Cleanup test data
    await prisma.$executeRaw`DELETE FROM trip_participants WHERE trip_id IN (SELECT id FROM trips WHERE title LIKE 'Real-time Updates%')`
    await prisma.$executeRaw`DELETE FROM trips WHERE title LIKE 'Real-time Updates%'`
    
    // Clean up test users
    const userEmails = Object.values(testUsers).map(u => `'${u.email}'`).join(',')
    await prisma.$executeRaw`DELETE FROM users WHERE email IN (${userEmails})`
    
    // Cleanup real-time connections
    await tripRealtimeManager.cleanup()
    
    // Stop test server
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

    // Add participants to the trip
    await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
      method: 'POST',
      headers: creatorHeaders,
      body: JSON.stringify({
        email: testUsers.participant1.email,
        role: 'PARTICIPANT'
      })
    })

    await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
      method: 'POST',
      headers: creatorHeaders,
      body: JSON.stringify({
        email: testUsers.participant2.email,
        role: 'ADMIN'
      })
    })

    // Reset cache metrics
    cacheService.resetMetrics()
  })

  afterEach(async () => {
    // Disconnect WebSocket clients
    if (creatorClient && creatorClient.connected) {
      creatorClient.disconnect()
    }
    if (participant1Client && participant1Client.connected) {
      participant1Client.disconnect()
    }
    if (participant2Client && participant2Client.connected) {
      participant2Client.disconnect()
    }

    // Cleanup trip and its participants
    if (createdTripId) {
      await prisma.tripParticipant.deleteMany({
        where: { tripId: createdTripId }
      })
      await prisma.trip.delete({
        where: { id: createdTripId }
      })
    }

    // Clear cache
    await cacheService.delPattern('trips:*')
  })

  describe('WebSocket Connection Management', () => {
    test('should establish WebSocket connections for trip participants', async () => {
      // Setup WebSocket clients
      creatorClient = SocketIOClient(wsUrl, {
        auth: {
          token: 'mock-jwt-token',
          userId: testUsers.creator.id
        },
        transports: ['websocket']
      })

      participant1Client = SocketIOClient(wsUrl, {
        auth: {
          token: 'mock-jwt-token',
          userId: testUsers.participant1.id
        },
        transports: ['websocket']
      })

      // Wait for connections
      await new Promise<void>((resolve) => {
        let connectedCount = 0
        const checkConnections = () => {
          connectedCount++
          if (connectedCount === 2) resolve()
        }

        creatorClient.on('connect', checkConnections)
        participant1Client.on('connect', checkConnections)
      })

      expect(creatorClient.connected).toBe(true)
      expect(participant1Client.connected).toBe(true)

      // Join trip rooms
      creatorClient.emit('join-trip', { tripId: createdTripId })
      participant1Client.emit('join-trip', { tripId: createdTripId })

      // Verify room joining
      await new Promise(resolve => setTimeout(resolve, 100)) // Allow time for room joining
    })

    test('should handle connection errors gracefully', async () => {
      // Attempt connection with invalid credentials
      const invalidClient = SocketIOClient(wsUrl, {
        auth: {
          token: 'invalid-token',
          userId: 'invalid-user'
        },
        transports: ['websocket']
      })

      let errorReceived = false
      invalidClient.on('connect_error', (error) => {
        errorReceived = true
        expect(error.message).toContain('authentication')
      })

      // Wait for error
      await new Promise(resolve => setTimeout(resolve, 1000))
      expect(errorReceived).toBe(true)

      invalidClient.disconnect()
    })
  })

  describe('Trip Update Real-time Broadcasting', () => {
    test('should broadcast trip updates to all connected participants', async () => {
      // Setup WebSocket clients
      creatorClient = SocketIOClient(wsUrl, {
        auth: {
          token: 'mock-jwt-token',
          userId: testUsers.creator.id
        }
      })

      participant1Client = SocketIOClient(wsUrl, {
        auth: {
          token: 'mock-jwt-token',
          userId: testUsers.participant1.id
        }
      })

      // Wait for connections
      await Promise.all([
        new Promise(resolve => creatorClient.on('connect', resolve)),
        new Promise(resolve => participant1Client.on('connect', resolve))
      ])

      // Join trip rooms
      creatorClient.emit('join-trip', { tripId: createdTripId })
      participant1Client.emit('join-trip', { tripId: createdTripId })

      // Setup event listeners
      const participant1Updates: any[] = []
      participant1Client.on('trip-updated', (data) => {
        participant1Updates.push(data)
      })

      // Creator updates trip
      const updateData = {
        title: 'Updated Trip Title',
        budget: 2000
      }

      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      const updateResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}`, {
        method: 'PUT',
        headers: creatorHeaders,
        body: JSON.stringify(updateData)
      })

      expect(updateResponse.status).toBe(200)

      // Wait for real-time update
      await new Promise(resolve => setTimeout(resolve, 500))

      // Verify participant received update
      expect(participant1Updates.length).toBe(1)
      expect(participant1Updates[0].tripId).toBe(createdTripId)
      expect(participant1Updates[0].changes.title).toBe(updateData.title)
      expect(participant1Updates[0].changes.budget).toBe(updateData.budget)
      expect(participant1Updates[0].updatedBy).toBe(testUsers.creator.id)
    })

    test('should broadcast participant changes to all connected users', async () => {
      // Setup WebSocket clients
      creatorClient = SocketIOClient(wsUrl, {
        auth: {
          token: 'mock-jwt-token',
          userId: testUsers.creator.id
        }
      })

      participant2Client = SocketIOClient(wsUrl, {
        auth: {
          token: 'mock-jwt-token',
          userId: testUsers.participant2.id
        }
      })

      // Wait for connections
      await Promise.all([
        new Promise(resolve => creatorClient.on('connect', resolve)),
        new Promise(resolve => participant2Client.on('connect', resolve))
      ])

      // Join trip rooms
      creatorClient.emit('join-trip', { tripId: createdTripId })
      participant2Client.emit('join-trip', { tripId: createdTripId })

      // Setup event listeners
      const participant2Updates: any[] = []
      participant2Client.on('participant-updated', (data) => {
        participant2Updates.push(data)
      })

      // Get participant1's ID
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      const participantsResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
        headers: creatorHeaders
      })
      const participants = await participantsResponse.json()
      const participant1Record = participants.data.find((p: any) => p.user.email === testUsers.participant1.email)

      // Accept participant1's invitation (simulating their response)
      const participant1Headers = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.participant1.id
      }

      const acceptResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants/${participant1Record.id}`, {
        method: 'PUT',
        headers: participant1Headers,
        body: JSON.stringify({
          status: 'ACCEPTED'
        })
      })

      expect(acceptResponse.status).toBe(200)

      // Wait for real-time update
      await new Promise(resolve => setTimeout(resolve, 500))

      // Verify participant2 received update about participant1
      expect(participant2Updates.length).toBe(1)
      expect(participant2Updates[0].tripId).toBe(createdTripId)
      expect(participant2Updates[0].participantId).toBe(participant1Record.id)
      expect(participant2Updates[0].changes.status).toBe('ACCEPTED')
    })
  })

  describe('Real-time Presence Tracking', () => {
    test('should track and broadcast user presence in trips', async () => {
      // Setup WebSocket clients
      creatorClient = SocketIOClient(wsUrl, {
        auth: {
          token: 'mock-jwt-token',
          userId: testUsers.creator.id
        }
      })

      participant1Client = SocketIOClient(wsUrl, {
        auth: {
          token: 'mock-jwt-token',
          userId: testUsers.participant1.id
        }
      })

      // Wait for connections
      await Promise.all([
        new Promise(resolve => creatorClient.on('connect', resolve)),
        new Promise(resolve => participant1Client.on('connect', resolve))
      ])

      // Setup presence event listeners
      const creatorPresenceUpdates: any[] = []
      creatorClient.on('user-presence-updated', (data) => {
        creatorPresenceUpdates.push(data)
      })

      // Creator joins trip
      creatorClient.emit('join-trip', { tripId: createdTripId })
      await new Promise(resolve => setTimeout(resolve, 100))

      // Participant1 joins trip (should trigger presence update)
      participant1Client.emit('join-trip', { tripId: createdTripId })
      await new Promise(resolve => setTimeout(resolve, 300))

      // Verify presence updates
      expect(creatorPresenceUpdates.length).toBeGreaterThan(0)
      const presenceUpdate = creatorPresenceUpdates.find(update => 
        update.userId === testUsers.participant1.id
      )
      expect(presenceUpdate).toBeDefined()
      expect(presenceUpdate.status).toBe('online')

      // Participant1 leaves trip
      participant1Client.emit('leave-trip', { tripId: createdTripId })
      await new Promise(resolve => setTimeout(resolve, 300))

      // Verify offline presence update
      const offlineUpdate = creatorPresenceUpdates.find(update => 
        update.userId === testUsers.participant1.id && update.status === 'offline'
      )
      expect(offlineUpdate).toBeDefined()
    })
  })

  describe('Real-time Cache Coordination', () => {
    test('should coordinate cache invalidation with real-time updates', async () => {
      // Setup WebSocket clients
      creatorClient = SocketIOClient(wsUrl, {
        auth: {
          token: 'mock-jwt-token',
          userId: testUsers.creator.id
        }
      })

      participant1Client = SocketIOClient(wsUrl, {
        auth: {
          token: 'mock-jwt-token',
          userId: testUsers.participant1.id
        }
      })

      // Wait for connections
      await Promise.all([
        new Promise(resolve => creatorClient.on('connect', resolve)),
        new Promise(resolve => participant1Client.on('connect', resolve))
      ])

      creatorClient.emit('join-trip', { tripId: createdTripId })
      participant1Client.emit('join-trip', { tripId: createdTripId })

      // First, cache trip details by fetching them
      const participant1Headers = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.participant1.id
      }

      const initialFetchResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}`, {
        headers: participant1Headers
      })
      expect(initialFetchResponse.headers.get('X-Cache')).toBe('MISS')

      // Second fetch should hit cache
      const cachedFetchResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}`, {
        headers: participant1Headers
      })
      expect(cachedFetchResponse.headers.get('X-Cache')).toBe('HIT')

      // Setup real-time update listener
      let realtimeUpdateReceived = false
      participant1Client.on('trip-updated', () => {
        realtimeUpdateReceived = true
      })

      // Creator updates trip (should invalidate cache and broadcast update)
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      const updateResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}`, {
        method: 'PUT',
        headers: creatorHeaders,
        body: JSON.stringify({
          title: 'Cache Invalidation Test'
        })
      })

      expect(updateResponse.status).toBe(200)

      // Wait for real-time update
      await new Promise(resolve => setTimeout(resolve, 500))
      expect(realtimeUpdateReceived).toBe(true)

      // Next fetch should be cache miss due to invalidation
      const postUpdateFetchResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}`, {
        headers: participant1Headers
      })
      expect(postUpdateFetchResponse.headers.get('X-Cache')).toBe('MISS')

      // Verify updated data
      const updatedTrip = await postUpdateFetchResponse.json()
      expect(updatedTrip.data.title).toBe('Cache Invalidation Test')
    })
  })

  describe('Connection Resilience', () => {
    test('should handle client reconnections gracefully', async () => {
      // Setup WebSocket client
      creatorClient = SocketIOClient(wsUrl, {
        auth: {
          token: 'mock-jwt-token',
          userId: testUsers.creator.id
        }
      })

      // Wait for initial connection
      await new Promise(resolve => creatorClient.on('connect', resolve))
      expect(creatorClient.connected).toBe(true)

      creatorClient.emit('join-trip', { tripId: createdTripId })

      // Simulate disconnection
      creatorClient.disconnect()
      expect(creatorClient.connected).toBe(false)

      // Reconnect
      creatorClient.connect()
      await new Promise(resolve => creatorClient.on('connect', resolve))
      expect(creatorClient.connected).toBe(true)

      // Should be able to rejoin trip
      let rejoinSuccessful = false
      creatorClient.on('trip-joined', () => {
        rejoinSuccessful = true
      })

      creatorClient.emit('join-trip', { tripId: createdTripId })
      await new Promise(resolve => setTimeout(resolve, 200))
      
      expect(rejoinSuccessful).toBe(true)
    })

    test('should handle server restart scenarios', async () => {
      // This test simulates server restart by testing reconnection behavior
      // In a real scenario, this would involve actually restarting the server

      creatorClient = SocketIOClient(wsUrl, {
        auth: {
          token: 'mock-jwt-token',
          userId: testUsers.creator.id
        },
        reconnection: true,
        reconnectionDelay: 100,
        reconnectionAttempts: 3
      })

      // Track reconnection attempts
      let reconnectAttempts = 0
      creatorClient.on('reconnect_attempt', () => {
        reconnectAttempts++
      })

      // Wait for initial connection
      await new Promise(resolve => creatorClient.on('connect', resolve))

      // Force disconnect to simulate server restart
      creatorClient.io.engine.close()

      // Wait for reconnection attempts
      await new Promise(resolve => setTimeout(resolve, 1000))

      expect(reconnectAttempts).toBeGreaterThan(0)
    })
  })

  describe('Performance Under Load', () => {
    test('should handle multiple concurrent real-time connections', async () => {
      const clientCount = 10
      const clients: ClientSocket[] = []
      const updateCounts: number[] = new Array(clientCount).fill(0)

      try {
        // Create multiple clients
        for (let i = 0; i < clientCount; i++) {
          const client = SocketIOClient(wsUrl, {
            auth: {
              token: 'mock-jwt-token',
              userId: `load-test-user-${i}`
            }
          })
          clients.push(client)

          // Setup update listeners
          client.on('trip-updated', () => {
            updateCounts[i]++
          })
        }

        // Wait for all connections
        await Promise.all(
          clients.map(client => new Promise(resolve => client.on('connect', resolve)))
        )

        // All clients join the same trip
        clients.forEach(client => {
          client.emit('join-trip', { tripId: createdTripId })
        })

        await new Promise(resolve => setTimeout(resolve, 300))

        // Trigger a trip update
        const creatorHeaders = {
          'Authorization': `Bearer mock-jwt-token`,
          'Content-Type': 'application/json',
          'X-User-ID': testUsers.creator.id
        }

        const startTime = Date.now()
        const updateResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}`, {
          method: 'PUT',
          headers: creatorHeaders,
          body: JSON.stringify({
            title: 'Load Test Update'
          })
        })

        expect(updateResponse.status).toBe(200)

        // Wait for all clients to receive updates
        await new Promise(resolve => setTimeout(resolve, 1000))
        const broadcastTime = Date.now() - startTime

        // Verify all clients received the update
        const successfulUpdates = updateCounts.filter(count => count > 0).length
        expect(successfulUpdates).toBeGreaterThanOrEqual(clientCount * 0.9) // Allow 10% failure rate

        console.log(`Broadcast to ${clientCount} clients completed in ${broadcastTime}ms`)
        console.log(`Successful updates: ${successfulUpdates}/${clientCount}`)

      } finally {
        // Cleanup all clients
        clients.forEach(client => {
          if (client.connected) {
            client.disconnect()
          }
        })
      }
    })
  })
})