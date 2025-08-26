import { supabaseAdmin } from '../config/supabase'
import { sign, verify } from 'jsonwebtoken'
import { env } from '../config/env'

// Invitation token payload interface
export interface InvitationTokenPayload {
  tripId: string
  invitedEmail: string
  invitedBy: string
  role: 'MEMBER' | 'ADMIN' | 'VIEWER'
  tripName: string
  inviterName: string
  expiresAt: string
}

// Invitation token service class
export class InvitationService {
  private readonly TOKEN_EXPIRY_HOURS = 168 // 7 days
  private readonly TOKEN_SECRET = env.JWT_SECRET + '_invitation' // Unique secret for invitations

  /**
   * Generate an invitation token for trip participant
   */
  async generateInvitationToken(
    tripId: string,
    invitedEmail: string,
    invitedBy: string,
    role: InvitationTokenPayload['role'],
    tripName: string,
    inviterName: string
  ): Promise<string> {
    try {
      const expiresAt = new Date()
      expiresAt.setHours(expiresAt.getHours() + this.TOKEN_EXPIRY_HOURS)

      const payload: InvitationTokenPayload = {
        tripId,
        invitedEmail: invitedEmail.toLowerCase(),
        invitedBy,
        role,
        tripName,
        inviterName,
        expiresAt: expiresAt.toISOString()
      }

      // Generate JWT token
      const token = sign(payload, this.TOKEN_SECRET, {
        expiresIn: `${this.TOKEN_EXPIRY_HOURS}h`,
        issuer: env.JWT_ISSUER,
        audience: 'trip-invitation'
      })

      // Store invitation token in database for tracking
      const { error } = await supabaseAdmin
        .from('invitation_tokens')
        .insert({
          token_hash: this.hashToken(token),
          trip_id: tripId,
          invited_email: invitedEmail.toLowerCase(),
          invited_by: invitedBy,
          role,
          expires_at: expiresAt.toISOString(),
          status: 'PENDING',
          created_at: new Date().toISOString()
        })

      if (error) {
        console.error('❌ Failed to store invitation token:', error)
        throw new Error('Failed to create invitation token')
      }

      console.log(`✅ Generated invitation token for ${invitedEmail} to trip ${tripId}`)
      return token
    } catch (error) {
      console.error('❌ Generate invitation token error:', error)
      throw error
    }
  }

  /**
   * Verify and decode invitation token
   */
  async verifyInvitationToken(token: string): Promise<InvitationTokenPayload | null> {
    try {
      // Verify JWT token
      const payload = verify(token, this.TOKEN_SECRET, {
        issuer: env.JWT_ISSUER,
        audience: 'trip-invitation'
      }) as InvitationTokenPayload

      // Check if token exists and is still valid in database
      const { data: tokenRecord, error } = await supabaseAdmin
        .from('invitation_tokens')
        .select('*')
        .eq('token_hash', this.hashToken(token))
        .eq('status', 'PENDING')
        .single()

      if (error || !tokenRecord) {
        console.log('⚠️ Invitation token not found or invalid in database')
        return null
      }

      // Check expiration
      const now = new Date()
      const expiresAt = new Date(tokenRecord.expires_at)
      
      if (now > expiresAt) {
        console.log('⚠️ Invitation token has expired')
        // Mark token as expired
        await this.markTokenAsUsed(token, 'EXPIRED')
        return null
      }

      return payload
    } catch (error) {
      console.log('⚠️ Invitation token verification failed:', error)
      return null
    }
  }

  /**
   * Accept invitation using token
   */
  async acceptInvitation(
    token: string,
    userId: string,
    userEmail: string
  ): Promise<{ success: boolean; message: string; tripId?: string }> {
    try {
      const payload = await this.verifyInvitationToken(token)
      
      if (!payload) {
        return {
          success: false,
          message: 'Invalid or expired invitation token'
        }
      }

      // Verify email matches
      if (payload.invitedEmail.toLowerCase() !== userEmail.toLowerCase()) {
        return {
          success: false,
          message: 'This invitation is for a different email address'
        }
      }

      // Check if user is already a participant
      const { data: existingParticipant } = await supabaseAdmin
        .from('trip_participants')
        .select('id, status')
        .eq('trip_id', payload.tripId)
        .eq('user_id', userId)
        .single()

      if (existingParticipant) {
        if (existingParticipant.status === 'ACCEPTED') {
          return {
            success: false,
            message: 'You are already a participant in this trip'
          }
        }
        
        // Update existing invitation to accepted
        const { error: updateError } = await supabaseAdmin
          .from('trip_participants')
          .update({
            status: 'ACCEPTED',
            role: payload.role,
            joined_at: new Date().toISOString()
          })
          .eq('id', existingParticipant.id)

        if (updateError) {
          console.error('❌ Failed to update participant status:', updateError)
          throw new Error('Failed to accept invitation')
        }
      } else {
        // Add user as new participant
        const { error: insertError } = await supabaseAdmin
          .from('trip_participants')
          .insert({
            trip_id: payload.tripId,
            user_id: userId,
            role: payload.role,
            status: 'ACCEPTED',
            joined_at: new Date().toISOString(),
            invited_by: payload.invitedBy
          })

        if (insertError) {
          console.error('❌ Failed to add participant:', insertError)
          throw new Error('Failed to accept invitation')
        }
      }

      // Mark token as used
      await this.markTokenAsUsed(token, 'ACCEPTED')

      console.log(`✅ Invitation accepted: User ${userId} joined trip ${payload.tripId}`)
      
      return {
        success: true,
        message: `Successfully joined "${payload.tripName}"`,
        tripId: payload.tripId
      }
    } catch (error) {
      console.error('❌ Accept invitation error:', error)
      return {
        success: false,
        message: 'Failed to accept invitation'
      }
    }
  }

  /**
   * Decline invitation using token
   */
  async declineInvitation(token: string): Promise<{ success: boolean; message: string }> {
    try {
      const payload = await this.verifyInvitationToken(token)
      
      if (!payload) {
        return {
          success: false,
          message: 'Invalid or expired invitation token'
        }
      }

      // Update any existing participant record to declined
      const { error: updateError } = await supabaseAdmin
        .from('trip_participants')
        .update({ status: 'DECLINED' })
        .eq('trip_id', payload.tripId)
        .match({ 
          invited_by: payload.invitedBy,
          status: 'PENDING'
        })

      if (updateError) {
        console.error('❌ Failed to update participant status to declined:', updateError)
      }

      // Mark token as declined
      await this.markTokenAsUsed(token, 'DECLINED')

      console.log(`✅ Invitation declined for trip ${payload.tripId}`)
      
      return {
        success: true,
        message: `Invitation to "${payload.tripName}" has been declined`
      }
    } catch (error) {
      console.error('❌ Decline invitation error:', error)
      return {
        success: false,
        message: 'Failed to decline invitation'
      }
    }
  }

  /**
   * Get invitation details from token (for preview)
   */
  async getInvitationDetails(token: string): Promise<InvitationTokenPayload | null> {
    const payload = await this.verifyInvitationToken(token)
    
    if (!payload) {
      return null
    }

    // Get additional trip details
    const { data: trip } = await supabaseAdmin
      .from('trips')
      .select('name, description, start_date, end_date, destination')
      .eq('id', payload.tripId)
      .single()

    if (trip) {
      return {
        ...payload,
        tripName: trip.name // Ensure we have the latest trip name
      }
    }

    return payload
  }

  /**
   * List pending invitations for a trip (for trip owners/admins)
   */
  async getPendingInvitations(tripId: string, requesterId: string): Promise<any[]> {
    try {
      // Verify requester has permission to view invitations
      const { data: participant } = await supabaseAdmin
        .from('trip_participants')
        .select('role')
        .eq('trip_id', tripId)
        .eq('user_id', requesterId)
        .eq('status', 'ACCEPTED')
        .single()

      if (!participant || !['OWNER', 'ADMIN'].includes(participant.role)) {
        throw new Error('Insufficient permissions to view invitations')
      }

      // Get pending invitation tokens
      const { data: tokens, error } = await supabaseAdmin
        .from('invitation_tokens')
        .select(`
          invited_email,
          role,
          expires_at,
          created_at,
          users!invited_by (
            name,
            avatar_url
          )
        `)
        .eq('trip_id', tripId)
        .eq('status', 'PENDING')
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false })

      if (error) {
        console.error('❌ Failed to fetch pending invitations:', error)
        throw new Error('Failed to fetch invitations')
      }

      return tokens || []
    } catch (error) {
      console.error('❌ Get pending invitations error:', error)
      throw error
    }
  }

  /**
   * Cancel invitation token (for trip owners/admins)
   */
  async cancelInvitation(
    tripId: string,
    invitedEmail: string,
    requesterId: string
  ): Promise<{ success: boolean; message: string }> {
    try {
      // Verify requester has permission
      const { data: participant } = await supabaseAdmin
        .from('trip_participants')
        .select('role')
        .eq('trip_id', tripId)
        .eq('user_id', requesterId)
        .eq('status', 'ACCEPTED')
        .single()

      if (!participant || !['OWNER', 'ADMIN'].includes(participant.role)) {
        return {
          success: false,
          message: 'Insufficient permissions to cancel invitations'
        }
      }

      // Mark invitation tokens as cancelled
      const { error } = await supabaseAdmin
        .from('invitation_tokens')
        .update({ status: 'CANCELLED' })
        .eq('trip_id', tripId)
        .eq('invited_email', invitedEmail.toLowerCase())
        .eq('status', 'PENDING')

      if (error) {
        console.error('❌ Failed to cancel invitation:', error)
        throw new Error('Failed to cancel invitation')
      }

      // Also update any pending participant records
      await supabaseAdmin
        .from('trip_participants')
        .update({ status: 'CANCELLED' })
        .eq('trip_id', tripId)
        .eq('status', 'PENDING')
        .match({ invited_by: requesterId })

      console.log(`✅ Cancelled invitation for ${invitedEmail} to trip ${tripId}`)
      
      return {
        success: true,
        message: 'Invitation cancelled successfully'
      }
    } catch (error) {
      console.error('❌ Cancel invitation error:', error)
      return {
        success: false,
        message: 'Failed to cancel invitation'
      }
    }
  }

  /**
   * Cleanup expired tokens (should be called periodically)
   */
  async cleanupExpiredTokens(): Promise<number> {
    try {
      const { data, error } = await supabaseAdmin
        .from('invitation_tokens')
        .update({ status: 'EXPIRED' })
        .lt('expires_at', new Date().toISOString())
        .eq('status', 'PENDING')
        .select('id')

      if (error) {
        console.error('❌ Failed to cleanup expired tokens:', error)
        return 0
      }

      const count = data?.length || 0
      if (count > 0) {
        console.log(`✅ Cleaned up ${count} expired invitation tokens`)
      }

      return count
    } catch (error) {
      console.error('❌ Cleanup expired tokens error:', error)
      return 0
    }
  }

  // Private helper methods

  private hashToken(token: string): string {
    // Simple hash for token lookup - in production use proper hashing
    const crypto = require('crypto')
    return crypto.createHash('sha256').update(token).digest('hex')
  }

  private async markTokenAsUsed(token: string, status: 'ACCEPTED' | 'DECLINED' | 'CANCELLED' | 'EXPIRED'): Promise<void> {
    try {
      const { error } = await supabaseAdmin
        .from('invitation_tokens')
        .update({ 
          status,
          used_at: new Date().toISOString()
        })
        .eq('token_hash', this.hashToken(token))

      if (error) {
        console.error('❌ Failed to mark token as used:', error)
      }
    } catch (error) {
      console.error('❌ Mark token as used error:', error)
    }
  }
}

// Export singleton instance
export const invitationService = new InvitationService()