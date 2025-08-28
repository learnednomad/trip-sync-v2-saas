/**
 * Data Transformers - Trip Sync v2
 * Utilities for transforming data between database (snake_case) and API/frontend (camelCase)
 */

/**
 * Convert snake_case to camelCase
 */
export function toCamelCase(str: string): string {
  return str.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase())
}

/**
 * Convert camelCase to snake_case
 */
export function toSnakeCase(str: string): string {
  return str.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`)
}

/**
 * Transform object keys from snake_case to camelCase
 */
export function transformToCamelCase<T extends Record<string, any>>(obj: T): any {
  if (obj === null || obj === undefined) {
    return obj
  }

  if (Array.isArray(obj)) {
    return obj.map(item => transformToCamelCase(item))
  }

  if (typeof obj === 'object' && obj.constructor === Object) {
    const transformed: Record<string, any> = {}
    
    for (const [key, value] of Object.entries(obj)) {
      const camelKey = toCamelCase(key)
      transformed[camelKey] = transformToCamelCase(value)
    }
    
    return transformed
  }

  return obj
}

/**
 * Transform object keys from camelCase to snake_case
 */
export function transformToSnakeCase<T extends Record<string, any>>(obj: T): any {
  if (obj === null || obj === undefined) {
    return obj
  }

  if (Array.isArray(obj)) {
    return obj.map(item => transformToSnakeCase(item))
  }

  if (typeof obj === 'object' && obj.constructor === Object) {
    const transformed: Record<string, any> = {}
    
    for (const [key, value] of Object.entries(obj)) {
      const snakeKey = toSnakeCase(key)
      transformed[snakeKey] = transformToSnakeCase(value)
    }
    
    return transformed
  }

  return obj
}

/**
 * Transform Flight data from database to API format
 */
export function transformFlightToApi(flight: any) {
  if (!flight) return null

  return {
    id: flight.id,
    tripId: flight.trip_id || flight.tripId,
    airline: flight.airline,
    flightNumber: flight.flight_number || flight.flightNumber,
    confirmationNumber: flight.confirmation_number || flight.confirmationNumber,
    departureAirport: flight.departure_airport || flight.departureAirport,
    arrivalAirport: flight.arrival_airport || flight.arrivalAirport,
    departureTime: flight.departure_time || flight.departureTime,
    arrivalTime: flight.arrival_time || flight.arrivalTime,
    departureTerminal: flight.departure_terminal || flight.departureTerminal,
    arrivalTerminal: flight.arrival_terminal || flight.arrivalTerminal,
    departureGate: flight.departure_gate || flight.departureGate,
    arrivalGate: flight.arrival_gate || flight.arrivalGate,
    seatNumber: flight.seat_number || flight.seatNumber,
    ticketNumber: flight.ticket_number || flight.ticketNumber,
    status: flight.status,
    boardingPassUrl: flight.boarding_pass_url || flight.boardingPassUrl,
    ticketUrl: flight.ticket_url || flight.ticketUrl,
    cost: flight.cost ? parseFloat(flight.cost.toString()) : null,
    currency: flight.currency,
    additionalInfo: flight.additional_info || flight.additionalInfo,
    createdAt: flight.created_at || flight.createdAt,
    updatedAt: flight.updated_at || flight.updatedAt,
    version: flight.version,
    trip: flight.trip ? {
      id: flight.trip.id,
      name: flight.trip.name,
      destination: flight.trip.destination
    } : undefined
  }
}

/**
 * Transform Transportation data from database to API format
 */
export function transformTransportationToApi(transportation: any) {
  if (!transportation) return null

  return {
    id: transportation.id,
    tripId: transportation.trip_id || transportation.tripId,
    type: transportation.type,
    provider: transportation.provider,
    serviceName: transportation.service_name || transportation.serviceName,
    confirmationNumber: transportation.confirmation_number || transportation.confirmationNumber,
    departureLocation: transportation.departure_location || transportation.departureLocation,
    arrivalLocation: transportation.arrival_location || transportation.arrivalLocation,
    departureAddress: transportation.departure_address || transportation.departureAddress,
    arrivalAddress: transportation.arrival_address || transportation.arrivalAddress,
    departureTime: transportation.departure_time || transportation.departureTime,
    arrivalTime: transportation.arrival_time || transportation.arrivalTime,
    duration: transportation.duration,
    cost: transportation.cost ? parseFloat(transportation.cost.toString()) : null,
    currency: transportation.currency,
    status: transportation.status,
    ticketUrl: transportation.ticket_url || transportation.ticketUrl,
    vehicleInfo: transportation.vehicle_info || transportation.vehicleInfo,
    driverInfo: transportation.driver_info || transportation.driverInfo,
    notes: transportation.notes,
    createdAt: transportation.created_at || transportation.createdAt,
    updatedAt: transportation.updated_at || transportation.updatedAt,
    version: transportation.version,
    trip: transportation.trip ? {
      id: transportation.trip.id,
      name: transportation.trip.name,
      destination: transportation.trip.destination
    } : undefined
  }
}

/**
 * Transform Accommodation data from database to API format
 */
export function transformAccommodationToApi(accommodation: any) {
  if (!accommodation) return null

  return {
    id: accommodation.id,
    tripId: accommodation.trip_id || accommodation.tripId,
    name: accommodation.name,
    type: accommodation.type,
    confirmationNumber: accommodation.confirmation_number || accommodation.confirmationNumber,
    address: accommodation.address,
    city: accommodation.city,
    country: accommodation.country,
    locationLat: accommodation.location_lat || accommodation.locationLat,
    locationLng: accommodation.location_lng || accommodation.locationLng,
    checkInDate: accommodation.check_in_date || accommodation.checkInDate,
    checkOutDate: accommodation.check_out_date || accommodation.checkOutDate,
    checkInTime: accommodation.check_in_time || accommodation.checkInTime,
    checkOutTime: accommodation.check_out_time || accommodation.checkOutTime,
    roomType: accommodation.room_type || accommodation.roomType,
    roomNumber: accommodation.room_number || accommodation.roomNumber,
    guestCount: accommodation.guest_count || accommodation.guestCount,
    costPerNight: accommodation.cost_per_night ? parseFloat(accommodation.cost_per_night.toString()) : null,
    totalCost: accommodation.total_cost ? parseFloat(accommodation.total_cost.toString()) : null,
    currency: accommodation.currency,
    contactPhone: accommodation.contact_phone || accommodation.contactPhone,
    contactEmail: accommodation.contact_email || accommodation.contactEmail,
    bookingUrl: accommodation.booking_url || accommodation.bookingUrl,
    status: accommodation.status,
    amenities: accommodation.amenities,
    specialRequests: accommodation.special_requests || accommodation.specialRequests,
    rating: accommodation.rating,
    cancellationPolicy: accommodation.cancellation_policy || accommodation.cancellationPolicy,
    notes: accommodation.notes,
    createdAt: accommodation.created_at || accommodation.createdAt,
    updatedAt: accommodation.updated_at || accommodation.updatedAt,
    version: accommodation.version,
    trip: accommodation.trip ? {
      id: accommodation.trip.id,
      name: accommodation.trip.name,
      destination: accommodation.trip.destination
    } : undefined
  }
}

/**
 * Transform array of flights to API format
 */
export function transformFlightsToApi(flights: any[]) {
  return flights.map(transformFlightToApi)
}

/**
 * Transform array of transportation to API format
 */
export function transformTransportationListToApi(transportationList: any[]) {
  return transportationList.map(transformTransportationToApi)
}

/**
 * Transform array of accommodations to API format
 */
export function transformAccommodationsToApi(accommodations: any[]) {
  return accommodations.map(transformAccommodationToApi)
}

/**
 * Clean undefined values from object (useful before database operations)
 */
export function cleanUndefined<T extends Record<string, any>>(obj: T): Partial<T> {
  const cleaned: Partial<T> = {}
  
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      cleaned[key as keyof T] = value
    }
  }
  
  return cleaned
}