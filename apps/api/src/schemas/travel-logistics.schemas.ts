/**
 * Travel Logistics Validation Schemas - Trip Sync v2
 * Zod schemas for Flight, Transportation, and Accommodation endpoints
 */

import { z } from 'zod'

// ============================================
// FLIGHT SCHEMAS
// ============================================

export const flightStatusSchema = z.enum([
  'SCHEDULED', 'DELAYED', 'CANCELLED', 'BOARDING', 'DEPARTED', 'ARRIVED', 'DIVERTED'
])

export const createFlightSchema = z.object({
  tripId: z.string().uuid(),
  airline: z.string().optional(),
  flightNumber: z.string().optional(),
  confirmationNumber: z.string().optional(),
  departureAirport: z.string().min(3).max(4), // IATA codes
  arrivalAirport: z.string().min(3).max(4),
  departureTime: z.string().datetime(),
  arrivalTime: z.string().datetime(),
  departureTerminal: z.string().optional(),
  arrivalTerminal: z.string().optional(),
  seatNumber: z.string().optional(),
  cost: z.number().positive().optional(),
  currency: z.string().length(3).default('USD'),
  additionalInfo: z.record(z.any()).optional()
}).refine(data => new Date(data.departureTime) < new Date(data.arrivalTime), {
  message: "Departure time must be before arrival time",
  path: ["arrivalTime"]
})

export const updateFlightSchema = z.object({
  id: z.string().uuid(),
  flightNumber: z.string().min(1).optional(),
  airline: z.string().min(1).optional(),
  departureAirport: z.string().length(3).optional(),
  arrivalAirport: z.string().length(3).optional(),
  departureTime: z.string().datetime().optional(),
  arrivalTime: z.string().datetime().optional(),
  seatNumber: z.string().optional(),
  ticketNumber: z.string().optional(),
  status: flightStatusSchema.optional(),
  boardingPassUrl: z.string().url().optional(),
  ticketUrl: z.string().url().optional(),
  cost: z.number().positive().optional(),
  currency: z.string().length(3).default("USD").optional(),
  additionalInfo: z.record(z.any()).optional()
})

export const flightListQuerySchema = z.object({
  tripId: z.string().uuid(),
  status: flightStatusSchema.optional(),
  departureAirport: z.string().optional(),
  arrivalAirport: z.string().optional(),
  dateFrom: z.string().datetime().optional(),
  dateTo: z.string().datetime().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20)
})

export const flightIdSchema = z.object({
  id: z.string().uuid()
})

// ============================================
// TRANSPORTATION SCHEMAS
// ============================================

export const transportationTypeSchema = z.enum([
  'BUS', 'TRAIN', 'CAR_RENTAL', 'TAXI', 'RIDESHARE', 'METRO', 'FERRY', 'WALKING', 'CYCLING', 'OTHER'
])

export const transportationStatusSchema = z.enum([
  'BOOKED', 'CONFIRMED', 'IN_TRANSIT', 'COMPLETED', 'CANCELLED', 'REFUNDED'
])

export const createTransportationSchema = z.object({
  tripId: z.string().uuid(),
  type: transportationTypeSchema,
  provider: z.string().optional(),
  serviceName: z.string().optional(),
  confirmationNumber: z.string().optional(),
  departureLocation: z.string().min(1),
  arrivalLocation: z.string().min(1),
  departureAddress: z.string().optional(),
  arrivalAddress: z.string().optional(),
  departureTime: z.string().datetime().optional(),
  arrivalTime: z.string().datetime().optional(),
  duration: z.number().int().positive().optional(), // minutes
  cost: z.number().positive().optional(),
  currency: z.string().length(3).default('USD'),
  notes: z.string().optional(),
  vehicleInfo: z.record(z.any()).optional(),
  driverInfo: z.record(z.any()).optional()
}).refine(data => {
  if (data.departureTime && data.arrivalTime) {
    return new Date(data.departureTime) < new Date(data.arrivalTime)
  }
  return true
}, {
  message: "Departure time must be before arrival time",
  path: ["arrivalTime"]
})

export const updateTransportationSchema = z.object({
  id: z.string().uuid(),
  type: transportationTypeSchema.optional(),
  provider: z.string().optional(),
  serviceName: z.string().optional(),
  confirmationNumber: z.string().optional(),
  departureLocation: z.string().min(1).optional(),
  arrivalLocation: z.string().min(1).optional(),
  departureAddress: z.string().optional(),
  arrivalAddress: z.string().optional(),
  departureTime: z.string().datetime().optional(),
  arrivalTime: z.string().datetime().optional(),
  duration: z.number().int().positive().optional(),
  cost: z.number().positive().optional(),
  currency: z.string().length(3).default('USD').optional(),
  notes: z.string().optional(),
  vehicleInfo: z.record(z.any()).optional(),
  driverInfo: z.record(z.any()).optional(),
  status: transportationStatusSchema.optional()
})

export const transportationListQuerySchema = z.object({
  tripId: z.string().uuid(),
  type: transportationTypeSchema.optional(),
  status: transportationStatusSchema.optional(),
  provider: z.string().optional(),
  dateFrom: z.string().datetime().optional(),
  dateTo: z.string().datetime().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20)
})

export const transportationIdSchema = z.object({
  id: z.string().uuid()
})

// ============================================
// ACCOMMODATION SCHEMAS
// ============================================

export const accommodationTypeSchema = z.enum([
  'HOTEL', 'MOTEL', 'RESORT', 'AIRBNB', 'HOSTEL', 'GUESTHOUSE', 'APARTMENT', 'VILLA', 'CAMPING', 'OTHER'
])

export const accommodationStatusSchema = z.enum([
  'BOOKED', 'CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED', 'REFUNDED'
])

export const createAccommodationSchema = z.object({
  tripId: z.string().uuid(),
  name: z.string().min(1),
  type: accommodationTypeSchema,
  confirmationNumber: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  country: z.string().optional(),
  locationLat: z.number().min(-90).max(90).optional(),
  locationLng: z.number().min(-180).max(180).optional(),
  checkInDate: z.string().datetime(),
  checkOutDate: z.string().datetime(),
  checkInTime: z.string().optional(),
  checkOutTime: z.string().optional(),
  roomType: z.string().optional(),
  guestCount: z.number().int().positive().optional(),
  costPerNight: z.number().positive().optional(),
  totalCost: z.number().positive().optional(),
  currency: z.string().length(3).default('USD'),
  contactPhone: z.string().optional(),
  contactEmail: z.string().email().optional(),
  bookingUrl: z.string().url().optional(),
  amenities: z.array(z.string()).optional(),
  specialRequests: z.string().optional(),
  rating: z.number().min(1).max(5).optional(),
  notes: z.string().optional()
}).refine(data => new Date(data.checkInDate) < new Date(data.checkOutDate), {
  message: "Check-in date must be before check-out date",
  path: ["checkOutDate"]
})

export const updateAccommodationSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).optional(),
  type: accommodationTypeSchema.optional(),
  confirmationNumber: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  country: z.string().optional(),
  locationLat: z.number().optional(),
  locationLng: z.number().optional(),
  checkInDate: z.string().datetime().optional(),
  checkOutDate: z.string().datetime().optional(),
  checkInTime: z.string().optional(),
  checkOutTime: z.string().optional(),
  roomType: z.string().optional(),
  guestCount: z.number().int().positive().optional(),
  costPerNight: z.number().positive().optional(),
  totalCost: z.number().positive().optional(),
  currency: z.string().length(3).default('USD').optional(),
  contactPhone: z.string().optional(),
  contactEmail: z.string().email().optional(),
  bookingUrl: z.string().url().optional(),
  amenities: z.array(z.string()).optional(),
  specialRequests: z.string().optional(),
  status: accommodationStatusSchema.optional()
})

export const accommodationListQuerySchema = z.object({
  tripId: z.string().uuid(),
  type: accommodationTypeSchema.optional(),
  status: accommodationStatusSchema.optional(),
  city: z.string().optional(),
  country: z.string().optional(),
  dateFrom: z.string().datetime().optional(),
  dateTo: z.string().datetime().optional(),
  minRating: z.coerce.number().min(1).max(5).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20)
})

export const accommodationIdSchema = z.object({
  id: z.string().uuid()
})

// ============================================
// SHARED SCHEMAS
// ============================================

export const tripIdSchema = z.object({
  tripId: z.string().uuid()
})