import { Hono } from 'hono'
import { z } from 'zod'
import { zValidator } from '@hono/zod-validator'
import { authMiddleware } from '../middleware/auth'
import { invitationService } from '../services/invitation.service'
import { createSuccessResponse, createErrorResponse } from '../utils/responses'

const app = new Hono()

// ============================================
// VALIDATION SCHEMAS
// ============================================

const sendInvitationSchema = z.object({
  tripId: z.string().uuid(),
  invitedEmail: z.string().email(),
  role: z.enum(['MEMBER', 'ADMIN', 'VIEWER']).default('MEMBER'),
  tripName: z.string(),
  inviterName: z.string()
})

const acceptInvitationSchema = z.object({
  token: z.string()
})

const declineInvitationSchema = z.object({
  token: z.string()
})

const getInvitationDetailsSchema = z.object({
  token: z.string()
})

const cancelInvitationSchema = z.object({
  tripId: z.string().uuid(),
  invitedEmail: z.string().email()
})

// ============================================
// INVITATION ENDPOINTS
// ============================================

/**
 * POST /api/v2/invitations/send - Send trip invitation
 */
app.post('/send',
  authMiddleware,
  zValidator('json', sendInvitationSchema),
  async (c) => {
    try {
      const user = c.get('user')
      const { tripId, invitedEmail, role, tripName, inviterName } = c.req.valid('json')

      const token = await invitationService.generateInvitationToken(
        tripId,
        invitedEmail,
        user.id,
        role,
        tripName,
        inviterName
      )

      return c.json(createSuccessResponse({
        token,
        invitedEmail,
        role,
        message: 'Invitation sent successfully'
      }), 201)

    } catch (error: any) {
      console.error('❌ Send invitation error:', error)
      return c.json(createErrorResponse(
        'INVITATION_SEND_FAILED',
        error.message || 'Failed to send invitation',
        c.req.path
      ), 500)
    }
  }
)

/**
 * GET /api/v2/invitations/details/:token - Get invitation details (for preview)
 */
app.get('/details/:token', async (c) => {
  try {
    const token = c.req.param('token')

    if (!token) {
      return c.json(createErrorResponse(
        'MISSING_TOKEN',
        'Invitation token is required',
        c.req.path
      ), 400)
    }

    const details = await invitationService.getInvitationDetails(token)

    if (!details) {
      return c.json(createErrorResponse(
        'INVALID_TOKEN',
        'Invalid or expired invitation token',
        c.req.path
      ), 404)
    }

    return c.json(createSuccessResponse(details))

  } catch (error: any) {
    console.error('❌ Get invitation details error:', error)
    return c.json(createErrorResponse(
      'INVITATION_DETAILS_FAILED',
      error.message || 'Failed to get invitation details',
      c.req.path
    ), 500)
  }
})

/**
 * POST /api/v2/invitations/accept - Accept trip invitation
 */
app.post('/accept',
  authMiddleware,
  zValidator('json', acceptInvitationSchema),
  async (c) => {
    try {
      const user = c.get('user')
      const { token } = c.req.valid('json')

      const result = await invitationService.acceptInvitation(
        token,
        user.id,
        user.email
      )

      if (!result.success) {
        return c.json(createErrorResponse(
          'INVITATION_ACCEPT_FAILED',
          result.message,
          c.req.path
        ), 400)
      }

      return c.json(createSuccessResponse({
        message: result.message,
        tripId: result.tripId
      }))

    } catch (error: any) {
      console.error('❌ Accept invitation error:', error)
      return c.json(createErrorResponse(
        'INVITATION_ACCEPT_FAILED',
        error.message || 'Failed to accept invitation',
        c.req.path
      ), 500)
    }
  }
)

/**
 * POST /api/v2/invitations/decline - Decline trip invitation
 */
app.post('/decline',
  zValidator('json', declineInvitationSchema),
  async (c) => {
    try {
      const { token } = c.req.valid('json')

      const result = await invitationService.declineInvitation(token)

      if (!result.success) {
        return c.json(createErrorResponse(
          'INVITATION_DECLINE_FAILED',
          result.message,
          c.req.path
        ), 400)
      }

      return c.json(createSuccessResponse({
        message: result.message
      }))

    } catch (error: any) {
      console.error('❌ Decline invitation error:', error)
      return c.json(createErrorResponse(
        'INVITATION_DECLINE_FAILED',
        error.message || 'Failed to decline invitation',
        c.req.path
      ), 500)
    }
  }
)

/**
 * GET /api/v2/invitations/pending/:tripId - Get pending invitations for a trip
 */
app.get('/pending/:tripId',
  authMiddleware,
  async (c) => {
    try {
      const user = c.get('user')
      const tripId = c.req.param('tripId')

      if (!tripId) {
        return c.json(createErrorResponse(
          'MISSING_TRIP_ID',
          'Trip ID is required',
          c.req.path
        ), 400)
      }

      const invitations = await invitationService.getPendingInvitations(tripId, user.id)

      return c.json(createSuccessResponse({
        invitations,
        count: invitations.length
      }))

    } catch (error: any) {
      console.error('❌ Get pending invitations error:', error)

      // Handle permission errors
      if (error.message.includes('Insufficient permissions')) {
        return c.json(createErrorResponse(
          'INSUFFICIENT_PERMISSIONS',
          'You do not have permission to view invitations for this trip',
          c.req.path
        ), 403)
      }

      return c.json(createErrorResponse(
        'PENDING_INVITATIONS_FAILED',
        error.message || 'Failed to get pending invitations',
        c.req.path
      ), 500)
    }
  }
)

/**
 * DELETE /api/v2/invitations/cancel - Cancel invitation
 */
app.delete('/cancel',
  authMiddleware,
  zValidator('json', cancelInvitationSchema),
  async (c) => {
    try {
      const user = c.get('user')
      const { tripId, invitedEmail } = c.req.valid('json')

      const result = await invitationService.cancelInvitation(
        tripId,
        invitedEmail,
        user.id
      )

      if (!result.success) {
        // Handle permission errors
        if (result.message.includes('Insufficient permissions')) {
          return c.json(createErrorResponse(
            'INSUFFICIENT_PERMISSIONS',
            result.message,
            c.req.path
          ), 403)
        }

        return c.json(createErrorResponse(
          'INVITATION_CANCEL_FAILED',
          result.message,
          c.req.path
        ), 400)
      }

      return c.json(createSuccessResponse({
        message: result.message
      }))

    } catch (error: any) {
      console.error('❌ Cancel invitation error:', error)
      return c.json(createErrorResponse(
        'INVITATION_CANCEL_FAILED',
        error.message || 'Failed to cancel invitation',
        c.req.path
      ), 500)
    }
  }
)

/**
 * POST /api/v2/invitations/cleanup - Cleanup expired tokens (admin/maintenance endpoint)
 */
app.post('/cleanup',
  authMiddleware,
  async (c) => {
    try {
      const cleanupCount = await invitationService.cleanupExpiredTokens()

      return c.json(createSuccessResponse({
        message: `Cleaned up ${cleanupCount} expired invitation tokens`,
        cleanupCount
      }))

    } catch (error: any) {
      console.error('❌ Cleanup expired tokens error:', error)
      return c.json(createErrorResponse(
        'CLEANUP_FAILED',
        error.message || 'Failed to cleanup expired tokens',
        c.req.path
      ), 500)
    }
  }
)

export default app