import { z } from 'zod'

/**
 * Trip Settings Schema (JSONB)
 */
export const tripSettingsSchema = z.object({
  visibility: z.enum(['public', 'participants', 'private']).default('participants'),
  permissions: z.object({
    canInvite: z.enum(['all', 'admins', 'owner']).default('admins'),
    canEditItinerary: z.enum(['all', 'admins', 'owner']).default('admins'),
    canAddExpenses: z.enum(['all', 'admins']).default('all'),
    canSeeExpenses: z.enum(['all', 'involved']).default('all'),
  }).default({}),
  notifications: z.object({
    dailyDigest: z.boolean().default(true),
    instantUpdates: z.boolean().default(true),
    reminderDaysBefore: z.number().int().min(0).max(30).default(7),
  }).default({}),
  features: z.object({
    expenses: z.boolean().default(true),
    itinerary: z.boolean().default(true),
    messages: z.boolean().default(true),
    documents: z.boolean().default(true),
    polls: z.boolean().default(false),
  }).default({}),
}).default({})

/**
 * Create Trip Request Schema
 */
export const createTripSchema = z.object({
  name: z.string().min(1).max(255),
  description: z.string().max(1000).optional(),
  startDate: z.string().datetime().or(z.date()).transform((val) => 
    typeof val === 'string' ? new Date(val) : val
  ),
  endDate: z.string().datetime().or(z.date()).transform((val) => 
    typeof val === 'string' ? new Date(val) : val
  ),
  destination: z.string().min(1).max(255),
  coverImageUrl: z.string().url().optional(),
  budgetAmount: z.number().min(0).optional(),
  budgetCurrency: z.string().length(3).default('USD'),
  settings: tripSettingsSchema,
  // Participants to invite (optional)
  participants: z.array(z.object({
    email: z.string().email(),
    role: z.enum(['ADMIN', 'MEMBER', 'VIEWER']).default('MEMBER'),
  })).optional(),
}).refine((data) => data.endDate >= data.startDate, {
  message: "End date must be after or equal to start date",
  path: ["endDate"],
})

/**
 * Update Trip Request Schema
 */
export const updateTripSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  description: z.string().max(1000).optional().nullable(),
  startDate: z.string().datetime().or(z.date()).transform((val) => 
    typeof val === 'string' ? new Date(val) : val
  ).optional(),
  endDate: z.string().datetime().or(z.date()).transform((val) => 
    typeof val === 'string' ? new Date(val) : val
  ).optional(),
  destination: z.string().min(1).max(255).optional(),
  coverImageUrl: z.string().url().optional().nullable(),
  status: z.enum(['PLANNING', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).optional(),
  budgetAmount: z.number().min(0).optional().nullable(),
  budgetCurrency: z.string().length(3).optional(),
  settings: tripSettingsSchema.optional(),
  version: z.number().int().min(1), // Required for optimistic locking
}).refine((data) => {
  if (data.startDate && data.endDate) {
    return data.endDate >= data.startDate
  }
  return true
}, {
  message: "End date must be after or equal to start date",
  path: ["endDate"],
})

/**
 * Trip List Query Parameters Schema
 */
export const tripListQuerySchema = z.object({
  page: z.string().transform((val) => parseInt(val, 10)).pipe(z.number().int().min(1)).default('1'),
  limit: z.string().transform((val) => parseInt(val, 10)).pipe(z.number().int().min(1).max(100)).default('20'),
  status: z.enum(['PLANNING', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).optional(),
  search: z.string().max(255).optional(),
  sortBy: z.enum(['name', 'startDate', 'createdAt', 'updatedAt']).default('startDate'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  startDateFrom: z.string().datetime().or(z.date()).transform((val) => 
    typeof val === 'string' ? new Date(val) : val
  ).optional(),
  startDateTo: z.string().datetime().or(z.date()).transform((val) => 
    typeof val === 'string' ? new Date(val) : val
  ).optional(),
})

/**
 * Trip Participant Invitation Schema
 */
export const inviteParticipantSchema = z.object({
  email: z.string().email(),
  role: z.enum(['ADMIN', 'MEMBER', 'VIEWER']).default('MEMBER'),
  message: z.string().max(500).optional(),
})

/**
 * Update Participant Role Schema
 */
export const updateParticipantRoleSchema = z.object({
  role: z.enum(['ADMIN', 'MEMBER', 'VIEWER']),
})

/**
 * Trip ID Parameter Schema
 */
export const tripIdSchema = z.object({
  id: z.string().uuid(),
})

/**
 * User ID Parameter Schema
 */
export const userIdSchema = z.object({
  userId: z.string().uuid(),
})

/**
 * Standard API Response Schema
 */
export const apiResponseSchema = z.object({
  success: z.boolean(),
  data: z.any().optional(),
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.any().optional(),
    timestamp: z.string(),
    path: z.string(),
    requestId: z.string().optional(),
  }).optional(),
  metadata: z.object({
    page: z.number().optional(),
    limit: z.number().optional(),
    total: z.number().optional(),
    hasMore: z.boolean().optional(),
  }).optional(),
})

/**
 * Trip Response Schema
 */
export const tripResponseSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  startDate: z.string(),
  endDate: z.string(),
  destination: z.string(),
  coverImageUrl: z.string().nullable(),
  status: z.enum(['PLANNING', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']),
  budgetAmount: z.string().nullable(), // Decimal as string
  budgetCurrency: z.string().nullable(),
  settings: z.any(), // JSONB
  ownerId: z.string(),
  owner: z.object({
    id: z.string(),
    firstName: z.string(),
    lastName: z.string(),
    email: z.string(),
    avatarUrl: z.string().nullable(),
  }),
  participantsCount: z.number(),
  expenses: z.object({
    total: z.string(), // Decimal as string
    currency: z.string(),
    count: z.number(),
  }).optional(),
  version: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

/**
 * Trip List Response Schema
 */
export const tripListResponseSchema = z.object({
  success: z.boolean(),
  data: z.array(tripResponseSchema),
  metadata: z.object({
    page: z.number(),
    limit: z.number(),
    total: z.number(),
    hasMore: z.boolean(),
  }),
})

// Export types
export type CreateTripRequest = z.infer<typeof createTripSchema>
export type UpdateTripRequest = z.infer<typeof updateTripSchema>
export type TripListQuery = z.infer<typeof tripListQuerySchema>
export type InviteParticipantRequest = z.infer<typeof inviteParticipantSchema>
export type UpdateParticipantRoleRequest = z.infer<typeof updateParticipantRoleSchema>
export type TripResponse = z.infer<typeof tripResponseSchema>
export type TripListResponse = z.infer<typeof tripListResponseSchema>
export type TripSettings = z.infer<typeof tripSettingsSchema>