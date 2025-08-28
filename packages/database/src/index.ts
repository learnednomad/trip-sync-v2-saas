import { PrismaClient } from '@prisma/client'

// Global Prisma client instance
declare global {
  var __prisma: PrismaClient | undefined
}

// Create Prisma client with optimizations
export const createPrismaClient = () => {
  return new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
    errorFormat: 'pretty',
  })
}

// Singleton pattern for Prisma client
export const prisma =
  global.__prisma ||
  createPrismaClient()

if (process.env.NODE_ENV !== 'production') {
  global.__prisma = prisma
}

// Re-export Prisma types for use in other packages
export type {
  User,
  Trip,
  TripParticipant,
  ItineraryItem,
  Expense,
  ExpenseSplit,
  Message,
  Notification,
  Document,
  Session,
  SyncRecord,
  ActivityFeed,
  Flight,
  Transportation,
  Accommodation,
  UserStatus,
  TripStatus,
  ParticipantRole,
  ParticipantStatus,
  ItineraryType,
  ExpenseCategory,
  MessageType,
  NotificationType,
  DocumentType,
  SyncOperation,
  FlightStatus,
  TransportationType,
  TransportationStatus,
  AccommodationType,
  AccommodationStatus,
  Prisma,
} from '@prisma/client'

// Export the client
export default prisma