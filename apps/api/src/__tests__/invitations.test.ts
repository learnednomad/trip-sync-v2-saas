import request from 'supertest'
import { Hono } from 'hono'
import invitationRoutes from '@/routes/invitations'
import { invitationService } from '@/services/invitation.service'

// Mock the invitation service
jest.mock('@/services/invitation.service')
const mockInvitationService = invitationService as jest.Mocked<typeof invitationService>

// Mock auth middleware
jest.mock('@/middleware/auth', () => ({
  authMiddleware: jest.fn((c, next) => {
    // Mock user data
    c.set('user', {
      id: 'test-user-id',
      email: 'test@example.com'
    })
    return next()
  })
}))

// Create test app
const app = new Hono()
app.route('/invitations', invitationRoutes)

describe('Invitation Routes', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('POST /invitations/send', () => {
    const validInvitationData = {
      tripId: '123e4567-e89b-12d3-a456-426614174000',
      invitedEmail: 'invited@example.com',
      role: 'MEMBER' as const,
      tripName: 'Test Trip',
      inviterName: 'Test User'
    }

    it('should send invitation successfully', async () => {
      const mockToken = 'test-invitation-token'
      mockInvitationService.generateInvitationToken.mockResolvedValue(mockToken)

      const response = await request(app.fetch)
        .post('/invitations/send')
        .send(validInvitationData)

      expect(response.status).toBe(201)
      expect(response.body.success).toBe(true)
      expect(response.body.data.token).toBe(mockToken)
      expect(response.body.data.invitedEmail).toBe(validInvitationData.invitedEmail)
      expect(response.body.data.role).toBe(validInvitationData.role)
      
      expect(mockInvitationService.generateInvitationToken).toHaveBeenCalledWith(
        validInvitationData.tripId,
        validInvitationData.invitedEmail,
        'test-user-id',
        validInvitationData.role,
        validInvitationData.tripName,
        validInvitationData.inviterName
      )
    })

    it('should return 400 for invalid email', async () => {
      const invalidData = {
        ...validInvitationData,
        invitedEmail: 'invalid-email'
      }

      const response = await request(app.fetch)
        .post('/invitations/send')
        .send(invalidData)

      expect(response.status).toBe(400)
      expect(response.body.success).toBe(false)
      expect(mockInvitationService.generateInvitationToken).not.toHaveBeenCalled()
    })

    it('should return 400 for invalid UUID tripId', async () => {
      const invalidData = {
        ...validInvitationData,
        tripId: 'invalid-uuid'
      }

      const response = await request(app.fetch)
        .post('/invitations/send')
        .send(invalidData)

      expect(response.status).toBe(400)
      expect(response.body.success).toBe(false)
      expect(mockInvitationService.generateInvitationToken).not.toHaveBeenCalled()
    })

    it('should return 500 when service throws error', async () => {
      mockInvitationService.generateInvitationToken.mockRejectedValue(
        new Error('Database error')
      )

      const response = await request(app.fetch)
        .post('/invitations/send')
        .send(validInvitationData)

      expect(response.status).toBe(500)
      expect(response.body.success).toBe(false)
      expect(response.body.error.code).toBe('INVITATION_SEND_FAILED')
    })
  })

  describe('GET /invitations/details/:token', () => {
    const mockInvitationDetails = {
      tripId: '123e4567-e89b-12d3-a456-426614174000',
      invitedEmail: 'invited@example.com',
      invitedBy: 'inviter-id',
      role: 'MEMBER' as const,
      tripName: 'Test Trip',
      inviterName: 'Test User',
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
    }

    it('should return invitation details for valid token', async () => {
      mockInvitationService.getInvitationDetails.mockResolvedValue(mockInvitationDetails)

      const response = await request(app.fetch)
        .get('/invitations/details/valid-token')

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toEqual(mockInvitationDetails)
      expect(mockInvitationService.getInvitationDetails).toHaveBeenCalledWith('valid-token')
    })

    it('should return 404 for invalid token', async () => {
      mockInvitationService.getInvitationDetails.mockResolvedValue(null)

      const response = await request(app.fetch)
        .get('/invitations/details/invalid-token')

      expect(response.status).toBe(404)
      expect(response.body.success).toBe(false)
      expect(response.body.error.code).toBe('INVALID_TOKEN')
    })

    it('should return 500 when service throws error', async () => {
      mockInvitationService.getInvitationDetails.mockRejectedValue(
        new Error('Database error')
      )

      const response = await request(app.fetch)
        .get('/invitations/details/test-token')

      expect(response.status).toBe(500)
      expect(response.body.success).toBe(false)
      expect(response.body.error.code).toBe('INVITATION_DETAILS_FAILED')
    })
  })

  describe('POST /invitations/accept', () => {
    it('should accept invitation successfully', async () => {
      const mockResult = {
        success: true,
        message: 'Successfully joined "Test Trip"',
        tripId: '123e4567-e89b-12d3-a456-426614174000'
      }
      mockInvitationService.acceptInvitation.mockResolvedValue(mockResult)

      const response = await request(app.fetch)
        .post('/invitations/accept')
        .send({ token: 'valid-token' })

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data.message).toBe(mockResult.message)
      expect(response.body.data.tripId).toBe(mockResult.tripId)
      
      expect(mockInvitationService.acceptInvitation).toHaveBeenCalledWith(
        'valid-token',
        'test-user-id',
        'test@example.com'
      )
    })

    it('should return 400 for failed acceptance', async () => {
      const mockResult = {
        success: false,
        message: 'Invalid or expired invitation token'
      }
      mockInvitationService.acceptInvitation.mockResolvedValue(mockResult)

      const response = await request(app.fetch)
        .post('/invitations/accept')
        .send({ token: 'invalid-token' })

      expect(response.status).toBe(400)
      expect(response.body.success).toBe(false)
      expect(response.body.error.code).toBe('INVITATION_ACCEPT_FAILED')
    })
  })

  describe('POST /invitations/decline', () => {
    it('should decline invitation successfully', async () => {
      const mockResult = {
        success: true,
        message: 'Invitation to "Test Trip" has been declined'
      }
      mockInvitationService.declineInvitation.mockResolvedValue(mockResult)

      const response = await request(app.fetch)
        .post('/invitations/decline')
        .send({ token: 'valid-token' })

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data.message).toBe(mockResult.message)
      
      expect(mockInvitationService.declineInvitation).toHaveBeenCalledWith('valid-token')
    })

    it('should return 400 for failed decline', async () => {
      const mockResult = {
        success: false,
        message: 'Invalid or expired invitation token'
      }
      mockInvitationService.declineInvitation.mockResolvedValue(mockResult)

      const response = await request(app.fetch)
        .post('/invitations/decline')
        .send({ token: 'invalid-token' })

      expect(response.status).toBe(400)
      expect(response.body.success).toBe(false)
      expect(response.body.error.code).toBe('INVITATION_DECLINE_FAILED')
    })
  })

  describe('GET /invitations/pending/:tripId', () => {
    it('should return pending invitations for authorized user', async () => {
      const mockInvitations = [
        {
          invited_email: 'user1@example.com',
          role: 'MEMBER',
          expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          created_at: new Date().toISOString(),
          users: {
            name: 'Inviter Name',
            avatar_url: 'https://example.com/avatar.jpg'
          }
        },
        {
          invited_email: 'user2@example.com',
          role: 'ADMIN',
          expires_at: new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString(),
          created_at: new Date().toISOString(),
          users: {
            name: 'Another Inviter',
            avatar_url: null
          }
        }
      ]
      mockInvitationService.getPendingInvitations.mockResolvedValue(mockInvitations)

      const response = await request(app.fetch)
        .get('/invitations/pending/123e4567-e89b-12d3-a456-426614174000')

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data.invitations).toEqual(mockInvitations)
      expect(response.body.data.count).toBe(2)
      
      expect(mockInvitationService.getPendingInvitations).toHaveBeenCalledWith(
        '123e4567-e89b-12d3-a456-426614174000',
        'test-user-id'
      )
    })

    it('should return 403 for insufficient permissions', async () => {
      mockInvitationService.getPendingInvitations.mockRejectedValue(
        new Error('Insufficient permissions to view invitations')
      )

      const response = await request(app.fetch)
        .get('/invitations/pending/123e4567-e89b-12d3-a456-426614174000')

      expect(response.status).toBe(403)
      expect(response.body.success).toBe(false)
      expect(response.body.error.code).toBe('INSUFFICIENT_PERMISSIONS')
    })
  })

  describe('DELETE /invitations/cancel', () => {
    it('should cancel invitation successfully', async () => {
      const mockResult = {
        success: true,
        message: 'Invitation cancelled successfully'
      }
      mockInvitationService.cancelInvitation.mockResolvedValue(mockResult)

      const response = await request(app.fetch)
        .delete('/invitations/cancel')
        .send({
          tripId: '123e4567-e89b-12d3-a456-426614174000',
          invitedEmail: 'invited@example.com'
        })

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data.message).toBe(mockResult.message)
      
      expect(mockInvitationService.cancelInvitation).toHaveBeenCalledWith(
        '123e4567-e89b-12d3-a456-426614174000',
        'invited@example.com',
        'test-user-id'
      )
    })

    it('should return 403 for insufficient permissions', async () => {
      const mockResult = {
        success: false,
        message: 'Insufficient permissions to cancel invitations'
      }
      mockInvitationService.cancelInvitation.mockResolvedValue(mockResult)

      const response = await request(app.fetch)
        .delete('/invitations/cancel')
        .send({
          tripId: '123e4567-e89b-12d3-a456-426614174000',
          invitedEmail: 'invited@example.com'
        })

      expect(response.status).toBe(403)
      expect(response.body.success).toBe(false)
      expect(response.body.error.code).toBe('INSUFFICIENT_PERMISSIONS')
    })
  })

  describe('POST /invitations/cleanup', () => {
    it('should cleanup expired tokens successfully', async () => {
      mockInvitationService.cleanupExpiredTokens.mockResolvedValue(5)

      const response = await request(app.fetch)
        .post('/invitations/cleanup')

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data.cleanupCount).toBe(5)
      expect(response.body.data.message).toBe('Cleaned up 5 expired invitation tokens')
      
      expect(mockInvitationService.cleanupExpiredTokens).toHaveBeenCalled()
    })

    it('should return 500 when cleanup fails', async () => {
      mockInvitationService.cleanupExpiredTokens.mockRejectedValue(
        new Error('Database error')
      )

      const response = await request(app.fetch)
        .post('/invitations/cleanup')

      expect(response.status).toBe(500)
      expect(response.body.success).toBe(false)
      expect(response.body.error.code).toBe('CLEANUP_FAILED')
    })
  })
})

describe('Invitation Service Integration', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('Token generation and verification flow', () => {
    it('should generate token and verify invitation details', async () => {
      const mockToken = 'generated-invitation-token'
      const mockDetails = {
        tripId: '123e4567-e89b-12d3-a456-426614174000',
        invitedEmail: 'invited@example.com',
        invitedBy: 'inviter-id',
        role: 'MEMBER' as const,
        tripName: 'Test Trip',
        inviterName: 'Test User',
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
      }

      mockInvitationService.generateInvitationToken.mockResolvedValue(mockToken)
      mockInvitationService.getInvitationDetails.mockResolvedValue(mockDetails)

      // Generate token
      const generateResponse = await request(app.fetch)
        .post('/invitations/send')
        .send({
          tripId: '123e4567-e89b-12d3-a456-426614174000',
          invitedEmail: 'invited@example.com',
          role: 'MEMBER',
          tripName: 'Test Trip',
          inviterName: 'Test User'
        })

      expect(generateResponse.status).toBe(201)
      expect(generateResponse.body.data.token).toBe(mockToken)

      // Verify token details
      const detailsResponse = await request(app.fetch)
        .get(`/invitations/details/${mockToken}`)

      expect(detailsResponse.status).toBe(200)
      expect(detailsResponse.body.data).toEqual(mockDetails)
    })
  })

  describe('Complete invitation acceptance flow', () => {
    it('should handle full invitation workflow', async () => {
      const mockToken = 'invitation-token'
      
      // Mock details verification
      const mockDetails = {
        tripId: '123e4567-e89b-12d3-a456-426614174000',
        invitedEmail: 'invited@example.com',
        invitedBy: 'inviter-id',
        role: 'MEMBER' as const,
        tripName: 'Test Trip',
        inviterName: 'Test User',
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
      }
      
      // Mock successful acceptance
      const mockAcceptResult = {
        success: true,
        message: 'Successfully joined "Test Trip"',
        tripId: '123e4567-e89b-12d3-a456-426614174000'
      }

      mockInvitationService.getInvitationDetails.mockResolvedValue(mockDetails)
      mockInvitationService.acceptInvitation.mockResolvedValue(mockAcceptResult)

      // Step 1: Get invitation details
      const detailsResponse = await request(app.fetch)
        .get(`/invitations/details/${mockToken}`)

      expect(detailsResponse.status).toBe(200)
      expect(detailsResponse.body.data.tripName).toBe('Test Trip')

      // Step 2: Accept invitation
      const acceptResponse = await request(app.fetch)
        .post('/invitations/accept')
        .send({ token: mockToken })

      expect(acceptResponse.status).toBe(200)
      expect(acceptResponse.body.data.message).toContain('Successfully joined')
      expect(acceptResponse.body.data.tripId).toBe(mockDetails.tripId)
    })
  })
})