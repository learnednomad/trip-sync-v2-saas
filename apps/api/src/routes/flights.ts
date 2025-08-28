/**
 * Flight Routes - Trip Sync v2
 * API endpoints for flight management
 */

import { Hono } from 'hono'
import { validator } from 'hono/validator'
import { authMiddleware, requireAuth } from '@/middleware/auth'
import { flightService } from '@/services/flight.service'
import { 
  createFlightSchema,
  updateFlightSchema,
  flightListQuerySchema,
  flightIdSchema
} from '@/schemas/travel-logistics.schemas'
import { successResponse, errorResponse } from '@/utils/responses'

// Create flights router
const flights = new Hono()

/**
 * GET /api/v2/flights - List flights with filtering and pagination
 */
flights.get('/', 
  authMiddleware,
  validator('query', (value, c) => {
    const result = flightListQuerySchema.safeParse(value)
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
      const result = await flightService.getFlightsList(query)
      
      return c.json(successResponse({
        flights: result.flights,
        pagination: {
          page: query.page,
          limit: query.limit,
          total: result.total,
          hasMore: (query.page * query.limit) < result.total
        }
      }))
    } catch (error) {
      console.error('Error fetching flights:', error)
      return c.json(errorResponse({
        code: 'INTERNAL_ERROR',
        message: 'Failed to fetch flights'
      }), 500)
    }
  }
)

/**
 * POST /api/v2/flights - Create a new flight
 */
flights.post('/',
  authMiddleware,
  requireAuth,
  validator('json', (value, c) => {
    const result = createFlightSchema.safeParse(value)
    if (!result.success) {
      return c.json(errorResponse({
        code: 'VALIDATION_ERROR',
        message: 'Invalid flight data',
        details: result.error.errors
      }), 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const flightData = c.req.valid('json')
      const flight = await flightService.createFlight(flightData)
      
      return c.json(successResponse({
        flight,
        message: 'Flight created successfully'
      }), 201)
    } catch (error: any) {
      console.error('Error creating flight:', error)
      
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
        message: 'Failed to create flight'
      }), 500)
    }
  }
)

/**
 * GET /api/v2/flights/:id - Get flight by ID
 */
flights.get('/:id',
  authMiddleware,
  validator('param', (value, c) => {
    const result = flightIdSchema.safeParse(value)
    if (!result.success) {
      return c.json(errorResponse({
        code: 'VALIDATION_ERROR',
        message: 'Invalid flight ID',
        details: result.error.errors
      }), 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const { id } = c.req.valid('param')
      const flight = await flightService.getFlightById(id)
      
      if (!flight) {
        return c.json(errorResponse({
          code: 'FLIGHT_NOT_FOUND',
          message: 'Flight not found'
        }), 404)
      }
      
      return c.json(successResponse({ flight }))
    } catch (error) {
      console.error('Error fetching flight:', error)
      return c.json(errorResponse({
        code: 'INTERNAL_ERROR',
        message: 'Failed to fetch flight'
      }), 500)
    }
  }
)

/**
 * PUT /api/v2/flights/:id - Update flight
 */
flights.put('/:id',
  authMiddleware,
  requireAuth,
  validator('param', (value, c) => {
    const result = flightIdSchema.safeParse(value)
    if (!result.success) {
      return c.json(errorResponse({
        code: 'VALIDATION_ERROR',
        message: 'Invalid flight ID',
        details: result.error.errors
      }), 400)
    }
    return result.data
  }),
  validator('json', (value, c) => {
    const result = updateFlightSchema.safeParse(value)
    if (!result.success) {
      return c.json(errorResponse({
        code: 'VALIDATION_ERROR',
        message: 'Invalid flight data',
        details: result.error.errors
      }), 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const { id } = c.req.valid('param')
      const updateData = c.req.valid('json')
      
      const flight = await flightService.updateFlight(id, updateData)
      
      return c.json(successResponse({
        flight,
        message: 'Flight updated successfully'
      }))
    } catch (error: any) {
      console.error('Error updating flight:', error)
      
      if (error.name === 'NotFoundError') {
        return c.json(errorResponse({
          code: 'FLIGHT_NOT_FOUND',
          message: 'Flight not found'
        }), 404)
      }
      
      return c.json(errorResponse({
        code: 'INTERNAL_ERROR',
        message: 'Failed to update flight'
      }), 500)
    }
  }
)

/**
 * DELETE /api/v2/flights/:id - Delete flight
 */
flights.delete('/:id',
  authMiddleware,
  requireAuth,
  validator('param', (value, c) => {
    const result = flightIdSchema.safeParse(value)
    if (!result.success) {
      return c.json(errorResponse({
        code: 'VALIDATION_ERROR',
        message: 'Invalid flight ID',
        details: result.error.errors
      }), 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const { id } = c.req.valid('param')
      await flightService.deleteFlight(id)
      
      return c.json(successResponse({
        message: 'Flight deleted successfully'
      }))
    } catch (error: any) {
      console.error('Error deleting flight:', error)
      
      if (error.name === 'NotFoundError') {
        return c.json(errorResponse({
          code: 'FLIGHT_NOT_FOUND',
          message: 'Flight not found'
        }), 404)
      }
      
      return c.json(errorResponse({
        code: 'INTERNAL_ERROR',
        message: 'Failed to delete flight'
      }), 500)
    }
  }
)

export default flights