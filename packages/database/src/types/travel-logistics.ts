/**
 * Travel Logistics Types - Trip Sync v2
 * Generated TypeScript types for Flight, Transportation, and Accommodation management
 */

// Core types directly defined to avoid circular imports
export interface Flight {
  id: string
  tripId: string
  airline?: string
  flightNumber?: string
  confirmationNumber?: string
  departureAirport: string
  arrivalAirport: string
  departureTime: Date
  arrivalTime: Date
  departureTerminal?: string
  arrivalTerminal?: string
  seatNumber?: string
  cost?: number
  currency: string
  status: FlightStatus
  ticketUrl?: string
  boardingPassUrl?: string
  additionalInfo?: any
  createdAt: Date
  updatedAt: Date
  version: number
}

export interface Transportation {
  id: string
  tripId: string
  type: TransportationType
  provider?: string
  serviceName?: string
  confirmationNumber?: string
  departureLocation: string
  arrivalLocation: string
  departureAddress?: string
  arrivalAddress?: string
  departureTime?: Date
  arrivalTime?: Date
  duration?: number
  cost?: number
  currency: string
  status: TransportationStatus
  ticketUrl?: string
  vehicleInfo?: any
  driverInfo?: any
  notes?: string
  createdAt: Date
  updatedAt: Date
  version: number
}

export interface Accommodation {
  id: string
  tripId: string
  name: string
  type: AccommodationType
  confirmationNumber?: string
  address?: string
  city?: string
  country?: string
  locationLat?: number
  locationLng?: number
  checkInDate: Date
  checkOutDate: Date
  checkInTime?: string
  checkOutTime?: string
  roomType?: string
  roomNumber?: string
  guestCount?: number
  costPerNight?: number
  totalCost?: number
  currency: string
  contactPhone?: string
  contactEmail?: string
  bookingUrl?: string
  status: AccommodationStatus
  amenities?: string[]
  specialRequests?: string
  rating?: number
  cancellationPolicy?: string
  notes?: string
  createdAt: Date
  updatedAt: Date
  version: number
}

export type FlightStatus = 'SCHEDULED' | 'DELAYED' | 'CANCELLED' | 'BOARDING' | 'DEPARTED' | 'ARRIVED' | 'DIVERTED'
export type TransportationType = 'BUS' | 'TRAIN' | 'CAR_RENTAL' | 'TAXI' | 'RIDESHARE' | 'METRO' | 'FERRY' | 'WALKING' | 'CYCLING' | 'OTHER'
export type TransportationStatus = 'BOOKED' | 'CONFIRMED' | 'IN_TRANSIT' | 'COMPLETED' | 'CANCELLED' | 'REFUNDED'
export type AccommodationType = 'HOTEL' | 'MOTEL' | 'RESORT' | 'AIRBNB' | 'HOSTEL' | 'GUESTHOUSE' | 'APARTMENT' | 'VILLA' | 'CAMPING' | 'OTHER'
export type AccommodationStatus = 'BOOKED' | 'CONFIRMED' | 'CHECKED_IN' | 'CHECKED_OUT' | 'CANCELLED' | 'REFUNDED'

// Enhanced types for frontend usage
export interface FlightWithTrip extends Flight {
  trip?: {
    id: string;
    name: string;
    destination: string;
  };
}

export interface TransportationWithTrip extends Transportation {
  trip?: {
    id: string;
    name: string;
    destination: string;
  };
}

export interface AccommodationWithTrip extends Accommodation {
  trip?: {
    id: string;
    name: string;
    destination: string;
  };
}

// Input types for creating/updating
export interface CreateFlightInput {
  tripId: string;
  airline?: string;
  flightNumber?: string;
  confirmationNumber?: string;
  departureAirport: string;
  arrivalAirport: string;
  departureTime: Date;
  arrivalTime: Date;
  departureTerminal?: string;
  arrivalTerminal?: string;
  seatNumber?: string;
  cost?: number;
  currency?: string;
  additionalInfo?: Record<string, any>;
}

export interface CreateTransportationInput {
  tripId: string;
  type: TransportationType;
  provider?: string;
  serviceName?: string;
  confirmationNumber?: string;
  departureLocation: string;
  arrivalLocation: string;
  departureAddress?: string;
  arrivalAddress?: string;
  departureTime?: Date;
  arrivalTime?: Date;
  duration?: number; // minutes
  cost?: number;
  currency?: string;
  notes?: string;
  vehicleInfo?: Record<string, any>;
  driverInfo?: Record<string, any>;
}

export interface CreateAccommodationInput {
  tripId: string;
  name: string;
  type: AccommodationType;
  confirmationNumber?: string;
  address?: string;
  city?: string;
  country?: string;
  locationLat?: number;
  locationLng?: number;
  checkInDate: Date;
  checkOutDate: Date;
  checkInTime?: string;
  checkOutTime?: string;
  roomType?: string;
  guestCount?: number;
  costPerNight?: number;
  totalCost?: number;
  currency?: string;
  contactPhone?: string;
  contactEmail?: string;
  bookingUrl?: string;
  amenities?: string[];
  specialRequests?: string;
  rating?: number;
  notes?: string;
}

// Update types (all fields optional except id)
export interface UpdateFlightInput extends Partial<CreateFlightInput> {
  id: string;
}

export interface UpdateTransportationInput extends Partial<CreateTransportationInput> {
  id: string;
}

export interface UpdateAccommodationInput extends Partial<CreateAccommodationInput> {
  id: string;
}

// Composite travel itinerary type
export interface TravelItinerary {
  tripId: string;
  flights: Flight[];
  transportation: Transportation[];
  accommodations: Accommodation[];
}

// Travel summary for dashboard
export interface TravelSummary {
  tripId: string;
  flightCount: number;
  transportationCount: number;
  accommodationCount: number;
  totalTravelCost: number;
  currency: string;
  nextDeparture?: Date;
  upcomingCheckIn?: Date;
}

// Booking status helpers
export const isFlightActive = (status: FlightStatus): boolean => {
  return ['SCHEDULED', 'DELAYED', 'BOARDING'].includes(status);
};

export const isTransportationActive = (status: TransportationStatus): boolean => {
  return ['BOOKED', 'CONFIRMED', 'IN_TRANSIT'].includes(status);
};

export const isAccommodationActive = (status: AccommodationStatus): boolean => {
  return ['BOOKED', 'CONFIRMED', 'CHECKED_IN'].includes(status);
};

// Status display helpers
export const getFlightStatusColor = (status: FlightStatus): string => {
  switch (status) {
    case 'SCHEDULED': return 'blue';
    case 'BOARDING': return 'green';
    case 'DEPARTED': return 'purple';
    case 'ARRIVED': return 'green';
    case 'DELAYED': return 'orange';
    case 'CANCELLED': return 'red';
    case 'DIVERTED': return 'yellow';
    default: return 'gray';
  }
};

export const getTransportationStatusColor = (status: TransportationStatus): string => {
  switch (status) {
    case 'BOOKED': return 'blue';
    case 'CONFIRMED': return 'green';
    case 'IN_TRANSIT': return 'purple';
    case 'COMPLETED': return 'green';
    case 'CANCELLED': return 'red';
    case 'REFUNDED': return 'orange';
    default: return 'gray';
  }
};

export const getAccommodationStatusColor = (status: AccommodationStatus): string => {
  switch (status) {
    case 'BOOKED': return 'blue';
    case 'CONFIRMED': return 'green';
    case 'CHECKED_IN': return 'purple';
    case 'CHECKED_OUT': return 'green';
    case 'CANCELLED': return 'red';
    case 'REFUNDED': return 'orange';
    default: return 'gray';
  }
};