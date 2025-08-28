/**
 * Flight Service - Trip Sync v2
 * Business logic for flight management operations
 */

import { PrismaClient, Flight, FlightStatus } from '@prisma/client'
import { DatabaseError, NotFoundError, ValidationError } from '@/utils/responses'
import { transformFlightToApi, transformFlightsToApi } from '@trip-sync/database/dist/utils/transformers'

const prisma = new PrismaClient()

interface CreateFlightData {
  tripId: string
  airline?: string
  flightNumber?: string
  confirmationNumber?: string
  departureAirport: string
  arrivalAirport: string
  departureTime: string
  arrivalTime: string
  departureTerminal?: string
  arrivalTerminal?: string
  seatNumber?: string
  cost?: number
  currency?: string
  additionalInfo?: Record<string, any>
}

interface UpdateFlightData extends Partial<CreateFlightData> {
  status?: FlightStatus
}

interface FlightListOptions {
  tripId: string
  status?: FlightStatus
  departureAirport?: string
  arrivalAirport?: string
  dateFrom?: string
  dateTo?: string
  page?: number
  limit?: number
}

class FlightService {
  /**
   * Create a new flight
   */
  async createFlight(data: CreateFlightData): Promise<Flight> {
    try {
      // Verify trip exists and user has access
      const trip = await prisma.trip.findUnique({
        where: { id: data.tripId },
        select: { id: true }
      })

      if (!trip) {
        throw new NotFoundError('Trip not found')
      }

      const flight = await prisma.flight.create({
        data: {
          tripId: data.tripId,
          airline: data.airline,
          flightNumber: data.flightNumber,
          confirmationNumber: data.confirmationNumber,
          departureAirport: data.departureAirport.toUpperCase(),
          arrivalAirport: data.arrivalAirport.toUpperCase(),
          departureTime: new Date(data.departureTime),
          arrivalTime: new Date(data.arrivalTime),
          departureTerminal: data.departureTerminal,
          arrivalTerminal: data.arrivalTerminal,
          seatNumber: data.seatNumber,
          cost: data.cost,
          currency: data.currency || 'USD',
          additionalInfo: data.additionalInfo || {},
          status: 'SCHEDULED'
        }
      })

      return flight
    } catch (error) {
      if (error instanceof NotFoundError || error instanceof ValidationError) {
        throw error
      }
      throw new DatabaseError('Failed to create flight', { originalError: error })
    }
  }

  /**
   * Get flight by ID
   */
  async getFlightById(id: string): Promise<Flight | null> {
    try {
      const flight = await prisma.flight.findFirst({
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

      return flight
    } catch (error) {
      throw new DatabaseError('Failed to retrieve flight', { originalError: error })
    }
  }

  /**
   * Get flights for a trip with filtering and pagination
   */
  async getFlightsList(options: FlightListOptions): Promise<{ flights: Flight[], total: number }> {
    try {
      const {
        tripId,
        status,
        departureAirport,
        arrivalAirport,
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

      if (status) {
        where.status = status
      }

      if (departureAirport) {
        where.departureAirport = departureAirport.toUpperCase()
      }

      if (arrivalAirport) {
        where.arrivalAirport = arrivalAirport.toUpperCase()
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

      const [flights, total] = await Promise.all([
        prisma.flight.findMany({
          where,
          skip,
          take: limit,
          orderBy: { departureTime: 'asc' },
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
        prisma.flight.count({ where })
      ])

      return { flights, total }
    } catch (error) {
      throw new DatabaseError('Failed to retrieve flights', { originalError: error })
    }
  }

  /**
   * Update flight
   */
  async updateFlight(id: string, data: UpdateFlightData): Promise<Flight> {
    try {
      // Check if flight exists
      const existingFlight = await prisma.flight.findFirst({
        where: { id, deletedAt: null }
      })

      if (!existingFlight) {
        throw new NotFoundError('Flight not found')
      }

      const updateData: any = { ...data }

      // Convert dates if provided
      if (data.departureTime) {
        updateData.departureTime = new Date(data.departureTime)
      }
      if (data.arrivalTime) {
        updateData.arrivalTime = new Date(data.arrivalTime)
      }

      // Normalize airport codes
      if (data.departureAirport) {
        updateData.departureAirport = data.departureAirport.toUpperCase()
      }
      if (data.arrivalAirport) {
        updateData.arrivalAirport = data.arrivalAirport.toUpperCase()
      }

      const flight = await prisma.flight.update({
        where: { id },
        data: {
          ...updateData,
          version: existingFlight.version + 1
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

      return flight
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error
      }
      throw new DatabaseError('Failed to update flight', { originalError: error })
    }
  }

  /**
   * Delete flight (soft delete)
   */
  async deleteFlight(id: string): Promise<boolean> {
    try {
      const existingFlight = await prisma.flight.findFirst({
        where: { id, deletedAt: null }
      })

      if (!existingFlight) {
        throw new NotFoundError('Flight not found')
      }

      await prisma.flight.update({
        where: { id },
        data: {
          deletedAt: new Date(),
          version: existingFlight.version + 1
        }
      })

      return true
    } catch (error) {
      if (error instanceof NotFoundError) {
        throw error
      }
      throw new DatabaseError('Failed to delete flight', { originalError: error })
    }
  }

  /**
   * Get flights by trip ID (for trip details)
   */
  async getFlightsByTripId(tripId: string): Promise<Flight[]> {
    try {
      const flights = await prisma.flight.findMany({
        where: {
          tripId,
          deletedAt: null
        },
        orderBy: { departureTime: 'asc' }
      })

      return flights
    } catch (error) {
      throw new DatabaseError('Failed to retrieve trip flights', { originalError: error })
    }
  }
}

export const flightService = new FlightService()
export { FlightService }
export type { CreateFlightData, UpdateFlightData, FlightListOptions }