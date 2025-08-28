/**
 * Accommodation Service - Trip Sync v2
 * Business logic for accommodation management operations
 */

import { PrismaClient, Accommodation, AccommodationType, AccommodationStatus } from '@prisma/client'
import { DatabaseError, NotFoundError, ValidationError } from '@/utils/responses'

const prisma = new PrismaClient()

interface CreateAccommodationData {
  tripId: string
  name: string
  type: AccommodationType
  confirmationNumber?: string
  address?: string
  city?: string
  country?: string
  locationLat?: number
  locationLng?: number
  checkInDate: string
  checkOutDate: string
  checkInTime?: string
  checkOutTime?: string
  roomType?: string
  guestCount?: number
  costPerNight?: number
  totalCost?: number
  currency?: string
  contactPhone?: string
  contactEmail?: string
  bookingUrl?: string
  amenities?: string[]
  specialRequests?: string
  rating?: number
  notes?: string
}

interface UpdateAccommodationData extends Partial<CreateAccommodationData> {
  status?: AccommodationStatus
}

interface AccommodationListOptions {
  tripId: string
  type?: AccommodationType
  status?: AccommodationStatus
  city?: string
  country?: string
  dateFrom?: string
  dateTo?: string
  minRating?: number
  page?: number
  limit?: number
}

class AccommodationService {
  /**
   * Create a new accommodation
   */
  async createAccommodation(data: CreateAccommodationData): Promise<Accommodation> {
    try {
      // Verify trip exists and user has access
      const trip = await prisma.trip.findUnique({
        where: { id: data.tripId },
        select: { id: true }
      })

      if (!trip) {
        throw new NotFoundError('Trip not found')
      }

      const accommodation = await prisma.accommodation.create({
        data: {
          tripId: data.tripId,
          name: data.name,
          type: data.type,
          confirmationNumber: data.confirmationNumber,
          address: data.address,
          city: data.city,
          country: data.country,
          locationLat: data.locationLat,
          locationLng: data.locationLng,
          checkInDate: new Date(data.checkInDate),
          checkOutDate: new Date(data.checkOutDate),
          checkInTime: data.checkInTime || '15:00',
          checkOutTime: data.checkOutTime || '11:00',
          roomType: data.roomType,
          guestCount: data.guestCount || 1,
          costPerNight: data.costPerNight,
          totalCost: data.totalCost,
          currency: data.currency || 'USD',
          contactPhone: data.contactPhone,
          contactEmail: data.contactEmail,
          bookingUrl: data.bookingUrl,
          amenities: data.amenities || [],
          specialRequests: data.specialRequests,
          rating: data.rating,
          notes: data.notes,
          status: 'BOOKED'
        }
      })

      return accommodation
    } catch (error) {
      if (error instanceof NotFoundError || error instanceof ValidationError) {
        throw error
      }
      throw new DatabaseError('Failed to create accommodation', { originalError: error })
    }
  }

  /**
   * Get accommodation by ID
   */
  async getAccommodationById(id: string): Promise<Accommodation | null> {
    try {
      const accommodation = await prisma.accommodation.findFirst({
        where: {
          id,
          deletedAt: null
        },
        include: {
          trip: {
            select: {
              id: true,
              name: true,
              destination: true
            }
          }
        }
      })

      return accommodation
    } catch (error) {
      throw new DatabaseError('Failed to retrieve accommodation', { originalError: error })
    }
  }

  /**
   * Get accommodations for a trip with filtering and pagination
   */
  async getAccommodationList(options: AccommodationListOptions): Promise<{ accommodations: Accommodation[], total: number }> {
    try {
      const {
        tripId,
        type,
        status,
        city,
        country,
        dateFrom,
        dateTo,
        minRating,
        page = 1,
        limit = 20
      } = options

      const skip = (page - 1) * limit

      const where: any = {
        tripId,
        deletedAt: null
      }

      if (type) {
        where.type = type
      }

      if (status) {
        where.status = status
      }

      if (city) {
        where.city = {
          contains: city,
          mode: 'insensitive'
        }
      }

      if (country) {
        where.country = {
          contains: country,
          mode: 'insensitive'
        }
      }

      if (minRating) {
        where.rating = {
          gte: minRating
        }
      }

      if (dateFrom || dateTo) {
        where.checkInDate = {}
        if (dateFrom) {
          where.checkInDate.gte = new Date(dateFrom)
        }
        if (dateTo) {
          where.checkInDate.lte = new Date(dateTo)
        }
      }

      const [accommodations, total] = await Promise.all([
        prisma.accommodation.findMany({
          where,
          skip,
          take: limit,
          orderBy: { checkInDate: 'asc' },
          include: {
            trip: {
              select: {
                id: true,
                name: true,
                destination: true
              }
            }
          }
        }),
        prisma.accommodation.count({ where })
      ])

      return { accommodations, total }
    } catch (error) {
      throw new DatabaseError('Failed to retrieve accommodations', { originalError: error })
    }
  }

  /**
   * Update accommodation
   */
  async updateAccommodation(id: string, data: UpdateAccommodationData): Promise<Accommodation> {
    try {
      // Check if accommodation exists
      const existingAccommodation = await prisma.accommodation.findFirst({
        where: { id, deletedAt: null }
      })

      if (!existingAccommodation) {
        throw new NotFoundError('Accommodation not found')
      }

      const updateData: any = { ...data }

      // Convert dates if provided
      if (data.checkInDate) {
        updateData.checkInDate = new Date(data.checkInDate)
      }
      if (data.checkOutDate) {
        updateData.checkOutDate = new Date(data.checkOutDate)
      }

      const accommodation = await prisma.accommodation.update({
        where: { id },
        data: {
          ...updateData,
          version: existingAccommodation.version + 1
        },
        include: {
          trip: {
            select: {
              id: true,
              name: true,
              destination: true
            }
          }
        }
      })

      return accommodation
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error
      }
      throw new DatabaseError('Failed to update accommodation', { originalError: error })
    }
  }

  /**
   * Delete accommodation (soft delete)
   */
  async deleteAccommodation(id: string): Promise<boolean> {
    try {
      const existingAccommodation = await prisma.accommodation.findFirst({
        where: { id, deletedAt: null }
      })

      if (!existingAccommodation) {
        throw new NotFoundError('Accommodation not found')
      }

      await prisma.accommodation.update({
        where: { id },
        data: {
          deletedAt: new Date(),
          version: existingAccommodation.version + 1
        }
      })

      return true
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error
      }
      throw new DatabaseError('Failed to delete accommodation', { originalError: error })
    }
  }

  /**
   * Get accommodations by trip ID (for trip details)
   */
  async getAccommodationsByTripId(tripId: string): Promise<Accommodation[]> {
    try {
      const accommodations = await prisma.accommodation.findMany({
        where: {
          tripId,
          deletedAt: null
        },
        orderBy: { checkInDate: 'asc' }
      })

      return accommodations
    } catch (error) {
      throw new DatabaseError('Failed to retrieve trip accommodations', { originalError: error })
    }
  }
}

export const accommodationService = new AccommodationService()
export { AccommodationService }
export type { CreateAccommodationData, UpdateAccommodationData, AccommodationListOptions }