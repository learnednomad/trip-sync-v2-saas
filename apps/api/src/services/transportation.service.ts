/**
 * Transportation Service - Trip Sync v2
 * Business logic for transportation management operations
 */

import { PrismaClient, Transportation, TransportationType, TransportationStatus } from '@prisma/client'
import { DatabaseError, NotFoundError, ValidationError } from '@/utils/responses'

const prisma = new PrismaClient()

interface CreateTransportationData {
  tripId: string
  type: TransportationType
  provider?: string
  serviceName?: string
  confirmationNumber?: string
  departureLocation: string
  arrivalLocation: string
  departureAddress?: string
  arrivalAddress?: string
  departureTime?: string
  arrivalTime?: string
  duration?: number
  cost?: number
  currency?: string
  notes?: string
  vehicleInfo?: Record<string, any>
  driverInfo?: Record<string, any>
}

interface UpdateTransportationData extends Partial<CreateTransportationData> {
  status?: TransportationStatus
}

interface TransportationListOptions {
  tripId: string
  type?: TransportationType
  status?: TransportationStatus
  provider?: string
  dateFrom?: string
  dateTo?: string
  page?: number
  limit?: number
}

class TransportationService {
  /**
   * Create a new transportation
   */
  async createTransportation(data: CreateTransportationData): Promise<Transportation> {
    try {
      // Verify trip exists and user has access
      const trip = await prisma.trip.findUnique({
        where: { id: data.tripId },
        select: { id: true }
      })

      if (!trip) {
        throw new NotFoundError('Trip not found')
      }

      const transportation = await prisma.transportation.create({
        data: {
          tripId: data.tripId,
          type: data.type,
          provider: data.provider,
          serviceName: data.serviceName,
          confirmationNumber: data.confirmationNumber,
          departureLocation: data.departureLocation,
          arrivalLocation: data.arrivalLocation,
          departureAddress: data.departureAddress,
          arrivalAddress: data.arrivalAddress,
          departureTime: data.departureTime ? new Date(data.departureTime) : null,
          arrivalTime: data.arrivalTime ? new Date(data.arrivalTime) : null,
          duration: data.duration,
          cost: data.cost,
          currency: data.currency || 'USD',
          notes: data.notes,
          vehicleInfo: data.vehicleInfo || {},
          driverInfo: data.driverInfo || {},
          status: 'BOOKED'
        }
      })

      return transportation
    } catch (error) {
      if (error instanceof NotFoundError || error instanceof ValidationError) {
        throw error
      }
      throw new DatabaseError('Failed to create transportation', { originalError: error })
    }
  }

  /**
   * Get transportation by ID
   */
  async getTransportationById(id: string): Promise<Transportation | null> {
    try {
      const transportation = await prisma.transportation.findFirst({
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

      return transportation
    } catch (error) {
      throw new DatabaseError('Failed to retrieve transportation', { originalError: error })
    }
  }

  /**
   * Get transportation for a trip with filtering and pagination
   */
  async getTransportationList(options: TransportationListOptions): Promise<{ transportation: Transportation[], total: number }> {
    try {
      const {
        tripId,
        type,
        status,
        provider,
        dateFrom,
        dateTo,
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

      if (provider) {
        where.provider = {
          contains: provider,
          mode: 'insensitive'
        }
      }

      if (dateFrom || dateTo) {
        where.departureTime = {}
        if (dateFrom) {
          where.departureTime.gte = new Date(dateFrom)
        }
        if (dateTo) {
          where.departureTime.lte = new Date(dateTo)
        }
      }

      const [transportation, total] = await Promise.all([
        prisma.transportation.findMany({
          where,
          skip,
          take: limit,
          orderBy: [
            { departureTime: 'asc' },
            { createdAt: 'asc' }
          ],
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
        prisma.transportation.count({ where })
      ])

      return { transportation, total }
    } catch (error) {
      throw new DatabaseError('Failed to retrieve transportation', { originalError: error })
    }
  }

  /**
   * Update transportation
   */
  async updateTransportation(id: string, data: UpdateTransportationData): Promise<Transportation> {
    try {
      // Check if transportation exists
      const existingTransportation = await prisma.transportation.findFirst({
        where: { id, deletedAt: null }
      })

      if (!existingTransportation) {
        throw new NotFoundError('Transportation not found')
      }

      const updateData: any = { ...data }

      // Convert dates if provided
      if (data.departureTime) {
        updateData.departureTime = new Date(data.departureTime)
      }
      if (data.arrivalTime) {
        updateData.arrivalTime = new Date(data.arrivalTime)
      }

      const transportation = await prisma.transportation.update({
        where: { id },
        data: {
          ...updateData,
          version: existingTransportation.version + 1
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

      return transportation
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error
      }
      throw new DatabaseError('Failed to update transportation', { originalError: error })
    }
  }

  /**
   * Delete transportation (soft delete)
   */
  async deleteTransportation(id: string): Promise<boolean> {
    try {
      const existingTransportation = await prisma.transportation.findFirst({
        where: { id, deletedAt: null }
      })

      if (!existingTransportation) {
        throw new NotFoundError('Transportation not found')
      }

      await prisma.transportation.update({
        where: { id },
        data: {
          deletedAt: new Date(),
          version: existingTransportation.version + 1
        }
      })

      return true
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error
      }
      throw new DatabaseError('Failed to delete transportation', { originalError: error })
    }
  }

  /**
   * Get transportation by trip ID (for trip details)
   */
  async getTransportationByTripId(tripId: string): Promise<Transportation[]> {
    try {
      const transportation = await prisma.transportation.findMany({
        where: {
          tripId,
          deletedAt: null
        },
        orderBy: [
          { departureTime: 'asc' },
          { createdAt: 'asc' }
        ]
      })

      return transportation
    } catch (error) {
      throw new DatabaseError('Failed to retrieve trip transportation', { originalError: error })
    }
  }
}

export const transportationService = new TransportationService()
export { TransportationService }
export type { CreateTransportationData, UpdateTransportationData, TransportationListOptions }