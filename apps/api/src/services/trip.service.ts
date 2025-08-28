import { prisma } from '@trip-sync/database'
import type { 
  CreateTripRequest, 
  UpdateTripRequest, 
  TripListQuery, 
  TripResponse,
  InviteParticipantRequest,
  UpdateParticipantRoleRequest,
} from '@/schemas/trip.schemas'
import type { AuthUser } from '@/services/auth'
import { invitationService } from '@/services/invitation.service'

export class TripService {
  /**
   * Create a new trip
   */
  async createTrip(userId: string, data: CreateTripRequest): Promise<TripResponse> {
    try {
      // Create trip with owner as participant
      const trip = await prisma.trip.create({
        data: {
          name: data.name,
          description: data.description,
          startDate: data.startDate,
          endDate: data.endDate,
          destination: data.destination,
          coverImageUrl: data.coverImageUrl,
          budgetAmount: data.budgetAmount,
          budgetCurrency: data.budgetCurrency,
          settings: data.settings,
          ownerId: userId,
          participants: {
            create: {
              userId: userId,
              role: 'OWNER',
              status: 'ACCEPTED',
              joinedAt: new Date(),
            }
          }
        },
        include: {
          owner: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              avatarUrl: true,
            }
          },
          participants: {
            where: { status: 'ACCEPTED' }
          },
          _count: {
            select: {
              expenses: true
            }
          }
        }
      })

      // If participants are provided, invite them
      if (data.participants && data.participants.length > 0) {
        await Promise.all(
          data.participants.map(participant =>
            this.inviteParticipant(trip.id, userId, {
              email: participant.email,
              role: participant.role,
            })
          )
        )
      }

      return this.formatTripResponse(trip)
    } catch (error) {
      console.error('Create trip error:', error)
      throw new Error('Failed to create trip')
    }
  }

  /**
   * Get trips for a user with filtering and pagination
   */
  async getUserTrips(userId: string, query: TripListQuery) {
    try {
      const { page, limit, status, search, sortBy, sortOrder, startDateFrom, startDateTo } = query
      const offset = (page - 1) * limit

      // Build where conditions
      const where: any = {
        participants: {
          some: {
            userId: userId,
            status: 'ACCEPTED',
          }
        },
        deletedAt: null, // Exclude soft-deleted trips
      }

      // Add status filter
      if (status) {
        where.status = status
      }

      // Add search filter
      if (search) {
        where.OR = [
          { name: { contains: search, mode: 'insensitive' } },
          { description: { contains: search, mode: 'insensitive' } },
          { destination: { contains: search, mode: 'insensitive' } },
        ]
      }

      // Add date range filters
      if (startDateFrom || startDateTo) {
        where.startDate = {}
        if (startDateFrom) {
          where.startDate.gte = startDateFrom
        }
        if (startDateTo) {
          where.startDate.lte = startDateTo
        }
      }

      // Build order by
      const orderBy: any = {}
      if (sortBy === 'name') {
        orderBy.name = sortOrder
      } else if (sortBy === 'startDate') {
        orderBy.startDate = sortOrder
      } else if (sortBy === 'createdAt') {
        orderBy.createdAt = sortOrder
      } else if (sortBy === 'updatedAt') {
        orderBy.updatedAt = sortOrder
      }

      // Execute queries
      const [trips, total] = await Promise.all([
        prisma.trip.findMany({
          where,
          include: {
            owner: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                avatarUrl: true,
              }
            },
            participants: {
              where: { status: 'ACCEPTED' },
              select: { id: true }
            },
            _count: {
              select: {
                expenses: true
              }
            }
          },
          orderBy,
          skip: offset,
          take: limit,
        }),
        prisma.trip.count({ where })
      ])

      const formattedTrips = trips.map(trip => this.formatTripResponse(trip))
      const hasMore = offset + trips.length < total

      return {
        trips: formattedTrips,
        metadata: {
          page,
          limit,
          total,
          hasMore,
        }
      }
    } catch (error) {
      console.error('Get user trips error:', error)
      throw new Error('Failed to fetch trips')
    }
  }

  /**
   * Get a specific trip by ID
   */
  async getTripById(tripId: string, userId: string): Promise<TripResponse> {
    try {
      const trip = await prisma.trip.findFirst({
        where: {
          id: tripId,
          participants: {
            some: {
              userId: userId,
              status: 'ACCEPTED',
            }
          },
          deletedAt: null,
        },
        include: {
          owner: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              avatarUrl: true,
            }
          },
          participants: {
            where: { status: 'ACCEPTED' },
            include: {
              user: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  email: true,
                  avatarUrl: true,
                }
              }
            }
          },
          expenses: {
            select: {
              amount: true,
              currency: true,
            }
          },
          flights: {
            where: { deletedAt: null },
            orderBy: { departureTime: 'asc' }
          },
          transportation: {
            where: { deletedAt: null },
            orderBy: [
              { departureTime: 'asc' },
              { createdAt: 'asc' }
            ]
          },
          accommodations: {
            where: { deletedAt: null },
            orderBy: { checkInDate: 'asc' }
          },
          _count: {
            select: {
              expenses: true,
              messages: true,
              documents: true,
              itineraryItems: true,
              flights: true,
              transportation: true,
              accommodations: true,
            }
          }
        }
      })

      if (!trip) {
        throw new Error('Trip not found or access denied')
      }

      return this.formatTripResponse(trip, true) // Include detailed info
    } catch (error) {
      console.error('Get trip by ID error:', error)
      throw error
    }
  }

  /**
   * Update a trip with optimistic locking
   */
  async updateTrip(tripId: string, userId: string, data: UpdateTripRequest): Promise<TripResponse> {
    try {
      // Check if user can update this trip (owner or admin)
      const userParticipation = await prisma.tripParticipant.findFirst({
        where: {
          tripId,
          userId,
          status: 'ACCEPTED',
          role: {
            in: ['OWNER', 'ADMIN']
          }
        },
        include: {
          trip: {
            select: { version: true }
          }
        }
      })

      if (!userParticipation) {
        throw new Error('Unauthorized: Only trip owners and admins can update trips')
      }

      // Check version for optimistic locking
      if (userParticipation.trip.version !== data.version) {
        throw new Error('Conflict: Trip has been modified by another user. Please refresh and try again.')
      }

      // Prepare update data
      const updateData: any = {
        version: { increment: 1 }, // Increment version
        updatedAt: new Date(),
      }

      // Only update provided fields
      if (data.name !== undefined) updateData.name = data.name
      if (data.description !== undefined) updateData.description = data.description
      if (data.startDate !== undefined) updateData.startDate = data.startDate
      if (data.endDate !== undefined) updateData.endDate = data.endDate
      if (data.destination !== undefined) updateData.destination = data.destination
      if (data.coverImageUrl !== undefined) updateData.coverImageUrl = data.coverImageUrl
      if (data.status !== undefined) updateData.status = data.status
      if (data.budgetAmount !== undefined) updateData.budgetAmount = data.budgetAmount
      if (data.budgetCurrency !== undefined) updateData.budgetCurrency = data.budgetCurrency
      if (data.settings !== undefined) updateData.settings = data.settings

      const updatedTrip = await prisma.trip.update({
        where: { id: tripId },
        data: updateData,
        include: {
          owner: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              avatarUrl: true,
            }
          },
          participants: {
            where: { status: 'ACCEPTED' }
          },
          _count: {
            select: {
              expenses: true
            }
          }
        }
      })

      return this.formatTripResponse(updatedTrip)
    } catch (error) {
      console.error('Update trip error:', error)
      throw error
    }
  }

  /**
   * Soft delete a trip (only owners can delete)
   */
  async deleteTrip(tripId: string, userId: string): Promise<void> {
    try {
      // Check if user is the owner
      const trip = await prisma.trip.findFirst({
        where: {
          id: tripId,
          ownerId: userId,
          deletedAt: null,
        }
      })

      if (!trip) {
        throw new Error('Unauthorized: Only trip owners can delete trips')
      }

      // Soft delete the trip
      await prisma.trip.update({
        where: { id: tripId },
        data: {
          deletedAt: new Date(),
          version: { increment: 1 },
        }
      })
    } catch (error) {
      console.error('Delete trip error:', error)
      throw error
    }
  }

  /**
   * Invite a participant to a trip
   */
  async inviteParticipant(tripId: string, inviterId: string, data: InviteParticipantRequest) {
    try {
      // Check if inviter has permission to invite and get trip details
      const inviterParticipation = await prisma.tripParticipant.findFirst({
        where: {
          tripId,
          userId: inviterId,
          status: 'ACCEPTED',
          role: {
            in: ['OWNER', 'ADMIN'] // Only owners and admins can invite by default
          }
        },
        include: {
          trip: {
            select: {
              name: true,
              settings: true
            }
          },
          user: {
            select: {
              firstName: true,
              lastName: true,
              displayName: true
            }
          }
        }
      })

      if (!inviterParticipation) {
        throw new Error('Unauthorized: Insufficient permissions to invite participants')
      }

      // Check trip settings for invitation permissions
      const settings = inviterParticipation.trip.settings as any
      const canInvite = settings?.permissions?.canInvite || 'admins'
      
      if (canInvite === 'owner' && inviterParticipation.role !== 'OWNER') {
        throw new Error('Unauthorized: Only the trip owner can invite participants')
      }

      // Find user by email
      const user = await prisma.user.findUnique({
        where: { email: data.email }
      })

      if (!user) {
        throw new Error('User not found with provided email')
      }

      // Check if user is already a participant
      const existingParticipation = await prisma.tripParticipant.findUnique({
        where: {
          tripId_userId: {
            tripId,
            userId: user.id
          }
        }
      })

      if (existingParticipation) {
        if (existingParticipation.status === 'ACCEPTED') {
          throw new Error('User is already a participant in this trip')
        } else if (existingParticipation.status === 'PENDING') {
          throw new Error('User already has a pending invitation for this trip')
        } else {
          // User declined before, update the invitation
          await prisma.tripParticipant.update({
            where: { id: existingParticipation.id },
            data: {
              role: data.role,
              status: 'PENDING',
              invitedBy: inviterId,
              updatedAt: new Date(),
            }
          })

          // Generate new invitation token for re-invitation
          const tripName = inviterParticipation.trip.name
          const inviterName = inviterParticipation.user.displayName || 
            `${inviterParticipation.user.firstName} ${inviterParticipation.user.lastName}`

          const invitationToken = await invitationService.generateInvitationToken(
            tripId,
            data.email,
            inviterId,
            data.role as 'MEMBER' | 'ADMIN' | 'VIEWER',
            tripName,
            inviterName
          )

          console.log(`✅ Re-invitation token generated for ${data.email} to trip ${tripName}`)
          
          return {
            token: invitationToken,
            message: 'Re-invitation sent successfully'
          }
        }
      }

      // Create new participant invitation
      await prisma.tripParticipant.create({
        data: {
          tripId,
          userId: user.id,
          role: data.role,
          status: 'PENDING',
          invitedBy: inviterId,
        }
      })

      // Generate invitation token
      const tripName = inviterParticipation.trip.name
      const inviterName = inviterParticipation.user.displayName || 
        `${inviterParticipation.user.firstName} ${inviterParticipation.user.lastName}`

      const invitationToken = await invitationService.generateInvitationToken(
        tripId,
        data.email,
        inviterId,
        data.role as 'MEMBER' | 'ADMIN' | 'VIEWER',
        tripName,
        inviterName
      )

      console.log(`✅ Invitation token generated for ${data.email} to trip ${tripName}`)
      
      // TODO: Send invitation email with token link
      // Email should contain link: /invitations/accept?token=${invitationToken}
      
      return {
        token: invitationToken,
        message: 'Invitation sent successfully'
      }
    } catch (error) {
      console.error('Invite participant error:', error)
      throw error
    }
  }

  /**
   * Update participant role
   */
  async updateParticipantRole(tripId: string, participantUserId: string, requesterId: string, data: UpdateParticipantRoleRequest) {
    try {
      // Check if requester has permission (must be owner or admin)
      const requesterParticipation = await prisma.tripParticipant.findFirst({
        where: {
          tripId,
          userId: requesterId,
          status: 'ACCEPTED',
          role: {
            in: ['OWNER', 'ADMIN']
          }
        }
      })

      if (!requesterParticipation) {
        throw new Error('Unauthorized: Insufficient permissions to update participant roles')
      }

      // Cannot demote the owner
      const participant = await prisma.tripParticipant.findFirst({
        where: {
          tripId,
          userId: participantUserId,
          status: 'ACCEPTED',
        }
      })

      if (!participant) {
        throw new Error('Participant not found')
      }

      if (participant.role === 'OWNER') {
        throw new Error('Cannot change the role of the trip owner')
      }

      // Only owners can promote to admin
      if (data.role === 'ADMIN' && requesterParticipation.role !== 'OWNER') {
        throw new Error('Unauthorized: Only trip owners can assign admin role')
      }

      // Update participant role
      await prisma.tripParticipant.update({
        where: { id: participant.id },
        data: {
          role: data.role,
          updatedAt: new Date(),
        }
      })
    } catch (error) {
      console.error('Update participant role error:', error)
      throw error
    }
  }

  /**
   * Remove participant from trip
   */
  async removeParticipant(tripId: string, participantUserId: string, requesterId: string) {
    try {
      // Check if requester has permission (owner, admin, or self-removal)
      const requesterParticipation = await prisma.tripParticipant.findFirst({
        where: {
          tripId,
          userId: requesterId,
          status: 'ACCEPTED',
        }
      })

      if (!requesterParticipation) {
        throw new Error('Unauthorized: You are not a participant in this trip')
      }

      const participant = await prisma.tripParticipant.findFirst({
        where: {
          tripId,
          userId: participantUserId,
          status: 'ACCEPTED',
        }
      })

      if (!participant) {
        throw new Error('Participant not found')
      }

      // Cannot remove the owner
      if (participant.role === 'OWNER') {
        throw new Error('Cannot remove the trip owner')
      }

      // Check permissions
      const isSelfRemoval = requesterId === participantUserId
      const canRemoveOthers = requesterParticipation.role === 'OWNER' || 
                            requesterParticipation.role === 'ADMIN'

      if (!isSelfRemoval && !canRemoveOthers) {
        throw new Error('Unauthorized: Insufficient permissions to remove this participant')
      }

      // Remove participant
      await prisma.tripParticipant.delete({
        where: { id: participant.id }
      })
    } catch (error) {
      console.error('Remove participant error:', error)
      throw error
    }
  }

  /**
   * Get trip participants
   */
  async getTripParticipants(tripId: string, userId: string) {
    try {
      // Check if user has access to this trip
      const userParticipation = await prisma.tripParticipant.findFirst({
        where: {
          tripId,
          userId,
          status: 'ACCEPTED',
        }
      })

      if (!userParticipation) {
        throw new Error('Unauthorized: Access denied to trip participants')
      }

      const participants = await prisma.tripParticipant.findMany({
        where: {
          tripId,
          status: 'ACCEPTED',
        },
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              avatarUrl: true,
              lastActiveAt: true,
            }
          }
        },
        orderBy: [
          { role: 'asc' }, // OWNER, ADMIN, MEMBER, VIEWER
          { joinedAt: 'asc' }
        ]
      })

      return participants.map(participant => ({
        id: participant.id,
        userId: participant.userId,
        role: participant.role,
        joinedAt: participant.joinedAt?.toISOString(),
        user: {
          id: participant.user.id,
          firstName: participant.user.firstName,
          lastName: participant.user.lastName,
          email: participant.user.email,
          avatarUrl: participant.user.avatarUrl,
          lastActiveAt: participant.user.lastActiveAt?.toISOString(),
        }
      }))
    } catch (error) {
      console.error('Get trip participants error:', error)
      throw error
    }
  }

  /**
   * Search trips with full-text search capability
   */
  async searchTrips(userId: string, searchQuery: string, options: TripListQuery) {
    try {
      const { page, limit, status, sortBy, sortOrder } = options
      const offset = (page - 1) * limit

      // Enhanced search with multiple fields and ranking
      const where: any = {
        participants: {
          some: {
            userId: userId,
            status: 'ACCEPTED',
          }
        },
        deletedAt: null,
        OR: [
          { name: { contains: searchQuery, mode: 'insensitive' } },
          { description: { contains: searchQuery, mode: 'insensitive' } },
          { destination: { contains: searchQuery, mode: 'insensitive' } },
          // Could extend to search participant names if needed
        ]
      }

      if (status) {
        where.status = status
      }

      const orderBy: any = {}
      // For search, we could add relevance scoring in the future
      // For now, use the provided sortBy or default to updatedAt for search relevance
      orderBy[sortBy || 'updatedAt'] = sortOrder || 'desc'

      const [trips, total] = await Promise.all([
        prisma.trip.findMany({
          where,
          include: {
            owner: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                avatarUrl: true,
              }
            },
            participants: {
              where: { status: 'ACCEPTED' },
              select: { id: true }
            },
            _count: {
              select: { expenses: true }
            }
          },
          orderBy,
          skip: offset,
          take: limit,
        }),
        prisma.trip.count({ where })
      ])

      return {
        trips: trips.map(trip => this.formatTripResponse(trip)),
        metadata: {
          page,
          limit,
          total,
          hasMore: offset + trips.length < total,
          query: searchQuery,
        }
      }
    } catch (error) {
      console.error('Search trips error:', error)
      throw new Error('Failed to search trips')
    }
  }

  /**
   * Update trip settings with validation
   */
  async updateTripSettings(tripId: string, userId: string, settings: any) {
    try {
      // Check permissions (owner or admin)
      const userParticipation = await prisma.tripParticipant.findFirst({
        where: {
          tripId,
          userId,
          status: 'ACCEPTED',
          role: { in: ['OWNER', 'ADMIN'] }
        }
      })

      if (!userParticipation) {
        throw new Error('Unauthorized: Insufficient permissions to update trip settings')
      }

      // Validate settings structure
      const validSettings = this.validateTripSettings(settings)

      const trip = await prisma.trip.update({
        where: { id: tripId },
        data: {
          settings: validSettings,
          version: { increment: 1 },
          updatedAt: new Date(),
        },
        include: {
          owner: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              avatarUrl: true,
            }
          },
          participants: {
            where: { status: 'ACCEPTED' }
          },
          _count: {
            select: { expenses: true }
          }
        }
      })

      return this.formatTripResponse(trip)
    } catch (error) {
      console.error('Update trip settings error:', error)
      throw error
    }
  }

  /**
   * Get comprehensive trip statistics
   */
  async getTripStatistics(tripId: string, userId: string) {
    try {
      // Verify user access
      const userParticipation = await prisma.tripParticipant.findFirst({
        where: {
          tripId,
          userId,
          status: 'ACCEPTED',
        }
      })

      if (!userParticipation) {
        throw new Error('Unauthorized: Access denied to trip statistics')
      }

      // Get comprehensive statistics
      const [trip, expenses, participants, activities] = await Promise.all([
        prisma.trip.findUnique({
          where: { id: tripId },
          select: {
            budgetAmount: true,
            budgetCurrency: true,
            startDate: true,
            endDate: true,
            status: true,
          }
        }),
        prisma.expense.groupBy({
          by: ['currency'],
          where: { tripId },
          _sum: { amount: true },
          _count: { id: true },
        }),
        prisma.tripParticipant.count({
          where: { tripId, status: 'ACCEPTED' }
        }),
        prisma.itineraryItem.count({
          where: { tripId }
        })
      ])

      if (!trip) {
        throw new Error('Trip not found')
      }

      // Calculate days and progress
      const totalDays = Math.ceil(
        (new Date(trip.endDate).getTime() - new Date(trip.startDate).getTime()) / (1000 * 60 * 60 * 24)
      )

      const today = new Date()
      const startDate = new Date(trip.startDate)
      const endDate = new Date(trip.endDate)
      
      let progress = 0
      if (trip.status === 'COMPLETED') {
        progress = 100
      } else if (trip.status === 'IN_PROGRESS' || today >= startDate) {
        const daysElapsed = Math.max(0, Math.ceil(
          (today.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)
        ))
        progress = Math.min(100, Math.round((daysElapsed / totalDays) * 100))
      }

      // Aggregate expense data
      const expensesSummary = expenses.reduce((acc, expense) => {
        acc.totalAmount += Number(expense._sum.amount) || 0
        acc.totalCount += expense._count.id
        acc.currencies.push({
          currency: expense.currency,
          amount: Number(expense._sum.amount) || 0,
          count: expense._count.id,
        })
        return acc
      }, {
        totalAmount: 0,
        totalCount: 0,
        currencies: [] as any[]
      })

      // Budget analysis
      const budgetAmount = Number(trip.budgetAmount) || 0
      const budgetUsage = budgetAmount > 0 ? 
        Math.round((expensesSummary.totalAmount / budgetAmount) * 100) : 0

      return {
        trip: {
          totalDays,
          daysRemaining: Math.max(0, Math.ceil(
            (endDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
          )),
          progress,
          status: trip.status,
        },
        participants: {
          total: participants,
          // TODO: Add breakdown by role if needed
        },
        expenses: {
          total: {
            amount: expensesSummary.totalAmount,
            currency: trip.budgetCurrency || 'USD',
            count: expensesSummary.totalCount,
          },
          budget: {
            amount: budgetAmount,
            currency: trip.budgetCurrency || 'USD',
            usagePercentage: budgetUsage,
            remaining: Math.max(0, budgetAmount - expensesSummary.totalAmount),
          },
          byCurrency: expensesSummary.currencies,
        },
        activities: {
          itineraryItems: activities,
          // TODO: Add messages, documents counts if needed
        }
      }
    } catch (error) {
      console.error('Get trip statistics error:', error)
      throw error
    }
  }

  /**
   * Archive trip (soft archive, different from delete)
   */
  async archiveTrip(tripId: string, userId: string) {
    try {
      // Only owners can archive trips
      const trip = await prisma.trip.findFirst({
        where: {
          id: tripId,
          ownerId: userId,
          deletedAt: null,
        }
      })

      if (!trip) {
        throw new Error('Unauthorized: Only trip owners can archive trips')
      }

      await prisma.trip.update({
        where: { id: tripId },
        data: {
          status: 'CANCELLED', // Use status to indicate archived
          version: { increment: 1 },
          updatedAt: new Date(),
        }
      })
    } catch (error) {
      console.error('Archive trip error:', error)
      throw error
    }
  }

  /**
   * Restore archived trip
   */
  async restoreTrip(tripId: string, userId: string) {
    try {
      // Only owners can restore trips
      const trip = await prisma.trip.findFirst({
        where: {
          id: tripId,
          ownerId: userId,
          status: 'CANCELLED',
          deletedAt: null,
        }
      })

      if (!trip) {
        throw new Error('Unauthorized: Only trip owners can restore archived trips')
      }

      // Determine appropriate status based on dates
      const today = new Date()
      const startDate = new Date(trip.startDate)
      const endDate = new Date(trip.endDate)

      let newStatus: string
      if (today < startDate) {
        newStatus = 'PLANNING'
      } else if (today >= startDate && today <= endDate) {
        newStatus = 'IN_PROGRESS'
      } else {
        newStatus = 'COMPLETED'
      }

      await prisma.trip.update({
        where: { id: tripId },
        data: {
          status: newStatus as any,
          version: { increment: 1 },
          updatedAt: new Date(),
        }
      })
    } catch (error) {
      console.error('Restore trip error:', error)
      throw error
    }
  }

  /**
   * Validate trip permission based on user role and trip settings
   */
  async validateTripPermission(tripId: string, userId: string, permission: string): Promise<boolean> {
    try {
      const userParticipation = await prisma.tripParticipant.findFirst({
        where: {
          tripId,
          userId,
          status: 'ACCEPTED',
        },
        include: {
          trip: {
            select: { settings: true }
          }
        }
      })

      if (!userParticipation) {
        return false
      }

      const role = userParticipation.role
      const settings = userParticipation.trip.settings as any

      // Owner has all permissions
      if (role === 'OWNER') return true

      // Check specific permissions based on trip settings
      switch (permission) {
        case 'canInvite':
          const canInvite = settings?.permissions?.canInvite || 'admins'
          return canInvite === 'all' || 
                 (canInvite === 'admins' && ['ADMIN'].includes(role))

        case 'canEditItinerary':
          const canEditItinerary = settings?.permissions?.canEditItinerary || 'all'
          return canEditItinerary === 'all' || 
                 (canEditItinerary === 'admins' && ['ADMIN'].includes(role))

        case 'canAddExpenses':
          const canAddExpenses = settings?.permissions?.canAddExpenses || 'all'
          return canAddExpenses === 'all' || 
                 (canAddExpenses === 'admins' && ['ADMIN'].includes(role))

        case 'canSeeExpenses':
          const canSeeExpenses = settings?.permissions?.canSeeExpenses || 'all'
          return canSeeExpenses === 'all' || 
                 (canSeeExpenses === 'involved' && ['ADMIN', 'MEMBER'].includes(role))

        case 'canUpdateTrip':
          return ['ADMIN'].includes(role)

        case 'canDeleteTrip':
          return false // Only owner can delete (handled separately)

        default:
          return false
      }
    } catch (error) {
      console.error('Validate trip permission error:', error)
      return false
    }
  }

  /**
   * Validate trip settings structure
   */
  private validateTripSettings(settings: any): any {
    const defaultSettings = {
      visibility: 'participants',
      permissions: {
        canInvite: 'admins',
        canEditItinerary: 'all',
        canAddExpenses: 'all',
        canSeeExpenses: 'all',
      },
      notifications: {
        dailyDigest: true,
        instantUpdates: true,
        reminderDaysBefore: 1,
      },
      features: {
        expenses: true,
        itinerary: true,
        messages: true,
        documents: true,
        polls: false,
      }
    }

    // Merge with defaults and validate
    return {
      ...defaultSettings,
      ...settings,
      permissions: {
        ...defaultSettings.permissions,
        ...(settings.permissions || {})
      },
      notifications: {
        ...defaultSettings.notifications,
        ...(settings.notifications || {})
      },
      features: {
        ...defaultSettings.features,
        ...(settings.features || {})
      }
    }
  }

  /**
   * Format trip response for API
   */
  private formatTripResponse(trip: any, includeDetails = false): TripResponse {
    // Calculate expenses summary
    const expensesTotal = trip.expenses?.reduce((sum: number, expense: any) => sum + Number(expense.amount), 0) || 0
    const expensesCurrency = trip.expenses?.[0]?.currency || trip.budgetCurrency || 'USD'

    const response: TripResponse = {
      id: trip.id,
      name: trip.name,
      description: trip.description,
      startDate: trip.startDate.toISOString(),
      endDate: trip.endDate.toISOString(),
      destination: trip.destination,
      coverImageUrl: trip.coverImageUrl,
      status: trip.status,
      budgetAmount: trip.budgetAmount?.toString() || null,
      budgetCurrency: trip.budgetCurrency,
      settings: trip.settings,
      ownerId: trip.ownerId,
      owner: trip.owner,
      participantsCount: trip.participants?.length || 0,
      version: trip.version,
      createdAt: trip.createdAt.toISOString(),
      updatedAt: trip.updatedAt.toISOString(),
    }

    // Add expenses summary
    if (trip._count?.expenses || trip.expenses) {
      response.expenses = {
        total: expensesTotal.toFixed(2),
        currency: expensesCurrency,
        count: trip._count?.expenses || trip.expenses?.length || 0,
      }
    }

    // Add detailed information if requested
    if (includeDetails && trip.participants) {
      (response as any).participants = trip.participants.map((p: any) => ({
        id: p.id,
        userId: p.userId,
        role: p.role,
        joinedAt: p.joinedAt?.toISOString(),
        user: p.user,
      }))
    }

    if (includeDetails && trip._count) {
      (response as any).stats = {
        participantsCount: trip.participants?.length || 0,
        expensesCount: trip._count.expenses || 0,
        messagesCount: trip._count.messages || 0,
        documentsCount: trip._count.documents || 0,
        itineraryItemsCount: trip._count.itineraryItems || 0,
      }
    }

    return response
  }
}

export const tripService = new TripService()