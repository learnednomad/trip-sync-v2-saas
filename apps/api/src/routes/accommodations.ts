/**
 * Accommodation Routes - Trip Sync v2
 * API endpoints for accommodation management
 */

import { Hono } from 'hono'
import { validator } from 'hono/validator'
import { authMiddleware, requireAuth } from '@/middleware/auth'
import { accommodationService } from '@/services/accommodation.service'
import { 
  createAccommodationSchema,
  updateAccommodationSchema,
  accommodationListQuerySchema,
  accommodationIdSchema
} from '@/schemas/travel-logistics.schemas'
import { successResponse, errorResponse } from '@/utils/responses'

// Create accommodations router
const accommodations = new Hono()

/**
 * GET /api/v2/accommodations - List accommodations with filtering and pagination
 */
accommodations.get('/', 
  authMiddleware,
  validator('query', (value, c) => {
    const result = accommodationListQuerySchema.safeParse(value)
    if (!result.success) {
      return c.json(errorResponse({
        code: 'VALIDATION_ERROR',
        message: 'Invalid query parameters',
        details: result.error.errors
      }), 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const query = c.req.valid('query')
      const result = await accommodationService.getAccommodationList(query)
      
      return c.json(successResponse({
        accommodations: result.accommodations,
        pagination: {
          page: query.page,
          limit: query.limit,
          total: result.total,
          hasMore: (query.page * query.limit) < result.total
        }
      }))
    } catch (error) {
      console.error('Error fetching accommodations:', error)
      return c.json(errorResponse({
        code: 'INTERNAL_ERROR',
        message: 'Failed to fetch accommodations'
      }), 500)
    }
  }
)

/**
 * POST /api/v2/accommodations - Create new accommodation
 */
accommodations.post('/',
  authMiddleware,
  requireAuth,
  validator('json', (value, c) => {
    const result = createAccommodationSchema.safeParse(value)
    if (!result.success) {
      return c.json(errorResponse({
        code: 'VALIDATION_ERROR',
        message: 'Invalid accommodation data',
        details: result.error.errors
      }), 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const accommodationData = c.req.valid('json')
      const accommodation = await accommodationService.createAccommodation(accommodationData)
      
      return c.json(successResponse({
        accommodation,
        message: 'Accommodation created successfully'
      }), 201)
    } catch (error: any) {
      console.error('Error creating accommodation:', error)
      
      if (error.name === 'NotFoundError') {
        return c.json(errorResponse({
          code: 'TRIP_NOT_FOUND',
          message: 'Trip not found'
        }), 404)
      }
      
      if (error.name === 'ValidationError') {
        return c.json(errorResponse({
          code: 'VALIDATION_ERROR',
          message: error.message
        }), 400)
      }
      
      return c.json(errorResponse({
        code: 'INTERNAL_ERROR',
        message: 'Failed to create accommodation'
      }), 500)
    }
  }
)

/**
 * GET /api/v2/accommodations/:id - Get accommodation by ID
 */
accommodations.get('/:id',
  authMiddleware,
  validator('param', (value, c) => {
    const result = accommodationIdSchema.safeParse(value)
    if (!result.success) {
      return c.json(errorResponse({
        code: 'VALIDATION_ERROR',
        message: 'Invalid accommodation ID',
        details: result.error.errors
      }), 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const { id } = c.req.valid('param')
      const accommodation = await accommodationService.getAccommodationById(id)
      
      if (!accommodation) {
        return c.json(errorResponse({
          code: 'ACCOMMODATION_NOT_FOUND',
          message: 'Accommodation not found'
        }), 404)
      }
      
      return c.json(successResponse({ accommodation }))
    } catch (error) {
      console.error('Error fetching accommodation:', error)
      return c.json(errorResponse({
        code: 'INTERNAL_ERROR',
        message: 'Failed to fetch accommodation'
      }), 500)
    }
  }
)

/**
 * PUT /api/v2/accommodations/:id - Update accommodation
 */
accommodations.put('/:id',
  authMiddleware,
  requireAuth,
  validator('param', (value, c) => {
    const result = accommodationIdSchema.safeParse(value)
    if (!result.success) {
      return c.json(errorResponse({
        code: 'VALIDATION_ERROR',
        message: 'Invalid accommodation ID',
        details: result.error.errors
      }), 400)
    }
    return result.data
  }),
  validator('json', (value, c) => {
    const result = updateAccommodationSchema.safeParse(value)
    if (!result.success) {
      return c.json(errorResponse({
        code: 'VALIDATION_ERROR',
        message: 'Invalid accommodation data',
        details: result.error.errors
      }), 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const { id } = c.req.valid('param')
      const updateData = c.req.valid('json')
      
      const accommodation = await accommodationService.updateAccommodation(id, updateData)
      
      return c.json(successResponse({
        accommodation,
        message: 'Accommodation updated successfully'
      }))
    } catch (error: any) {
      console.error('Error updating accommodation:', error)
      
      if (error.name === 'NotFoundError') {
        return c.json(errorResponse({
          code: 'ACCOMMODATION_NOT_FOUND',
          message: 'Accommodation not found'
        }), 404)
      }
      
      return c.json(errorResponse({
        code: 'INTERNAL_ERROR',
        message: 'Failed to update accommodation'
      }), 500)
    }
  }
)

/**
 * DELETE /api/v2/accommodations/:id - Delete accommodation
 */
accommodations.delete('/:id',
  authMiddleware,
  requireAuth,
  validator('param', (value, c) => {
    const result = accommodationIdSchema.safeParse(value)
    if (!result.success) {
      return c.json(errorResponse({
        code: 'VALIDATION_ERROR',
        message: 'Invalid accommodation ID',
        details: result.error.errors
      }), 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const { id } = c.req.valid('param')
      await accommodationService.deleteAccommodation(id)
      
      return c.json(successResponse({
        message: 'Accommodation deleted successfully'
      }))
    } catch (error: any) {
      console.error('Error deleting accommodation:', error)
      
      if (error.name === 'NotFoundError') {
        return c.json(errorResponse({
          code: 'ACCOMMODATION_NOT_FOUND',
          message: 'Accommodation not found'
        }), 404)
      }
      
      return c.json(errorResponse({
        code: 'INTERNAL_ERROR',
        message: 'Failed to delete accommodation'
      }), 500)
    }
  }
)

export default accommodations