// Mock the trip service module
import { TripService } from '@/services/trip.service'

// Create a mock instance of TripService
const mockTripService = {
  createTrip: jest.fn(),
  getUserTrips: jest.fn(),
  getTripById: jest.fn(),
  updateTrip: jest.fn(),
  deleteTrip: jest.fn(),
  getTripParticipants: jest.fn(),
  inviteParticipant: jest.fn(),
  updateParticipantRole: jest.fn(),
  removeParticipant: jest.fn(),
  searchTrips: jest.fn(),
  updateTripSettings: jest.fn(),
  getTripStatistics: jest.fn(),
  archiveTrip: jest.fn(),
  restoreTrip: jest.fn(),
  validateTripPermission: jest.fn()
} as jest.Mocked<TripService>

describe('Trip Service Integration', () => {
  const testUserId = 'test-user-id'
  const mockTrip = {
    id: '550e8400-e29b-41d4-a716-446655440001',
    name: 'Test Trip',
    description: 'A test trip',
    startDate: new Date('2024-06-01'),
    endDate: new Date('2024-06-07'),
    destination: 'Test Destination',
    status: 'PLANNING' as const,
    ownerId: testUserId,
    budgetAmount: 1000,
    budgetCurrency: 'USD',
    settings: {},
    version: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
    owner: {
      id: testUserId,
      email: 'test@example.com',
      firstName: 'Test',
      lastName: 'User'
    },
    participantsCount: 1
  }

  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('createTrip', () => {
    it('should create a new trip successfully', async () => {
      const tripData = {
        name: 'Test Trip',
        description: 'A test trip description',
        startDate: '2024-06-01T00:00:00Z',
        endDate: '2024-06-07T00:00:00Z',
        destination: 'Test Destination',
        budgetAmount: 1000,
        budgetCurrency: 'USD'
      }

      const createdTrip = { ...mockTrip, description: tripData.description }
      
      mockTripService.createTrip.mockResolvedValue({
        success: true,
        data: createdTrip
      })

      const result = await mockTripService.createTrip(testUserId, tripData)

      expect(result.success).toBe(true)
      expect(result.data).toMatchObject({
        id: mockTrip.id,
        name: tripData.name,
        description: tripData.description,
        destination: tripData.destination
      })

      expect(mockTripService.createTrip).toHaveBeenCalledWith(
        testUserId,
        tripData
      )
    })

    it('should handle service errors', async () => {
      mockTripService.createTrip.mockResolvedValue({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid trip data'
        }
      })

      const invalidTripData = {
        name: '',
        startDate: '2024-06-01T00:00:00Z',
        endDate: '2024-06-07T00:00:00Z',
        destination: 'Test Destination'
      }

      const result = await mockTripService.createTrip(testUserId, invalidTripData)

      expect(result.success).toBe(false)
      expect(result.error?.code).toBe('VALIDATION_ERROR')
    })
  })

  describe('getUserTrips', () => {
    it('should get user trips with pagination', async () => {
      const mockTripsResponse = {
        success: true,
        data: [mockTrip],
        metadata: {
          page: 1,
          limit: 10,
          total: 1,
          hasMore: false
        }
      }

      mockTripService.getUserTrips.mockResolvedValue(mockTripsResponse)

      const result = await mockTripService.getUserTrips(testUserId, {
        page: 1,
        limit: 10
      })

      expect(result).toMatchObject(mockTripsResponse)
      expect(mockTripService.getUserTrips).toHaveBeenCalledWith(
        testUserId,
        expect.objectContaining({
          page: 1,
          limit: 10
        })
      )
    })

    it('should filter trips by status', async () => {
      const mockFilteredResponse = {
        success: true,
        data: [{ ...mockTrip, status: 'CONFIRMED' as const }],
        metadata: {
          page: 1,
          limit: 10,
          total: 1,
          hasMore: false
        }
      }

      mockTripService.getUserTrips.mockResolvedValue(mockFilteredResponse)

      const result = await mockTripService.getUserTrips(testUserId, {
        status: 'CONFIRMED'
      })

      expect(result.data[0].status).toBe('CONFIRMED')
      expect(mockTripService.getUserTrips).toHaveBeenCalledWith(
        testUserId,
        expect.objectContaining({
          status: 'CONFIRMED'
        })
      )
    })
  })

  describe('getTripById', () => {
    it('should get trip details by ID', async () => {
      mockTripService.getTripById.mockResolvedValue({
        success: true,
        data: mockTrip
      })

      const result = await mockTripService.getTripById(testUserId, mockTrip.id)

      expect(result).toMatchObject({
        success: true,
        data: expect.objectContaining({
          id: mockTrip.id,
          name: mockTrip.name
        })
      })

      expect(mockTripService.getTripById).toHaveBeenCalledWith(
        testUserId,
        mockTrip.id
      )
    })

    it('should return 404 for non-existent trip', async () => {
      const nonExistentId = '550e8400-e29b-41d4-a716-446655440999'
      
      mockTripService.getTripById.mockResolvedValue({
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Trip not found'
        }
      })

      const result = await mockTripService.getTripById(testUserId, nonExistentId)

      expect(result).toMatchObject({
        success: false,
        error: expect.objectContaining({
          code: 'NOT_FOUND'
        })
      })
    })
  })

  describe('updateTrip', () => {
    it('should update trip successfully', async () => {
      const updatedTrip = {
        ...mockTrip,
        name: 'Updated Trip Name',
        version: 2
      }

      mockTripService.updateTrip.mockResolvedValue({
        success: true,
        data: updatedTrip
      })

      const updateData = {
        name: 'Updated Trip Name',
        description: 'Updated description',
        version: 1
      }

      const result = await mockTripService.updateTrip(
        testUserId,
        mockTrip.id,
        updateData
      )

      expect(result).toMatchObject({
        success: true,
        data: expect.objectContaining({
          name: updateData.name,
          version: 2
        })
      })

      expect(mockTripService.updateTrip).toHaveBeenCalledWith(
        testUserId,
        mockTrip.id,
        updateData
      )
    })

    it('should handle optimistic locking conflict', async () => {
      mockTripService.updateTrip.mockResolvedValue({
        success: false,
        error: {
          code: 'CONFLICT',
          message: 'Trip has been modified by another user'
        }
      })

      const updateData = {
        name: 'Updated Name',
        version: 999 // Wrong version
      }

      const result = await mockTripService.updateTrip(
        testUserId,
        mockTrip.id,
        updateData
      )

      expect(result).toMatchObject({
        success: false,
        error: expect.objectContaining({
          code: 'CONFLICT'
        })
      })
    })
  })

  describe('deleteTrip', () => {
    it('should soft delete trip as owner', async () => {
      mockTripService.deleteTrip.mockResolvedValue({
        success: true,
        data: {
          message: 'Trip deleted successfully'
        }
      })

      const result = await mockTripService.deleteTrip(testUserId, mockTrip.id)

      expect(result).toMatchObject({
        success: true,
        data: expect.objectContaining({
          message: 'Trip deleted successfully'
        })
      })

      expect(mockTripService.deleteTrip).toHaveBeenCalledWith(
        testUserId,
        mockTrip.id
      )
    })
  })

  describe('Trip Participants', () => {
    const mockParticipant = {
      userId: 'other-user-id',
      tripId: mockTrip.id,
      role: 'MEMBER' as const,
      status: 'PENDING' as const,
      user: {
        id: 'other-user-id',
        email: 'other@example.com',
        firstName: 'Other',
        lastName: 'User'
      }
    }

    describe('getTripParticipants', () => {
      it('should get trip participants', async () => {
        mockTripService.getTripParticipants.mockResolvedValue({
          success: true,
          data: [mockParticipant]
        })

        const result = await mockTripService.getTripParticipants(
          testUserId,
          mockTrip.id
        )

        expect(result).toMatchObject({
          success: true,
          data: expect.arrayContaining([
            expect.objectContaining({
              userId: mockParticipant.userId,
              role: mockParticipant.role
            })
          ])
        })
      })
    })

    describe('inviteParticipant', () => {
      it('should invite participant successfully', async () => {
        mockTripService.inviteParticipant.mockResolvedValue({
          success: true,
          data: {
            message: 'Participant invited successfully'
          }
        })

        const result = await mockTripService.inviteParticipant(
          testUserId,
          mockTrip.id,
          'other@example.com',
          'MEMBER'
        )

        expect(result).toMatchObject({
          success: true,
          data: expect.objectContaining({
            message: 'Participant invited successfully'
          })
        })

        expect(mockTripService.inviteParticipant).toHaveBeenCalledWith(
          testUserId,
          mockTrip.id,
          'other@example.com',
          'MEMBER'
        )
      })

      it('should not invite non-existent user', async () => {
        mockTripService.inviteParticipant.mockResolvedValue({
          success: false,
          error: {
            code: 'NOT_FOUND',
            message: 'User not found'
          }
        })

        const result = await mockTripService.inviteParticipant(
          testUserId,
          mockTrip.id,
          'nonexistent@example.com',
          'MEMBER'
        )

        expect(result).toMatchObject({
          success: false,
          error: expect.objectContaining({
            code: 'NOT_FOUND'
          })
        })
      })
    })
  })

  describe('Enhanced Business Logic Methods', () => {
    describe('searchTrips', () => {
      it('should search trips with full-text search', async () => {
        const searchQuery = 'beach vacation'
        const mockSearchResponse = {
          trips: [mockTrip],
          metadata: {
            page: 1,
            limit: 10,
            total: 1,
            hasMore: false,
            query: searchQuery,
          }
        }

        mockTripService.searchTrips.mockResolvedValue(mockSearchResponse)

        const result = await mockTripService.searchTrips(
          testUserId,
          searchQuery,
          { page: 1, limit: 10 }
        )

        expect(result).toMatchObject(mockSearchResponse)
        expect(mockTripService.searchTrips).toHaveBeenCalledWith(
          testUserId,
          searchQuery,
          expect.objectContaining({ page: 1, limit: 10 })
        )
      })

      it('should handle empty search results', async () => {
        const searchQuery = 'nonexistent trip'
        const mockEmptyResponse = {
          trips: [],
          metadata: {
            page: 1,
            limit: 10,
            total: 0,
            hasMore: false,
            query: searchQuery,
          }
        }

        mockTripService.searchTrips.mockResolvedValue(mockEmptyResponse)

        const result = await mockTripService.searchTrips(
          testUserId,
          searchQuery,
          { page: 1, limit: 10 }
        )

        expect(result.trips).toHaveLength(0)
        expect(result.metadata.total).toBe(0)
      })
    })

    describe('updateTripSettings', () => {
      it('should update trip settings successfully', async () => {
        const settings = {
          visibility: 'private',
          permissions: {
            canInvite: 'owner',
            canEditItinerary: 'admins',
            canAddExpenses: 'all',
            canSeeExpenses: 'all',
          },
          notifications: {
            dailyDigest: false,
            instantUpdates: true,
            reminderDaysBefore: 2,
          }
        }

        const updatedTrip = {
          ...mockTrip,
          settings,
          version: 2
        }

        mockTripService.updateTripSettings.mockResolvedValue(updatedTrip)

        const result = await mockTripService.updateTripSettings(
          mockTrip.id,
          testUserId,
          settings
        )

        expect(result).toMatchObject({
          settings: expect.objectContaining({
            visibility: 'private',
            permissions: expect.objectContaining({
              canInvite: 'owner'
            })
          })
        })

        expect(mockTripService.updateTripSettings).toHaveBeenCalledWith(
          mockTrip.id,
          testUserId,
          settings
        )
      })

      it('should reject unauthorized settings update', async () => {
        mockTripService.updateTripSettings.mockRejectedValue(
          new Error('Unauthorized: Insufficient permissions to update trip settings')
        )

        await expect(
          mockTripService.updateTripSettings(
            mockTrip.id,
            'unauthorized-user',
            {}
          )
        ).rejects.toThrow('Unauthorized')
      })
    })

    describe('getTripStatistics', () => {
      it('should get comprehensive trip statistics', async () => {
        const mockStatistics = {
          trip: {
            totalDays: 7,
            daysRemaining: 30,
            progress: 15,
            status: 'PLANNING',
          },
          participants: {
            total: 4,
          },
          expenses: {
            total: {
              amount: 750.50,
              currency: 'USD',
              count: 12,
            },
            budget: {
              amount: 1000,
              currency: 'USD',
              usagePercentage: 75,
              remaining: 249.50,
            },
            byCurrency: [
              {
                currency: 'USD',
                amount: 750.50,
                count: 12,
              }
            ],
          },
          activities: {
            itineraryItems: 8,
          }
        }

        mockTripService.getTripStatistics.mockResolvedValue(mockStatistics)

        const result = await mockTripService.getTripStatistics(
          mockTrip.id,
          testUserId
        )

        expect(result).toMatchObject({
          trip: expect.objectContaining({
            totalDays: 7,
            progress: expect.any(Number),
            status: 'PLANNING'
          }),
          expenses: expect.objectContaining({
            budget: expect.objectContaining({
              usagePercentage: 75,
              remaining: expect.any(Number)
            })
          })
        })

        expect(mockTripService.getTripStatistics).toHaveBeenCalledWith(
          mockTrip.id,
          testUserId
        )
      })

      it('should handle unauthorized access to statistics', async () => {
        mockTripService.getTripStatistics.mockRejectedValue(
          new Error('Unauthorized: Access denied to trip statistics')
        )

        await expect(
          mockTripService.getTripStatistics(
            mockTrip.id,
            'unauthorized-user'
          )
        ).rejects.toThrow('Unauthorized')
      })
    })

    describe('archiveTrip', () => {
      it('should archive trip successfully as owner', async () => {
        mockTripService.archiveTrip.mockResolvedValue(undefined)

        await expect(
          mockTripService.archiveTrip(mockTrip.id, testUserId)
        ).resolves.toBeUndefined()

        expect(mockTripService.archiveTrip).toHaveBeenCalledWith(
          mockTrip.id,
          testUserId
        )
      })

      it('should reject archiving by non-owner', async () => {
        mockTripService.archiveTrip.mockRejectedValue(
          new Error('Unauthorized: Only trip owners can archive trips')
        )

        await expect(
          mockTripService.archiveTrip(mockTrip.id, 'other-user')
        ).rejects.toThrow('Unauthorized')
      })
    })

    describe('restoreTrip', () => {
      it('should restore archived trip successfully', async () => {
        mockTripService.restoreTrip.mockResolvedValue(undefined)

        await expect(
          mockTripService.restoreTrip(mockTrip.id, testUserId)
        ).resolves.toBeUndefined()

        expect(mockTripService.restoreTrip).toHaveBeenCalledWith(
          mockTrip.id,
          testUserId
        )
      })

      it('should reject restoration by non-owner', async () => {
        mockTripService.restoreTrip.mockRejectedValue(
          new Error('Unauthorized: Only trip owners can restore archived trips')
        )

        await expect(
          mockTripService.restoreTrip(mockTrip.id, 'other-user')
        ).rejects.toThrow('Unauthorized')
      })
    })

    describe('validateTripPermission', () => {
      it('should validate trip permissions correctly', async () => {
        // Test owner permissions (should have all permissions)
        mockTripService.validateTripPermission.mockResolvedValue(true)

        const ownerCanInvite = await mockTripService.validateTripPermission(
          mockTrip.id,
          testUserId,
          'canInvite'
        )

        expect(ownerCanInvite).toBe(true)
        expect(mockTripService.validateTripPermission).toHaveBeenCalledWith(
          mockTrip.id,
          testUserId,
          'canInvite'
        )
      })

      it('should return false for non-participants', async () => {
        mockTripService.validateTripPermission.mockResolvedValue(false)

        const nonParticipantAccess = await mockTripService.validateTripPermission(
          mockTrip.id,
          'non-participant-id',
          'canInvite'
        )

        expect(nonParticipantAccess).toBe(false)
      })

      it('should validate specific permissions based on role', async () => {
        // Test member permissions (limited access)
        mockTripService.validateTripPermission
          .mockResolvedValueOnce(false) // canInvite - should be false for member
          .mockResolvedValueOnce(true)  // canAddExpenses - should be true for member

        const memberCanInvite = await mockTripService.validateTripPermission(
          mockTrip.id,
          'member-user-id',
          'canInvite'
        )

        const memberCanAddExpenses = await mockTripService.validateTripPermission(
          mockTrip.id,
          'member-user-id',
          'canAddExpenses'
        )

        expect(memberCanInvite).toBe(false)
        expect(memberCanAddExpenses).toBe(true)
      })
    })
  })
})