import { describe, test, expect, beforeAll, afterAll, beforeEach, afterEach } from '@jest/globals'
import { prisma } from '@trip-sync/database'
import { cacheService } from '@/services/cache.service'
import { createServer } from 'http'
import type { AddressInfo } from 'net'
import app from '@/index'

// Test server setup
let testServer: any
let baseUrl: string

// Test users with different roles
const testUsers = {
  creator: {
    id: 'creator-user-123',
    email: 'creator@example.com',
    name: 'Trip Creator'
  },
  admin: {
    id: 'admin-user-456',
    email: 'admin@example.com',
    name: 'Trip Admin'
  },
  participant: {
    id: 'participant-user-789',
    email: 'participant@example.com',
    name: 'Trip Participant'
  },
  viewer: {
    id: 'viewer-user-012',
    email: 'viewer@example.com',
    name: 'Trip Viewer'
  }
}

const testTripData = {
  title: 'Participant Management Test Trip',
  description: 'A test trip for participant management testing',
  destination: 'Test Destination',
  startDate: new Date('2024-12-01').toISOString(),
  endDate: new Date('2024-12-05').toISOString(),
  budget: 1000,
  currency: 'USD',
  status: 'PLANNING' as const
}

describe('Participant Management Integration Tests', () => {
  let createdTripId: string

  beforeAll(async () => {
    // Start test server
    const server = createServer(app.fetch)
    testServer = server.listen(0)
    const address = testServer.address() as AddressInfo
    baseUrl = `http://localhost:${address.port}`

    // Setup test database
    await prisma.$executeRaw`DELETE FROM trip_participants WHERE trip_id IN (SELECT id FROM trips WHERE title LIKE 'Participant Management%')`
    await prisma.$executeRaw`DELETE FROM trips WHERE title LIKE 'Participant Management%'`
    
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
  })

  afterAll(async () => {
    // Cleanup test data
    await prisma.$executeRaw`DELETE FROM trip_participants WHERE trip_id IN (SELECT id FROM trips WHERE title LIKE 'Participant Management%')`
    await prisma.$executeRaw`DELETE FROM trips WHERE title LIKE 'Participant Management%'`
    
    // Clean up test users
    const userEmails = Object.values(testUsers).map(u => `'${u.email}'`).join(',')
    await prisma.$executeRaw`DELETE FROM users WHERE email IN (${userEmails})`
    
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

    // Reset cache metrics
    cacheService.resetMetrics()
  })

  afterEach(async () => {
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
    await cacheService.delPattern('users:*')
  })

  describe('Participant Invitation Flow', () => {
    test('should allow trip creator to invite participants', async () => {
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      // Invite participant with ADMIN role
      const inviteAdminResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
        method: 'POST',
        headers: creatorHeaders,
        body: JSON.stringify({
          email: testUsers.admin.email,
          role: 'ADMIN'
        })
      })

      expect(inviteAdminResponse.status).toBe(201)
      const adminInvite = await inviteAdminResponse.json()
      expect(adminInvite.success).toBe(true)
      expect(adminInvite.data.role).toBe('ADMIN')
      expect(adminInvite.data.status).toBe('PENDING')

      // Invite participant with PARTICIPANT role
      const inviteParticipantResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
        method: 'POST',
        headers: creatorHeaders,
        body: JSON.stringify({
          email: testUsers.participant.email,
          role: 'PARTICIPANT'
        })
      })

      expect(inviteParticipantResponse.status).toBe(201)
      const participantInvite = await inviteParticipantResponse.json()
      expect(participantInvite.data.role).toBe('PARTICIPANT')

      // Verify cache invalidation for participants list
      const metricsAfterInvite = cacheService.getMetrics()
      expect(metricsAfterInvite.deletes).toBeGreaterThan(0)

      // Get participants list
      const participantsResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
        headers: creatorHeaders
      })

      expect(participantsResponse.status).toBe(200)
      const participants = await participantsResponse.json()
      expect(participants.data.length).toBe(3) // Creator + 2 invited
      
      // Verify roles
      const adminParticipant = participants.data.find((p: any) => p.user.email === testUsers.admin.email)
      expect(adminParticipant.role).toBe('ADMIN')
      
      const regularParticipant = participants.data.find((p: any) => p.user.email === testUsers.participant.email)
      expect(regularParticipant.role).toBe('PARTICIPANT')
    })

    test('should prevent duplicate invitations', async () => {
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      // First invitation
      const firstInviteResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
        method: 'POST',
        headers: creatorHeaders,
        body: JSON.stringify({
          email: testUsers.participant.email,
          role: 'PARTICIPANT'
        })
      })

      expect(firstInviteResponse.status).toBe(201)

      // Second invitation (should fail)
      const secondInviteResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
        method: 'POST',
        headers: creatorHeaders,
        body: JSON.stringify({
          email: testUsers.participant.email,
          role: 'ADMIN'
        })
      })

      expect(secondInviteResponse.status).toBe(409)
      const error = await secondInviteResponse.json()
      expect(error.success).toBe(false)
      expect(error.error.code).toBe('ALREADY_PARTICIPANT')
    })
  })

  describe('Participant Response Flow', () => {
    test('should allow invited users to accept invitations', async () => {
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      const participantHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.participant.id
      }

      // Creator invites participant
      await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
        method: 'POST',
        headers: creatorHeaders,
        body: JSON.stringify({
          email: testUsers.participant.email,
          role: 'PARTICIPANT'
        })
      })

      // Get participant ID
      const participantsResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
        headers: creatorHeaders
      })
      const participants = await participantsResponse.json()
      const participantRecord = participants.data.find((p: any) => p.user.email === testUsers.participant.email)

      // Participant accepts invitation
      const acceptResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants/${participantRecord.id}`, {
        method: 'PUT',
        headers: participantHeaders,
        body: JSON.stringify({
          status: 'ACCEPTED'
        })
      })

      expect(acceptResponse.status).toBe(200)
      const acceptResult = await acceptResponse.json()
      expect(acceptResult.success).toBe(true)
      expect(acceptResult.data.status).toBe('ACCEPTED')

      // Verify cache invalidation
      const updatedParticipantsResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
        headers: creatorHeaders
      })
      expect(updatedParticipantsResponse.headers.get('X-Cache')).toBe('MISS') // Cache was invalidated
    })

    test('should allow invited users to decline invitations', async () => {
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      const participantHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.participant.id
      }

      // Creator invites participant
      await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
        method: 'POST',
        headers: creatorHeaders,
        body: JSON.stringify({
          email: testUsers.participant.email,
          role: 'PARTICIPANT'
        })
      })

      // Get participant ID
      const participantsResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
        headers: creatorHeaders
      })
      const participants = await participantsResponse.json()
      const participantRecord = participants.data.find((p: any) => p.user.email === testUsers.participant.email)

      // Participant declines invitation
      const declineResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants/${participantRecord.id}`, {
        method: 'PUT',
        headers: participantHeaders,
        body: JSON.stringify({
          status: 'DECLINED'
        })
      })

      expect(declineResponse.status).toBe(200)
      const declineResult = await declineResponse.json()
      expect(declineResult.success).toBe(true)
      expect(declineResult.data.status).toBe('DECLINED')
    })
  })

  describe('Role-Based Access Control', () => {
    test('should enforce role-based permissions for trip management', async () => {
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      const participantHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.participant.id
      }

      // Add participant to trip
      await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
        method: 'POST',
        headers: creatorHeaders,
        body: JSON.stringify({
          email: testUsers.participant.email,
          role: 'PARTICIPANT'
        })
      })

      // Participant should NOT be able to update trip details
      const participantUpdateResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}`, {
        method: 'PUT',
        headers: participantHeaders,
        body: JSON.stringify({
          title: 'Participant Updated Title'
        })
      })

      expect(participantUpdateResponse.status).toBe(403)
      const error = await participantUpdateResponse.json()
      expect(error.success).toBe(false)
      expect(error.error.code).toBe('INSUFFICIENT_PERMISSIONS')

      // Participant should NOT be able to invite other participants
      const participantInviteResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
        method: 'POST',
        headers: participantHeaders,
        body: JSON.stringify({
          email: testUsers.viewer.email,
          role: 'PARTICIPANT'
        })
      })

      expect(participantInviteResponse.status).toBe(403)

      // Participant should be able to view trip details
      const participantViewResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}`, {
        headers: participantHeaders
      })

      expect(participantViewResponse.status).toBe(200)
    })

    test('should allow ADMIN role to manage participants but not delete trip', async () => {
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      const adminHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.admin.id
      }

      // Add admin to trip
      await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
        method: 'POST',
        headers: creatorHeaders,
        body: JSON.stringify({
          email: testUsers.admin.email,
          role: 'ADMIN'
        })
      })

      // Admin should be able to invite participants
      const adminInviteResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          email: testUsers.participant.email,
          role: 'PARTICIPANT'
        })
      })

      expect(adminInviteResponse.status).toBe(201)

      // Admin should be able to update trip details
      const adminUpdateResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({
          title: 'Admin Updated Title'
        })
      })

      expect(adminUpdateResponse.status).toBe(200)

      // Admin should NOT be able to delete the trip (only creator can)
      const adminDeleteResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}`, {
        method: 'DELETE',
        headers: adminHeaders
      })

      expect(adminDeleteResponse.status).toBe(403)
      const error = await adminDeleteResponse.json()
      expect(error.error.code).toBe('INSUFFICIENT_PERMISSIONS')
    })
  })

  describe('Participant Removal', () => {
    test('should allow creator to remove participants', async () => {
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      // Add participant to trip
      await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
        method: 'POST',
        headers: creatorHeaders,
        body: JSON.stringify({
          email: testUsers.participant.email,
          role: 'PARTICIPANT'
        })
      })

      // Get participant ID
      const participantsResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
        headers: creatorHeaders
      })
      const participants = await participantsResponse.json()
      const participantRecord = participants.data.find((p: any) => p.user.email === testUsers.participant.email)

      // Remove participant
      const removeResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants/${participantRecord.id}`, {
        method: 'DELETE',
        headers: creatorHeaders
      })

      expect(removeResponse.status).toBe(200)
      const removeResult = await removeResponse.json()
      expect(removeResult.success).toBe(true)

      // Verify participant was removed
      const updatedParticipantsResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
        headers: creatorHeaders
      })
      const updatedParticipants = await updatedParticipantsResponse.json()
      const removedParticipant = updatedParticipants.data.find((p: any) => p.user.email === testUsers.participant.email)
      expect(removedParticipant).toBeUndefined()
    })

    test('should allow participants to leave trip', async () => {
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      const participantHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.participant.id
      }

      // Add participant to trip
      await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
        method: 'POST',
        headers: creatorHeaders,
        body: JSON.stringify({
          email: testUsers.participant.email,
          role: 'PARTICIPANT'
        })
      })

      // Get participant ID
      const participantsResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
        headers: creatorHeaders
      })
      const participants = await participantsResponse.json()
      const participantRecord = participants.data.find((p: any) => p.user.email === testUsers.participant.email)

      // Participant leaves trip
      const leaveResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants/${participantRecord.id}`, {
        method: 'DELETE',
        headers: participantHeaders
      })

      expect(leaveResponse.status).toBe(200)

      // Verify cache invalidation
      const cacheMetrics = cacheService.getMetrics()
      expect(cacheMetrics.deletes).toBeGreaterThan(0)
    })
  })

  describe('Bulk Participant Operations', () => {
    test('should handle multiple participant invitations efficiently', async () => {
      const creatorHeaders = {
        'Authorization': `Bearer mock-jwt-token`,
        'Content-Type': 'application/json',
        'X-User-ID': testUsers.creator.id
      }

      // Create additional test users for bulk operations
      const bulkUsers = Array.from({ length: 5 }, (_, i) => ({
        id: `bulk-user-${i}`,
        email: `bulkuser${i}@example.com`,
        name: `Bulk User ${i}`
      }))

      for (const user of bulkUsers) {
        await prisma.user.create({ data: user })
      }

      try {
        // Invite all bulk users concurrently
        const invitePromises = bulkUsers.map(user =>
          fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
            method: 'POST',
            headers: creatorHeaders,
            body: JSON.stringify({
              email: user.email,
              role: 'PARTICIPANT'
            })
          })
        )

        const startTime = Date.now()
        const responses = await Promise.all(invitePromises)
        const inviteTime = Date.now() - startTime

        expect(responses.every(r => r.status === 201)).toBe(true)
        console.log(`Invited 5 participants concurrently in ${inviteTime}ms`)

        // Verify all participants were added
        const participantsResponse = await fetch(`${baseUrl}/api/v2/trips/${createdTripId}/participants`, {
          headers: creatorHeaders
        })
        const participants = await participantsResponse.json()
        expect(participants.data.length).toBe(6) // Creator + 5 bulk users
      } finally {
        // Cleanup bulk users
        const bulkEmails = bulkUsers.map(u => `'${u.email}'`).join(',')
        await prisma.$executeRaw`DELETE FROM users WHERE email IN (${bulkEmails})`
      }
    })
  })
})