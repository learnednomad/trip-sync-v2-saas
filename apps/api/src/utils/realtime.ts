import { supabase, supabaseAdmin } from '../config/supabase'
import type { RealtimeChannel, RealtimePostgresChangesPayload } from '@supabase/supabase-js'

// Real-time event types for trip updates
export interface TripUpdateEvent {
  tripId: string
  eventType: 'trip_updated' | 'participant_joined' | 'participant_left' | 'participant_role_changed'
  changes: Record<string, any>
  updatedBy: string
  timestamp: string
  metadata?: Record<string, any>
}

// Presence tracking for participants
export interface ParticipantPresence {
  userId: string
  tripId: string
  status: 'online' | 'away' | 'offline'
  lastSeen: string
  metadata?: {
    device?: string
    location?: string
  }
}

// Operational transformation for conflict resolution
export interface Operation {
  type: 'insert' | 'update' | 'delete'
  path: string
  value?: any
  oldValue?: any
  timestamp: string
  userId: string
  operationId: string
  tripId?: string
}

// Trip collaboration manager class
export class TripRealtimeManager {
  private channels: Map<string, RealtimeChannel> = new Map()
  private participantPresence: Map<string, Map<string, ParticipantPresence>> = new Map()
  private operationQueue: Map<string, Operation[]> = new Map()

  /**
   * Subscribe to trip updates for real-time collaboration
   */
  async subscribeToTripUpdates(tripId: string, callback: (event: TripUpdateEvent) => void): Promise<RealtimeChannel> {
    const channelName = `trip:${tripId}`
    
    // Check if channel already exists
    if (this.channels.has(channelName)) {
      return this.channels.get(channelName)!
    }

    try {
      const channel = supabase
        .channel(channelName)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'trips',
            filter: `id=eq.${tripId}`
          },
          (payload: RealtimePostgresChangesPayload<any>) => {
            const event: TripUpdateEvent = {
              tripId,
              eventType: this.mapEventType(payload.eventType, payload.new, payload.old),
              changes: payload.new || payload.old || {},
              updatedBy: (payload.new as any)?.updated_by || 'system',
              timestamp: new Date().toISOString(),
              metadata: {
                eventType: payload.eventType,
                table: payload.table
              }
            }
            callback(event)
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'trip_participants',
            filter: `trip_id=eq.${tripId}`
          },
          (payload: RealtimePostgresChangesPayload<any>) => {
            const event: TripUpdateEvent = {
              tripId,
              eventType: this.mapParticipantEventType(payload.eventType),
              changes: payload.new || payload.old || {},
              updatedBy: (payload.new as any)?.user_id || (payload.old as any)?.user_id || 'system',
              timestamp: new Date().toISOString(),
              metadata: {
                eventType: payload.eventType,
                table: payload.table,
                participantId: (payload.new as any)?.user_id || (payload.old as any)?.user_id
              }
            }
            callback(event)
          }
        )
        .subscribe()

      this.channels.set(channelName, channel)
      console.log(`🔄 Subscribed to real-time updates for trip: ${tripId}`)
      
      return channel
    } catch (error) {
      console.error(`❌ Failed to subscribe to trip updates for ${tripId}:`, error)
      throw error
    }
  }

  /**
   * Broadcast custom trip event to all participants
   */
  async broadcastTripEvent(tripId: string, event: Omit<TripUpdateEvent, 'timestamp'>): Promise<void> {
    const channelName = `trip:${tripId}`
    const channel = this.channels.get(channelName)
    
    if (!channel) {
      console.warn(`⚠️ No active channel found for trip: ${tripId}`)
      return
    }

    try {
      const fullEvent: TripUpdateEvent = {
        ...event,
        timestamp: new Date().toISOString()
      }

      await channel.send({
        type: 'broadcast',
        event: 'trip_event',
        payload: fullEvent
      })

      console.log(`📡 Broadcasted trip event: ${event.eventType} for trip: ${tripId}`)
    } catch (error) {
      console.error(`❌ Failed to broadcast trip event for ${tripId}:`, error)
      throw error
    }
  }

  /**
   * Track participant presence in a trip
   */
  async trackParticipantPresence(tripId: string, userId: string, status: ParticipantPresence['status'], metadata?: ParticipantPresence['metadata']): Promise<void> {
    const channelName = `trip:${tripId}`
    
    if (!this.participantPresence.has(tripId)) {
      this.participantPresence.set(tripId, new Map())
    }

    const tripPresence = this.participantPresence.get(tripId)!
    const presence: ParticipantPresence = {
      userId,
      tripId,
      status,
      lastSeen: new Date().toISOString(),
      metadata
    }

    tripPresence.set(userId, presence)

    try {
      const channel = this.channels.get(channelName)
      if (channel) {
        await channel.track({ 
          user_id: userId,
          status,
          last_seen: presence.lastSeen,
          ...metadata 
        })
        
        console.log(`👥 Updated presence for user ${userId} in trip ${tripId}: ${status}`)
      }
    } catch (error) {
      console.error(`❌ Failed to track presence for user ${userId} in trip ${tripId}:`, error)
    }
  }

  /**
   * Get current participants presence for a trip
   */
  getTripPresence(tripId: string): ParticipantPresence[] {
    const tripPresence = this.participantPresence.get(tripId)
    return tripPresence ? Array.from(tripPresence.values()) : []
  }

  /**
   * Apply operational transformation for conflict resolution
   */
  async applyOperation(tripId: string, operation: Operation): Promise<boolean> {
    try {
      if (!this.operationQueue.has(tripId)) {
        this.operationQueue.set(tripId, [])
      }

      const queue = this.operationQueue.get(tripId)!
      
      // Transform operation based on existing operations
      const transformedOperation = this.transformOperation(operation, queue)
      
      // Apply operation to database
      const success = await this.executeOperation(transformedOperation)
      
      if (success) {
        queue.push(transformedOperation)
        
        // Broadcast operation to other participants
        await this.broadcastTripEvent(tripId, {
          tripId,
          eventType: 'trip_updated',
          changes: { operation: transformedOperation },
          updatedBy: operation.userId,
          metadata: {
            operationType: 'operational_transform',
            operationId: operation.operationId
          }
        })

        // Clean up old operations (keep last 100)
        if (queue.length > 100) {
          queue.splice(0, queue.length - 100)
        }
      }

      return success
    } catch (error) {
      console.error(`❌ Failed to apply operation for trip ${tripId}:`, error)
      return false
    }
  }

  /**
   * Unsubscribe from trip updates and cleanup resources
   */
  async unsubscribeFromTrip(tripId: string): Promise<void> {
    const channelName = `trip:${tripId}`
    const channel = this.channels.get(channelName)
    
    if (channel) {
      try {
        await supabase.removeChannel(channel)
        this.channels.delete(channelName)
        this.participantPresence.delete(tripId)
        this.operationQueue.delete(tripId)
        
        console.log(`🔚 Unsubscribed from real-time updates for trip: ${tripId}`)
      } catch (error) {
        console.error(`❌ Failed to unsubscribe from trip ${tripId}:`, error)
      }
    }
  }

  /**
   * Get active trip subscriptions
   */
  getActiveSubscriptions(): string[] {
    return Array.from(this.channels.keys()).map(channel => 
      channel.replace('trip:', '')
    )
  }

  /**
   * Cleanup all subscriptions (useful for server shutdown)
   */
  async cleanup(): Promise<void> {
    console.log('🧹 Cleaning up real-time subscriptions...')
    
    for (const [channelName, channel] of this.channels) {
      try {
        await supabase.removeChannel(channel)
        console.log(`✅ Cleaned up channel: ${channelName}`)
      } catch (error) {
        console.error(`❌ Failed to cleanup channel ${channelName}:`, error)
      }
    }
    
    this.channels.clear()
    this.participantPresence.clear()
    this.operationQueue.clear()
    
    console.log('✅ Real-time cleanup complete')
  }

  // Private helper methods

  private mapEventType(eventType: string, newData?: any, oldData?: any): TripUpdateEvent['eventType'] {
    switch (eventType) {
      case 'INSERT':
      case 'UPDATE':
        return 'trip_updated'
      default:
        return 'trip_updated'
    }
  }

  private mapParticipantEventType(eventType: string): TripUpdateEvent['eventType'] {
    switch (eventType) {
      case 'INSERT':
        return 'participant_joined'
      case 'DELETE':
        return 'participant_left'
      case 'UPDATE':
        return 'participant_role_changed'
      default:
        return 'participant_joined'
    }
  }

  private transformOperation(operation: Operation, existingOperations: Operation[]): Operation {
    // Simple operational transformation - in production this would be more sophisticated
    let transformedOperation = { ...operation }
    
    for (const existingOp of existingOperations) {
      if (existingOp.path === operation.path && existingOp.timestamp > operation.timestamp) {
        // Handle conflict by adding timestamp suffix to avoid overwrites
        transformedOperation = {
          ...transformedOperation,
          operationId: `${operation.operationId}_${Date.now()}`
        }
      }
    }
    
    return transformedOperation
  }

  private async executeOperation(operation: Operation): Promise<boolean> {
    try {
      // This is a simplified implementation - real OT would be more complex
      switch (operation.type) {
        case 'update':
          const { error } = await supabaseAdmin
            .from('trips')
            .update({ [operation.path]: operation.value })
            .eq('id', operation.tripId || '')
          
          return !error
        default:
          return true
      }
    } catch (error) {
      console.error('❌ Failed to execute operation:', error)
      return false
    }
  }
}

// Global instance for the application
export const tripRealtimeManager = new TripRealtimeManager()

// Activity feed types for real-time updates
export interface ActivityFeedItem {
  id: string
  tripId: string
  userId: string
  userName: string
  actionType: 'created' | 'updated' | 'joined' | 'left' | 'role_changed' | 'deleted'
  actionTarget: 'trip' | 'participant' | 'itinerary' | 'expense'
  description: string
  timestamp: string
  metadata?: Record<string, any>
}

/**
 * Generate activity feed item from trip events
 */
export function createActivityFeedItem(
  event: TripUpdateEvent,
  userName: string = 'Unknown User'
): ActivityFeedItem {
  return {
    id: `${event.tripId}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    tripId: event.tripId,
    userId: event.updatedBy,
    userName,
    actionType: mapEventToAction(event.eventType),
    actionTarget: getActionTarget(event),
    description: generateActionDescription(event, userName),
    timestamp: event.timestamp,
    metadata: event.metadata
  }
}

function mapEventToAction(eventType: TripUpdateEvent['eventType']): ActivityFeedItem['actionType'] {
  switch (eventType) {
    case 'trip_updated':
      return 'updated'
    case 'participant_joined':
      return 'joined'
    case 'participant_left':
      return 'left'
    case 'participant_role_changed':
      return 'role_changed'
    default:
      return 'updated'
  }
}

function getActionTarget(event: TripUpdateEvent): ActivityFeedItem['actionTarget'] {
  if (event.metadata?.table === 'trip_participants') {
    return 'participant'
  }
  return 'trip'
}

function generateActionDescription(event: TripUpdateEvent, userName: string): string {
  switch (event.eventType) {
    case 'trip_updated':
      return `${userName} updated the trip details`
    case 'participant_joined':
      return `${userName} joined the trip`
    case 'participant_left':
      return `${userName} left the trip`
    case 'participant_role_changed':
      return `${userName}'s role was changed`
    default:
      return `${userName} made changes to the trip`
  }
}