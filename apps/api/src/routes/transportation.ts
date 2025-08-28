/**
 * Transportation Routes - Trip Sync v2
 * API endpoints for transportation management
 */

import { Hono } from 'hono'
import { validator } from 'hono/validator'
import { authMiddleware, requireAuth } from '@/middleware/auth'
import { transportationService } from '@/services/transportation.service'
import { 
  createTransportationSchema,
  updateTransportationSchema,
  transportationListQuerySchema,
  transportationIdSchema
} from '@/schemas/travel-logistics.schemas'
import { successResponse, errorResponse } from '@/utils/responses'

// Create transportation router
const transportation = new Hono()

/**
 * GET /api/v2/transportation - List transportation with filtering and pagination
 */
transportation.get('/', 
  authMiddleware,
  validator('query', (value, c) => {
    const result = transportationListQuerySchema.safeParse(value)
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
      const result = await transportationService.getTransportationList(query)
      
      return c.json(successResponse({
        transportation: result.transportation,
        pagination: {
          page: query.page,
          limit: query.limit,
          total: result.total,
          hasMore: (query.page * query.limit) < result.total
        }
      }))
    } catch (error) {
      console.error('Error fetching transportation:', error)
      return c.json(errorResponse({
        code: 'INTERNAL_ERROR',
        message: 'Failed to fetch transportation'
      }), 500)
    }
  }
)

/**
 * POST /api/v2/transportation - Create new transportation
 */
transportation.post('/',
  authMiddleware,
  requireAuth,
  validator('json', (value, c) => {
    const result = createTransportationSchema.safeParse(value)
    if (!result.success) {
      return c.json(errorResponse({
        code: 'VALIDATION_ERROR',
        message: 'Invalid transportation data',
        details: result.error.errors
      }), 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const transportationData = c.req.valid('json')
      const transportation = await transportationService.createTransportation(transportationData)
      
      return c.json(successResponse({
        transportation,
        message: 'Transportation created successfully'
      }), 201)
    } catch (error: any) {
      console.error('Error creating transportation:', error)
      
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
        message: 'Failed to create transportation'
      }), 500)
    }
  }
)

/**
 * GET /api/v2/transportation/:id - Get transportation by ID
 */
transportation.get('/:id',
  authMiddleware,
  validator('param', (value, c) => {
    const result = transportationIdSchema.safeParse(value)
    if (!result.success) {
      return c.json(errorResponse({
        code: 'VALIDATION_ERROR',
        message: 'Invalid transportation ID',
        details: result.error.errors
      }), 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const { id } = c.req.valid('param')
      const transportation = await transportationService.getTransportationById(id)
      
      if (!transportation) {
        return c.json(errorResponse({
          code: 'TRANSPORTATION_NOT_FOUND',
          message: 'Transportation not found'
        }), 404)
      }
      
      return c.json(successResponse({ transportation }))
    } catch (error) {
      console.error('Error fetching transportation:', error)
      return c.json(errorResponse({
        code: 'INTERNAL_ERROR',
        message: 'Failed to fetch transportation'
      }), 500)
    }
  }
)

/**
 * PUT /api/v2/transportation/:id - Update transportation
 */
transportation.put('/:id',
  authMiddleware,
  requireAuth,
  validator('param', (value, c) => {
    const result = transportationIdSchema.safeParse(value)
    if (!result.success) {
      return c.json(errorResponse({
        code: 'VALIDATION_ERROR',
        message: 'Invalid transportation ID',
        details: result.error.errors
      }), 400)
    }
    return result.data
  }),
  validator('json', (value, c) => {
    const result = updateTransportationSchema.safeParse(value)
    if (!result.success) {
      return c.json(errorResponse({
        code: 'VALIDATION_ERROR',
        message: 'Invalid transportation data',
        details: result.error.errors
      }), 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const { id } = c.req.valid('param')
      const updateData = c.req.valid('json')
      
      const transportation = await transportationService.updateTransportation(id, updateData)
      
      return c.json(successResponse({
        transportation,
        message: 'Transportation updated successfully'
      }))
    } catch (error: any) {
      console.error('Error updating transportation:', error)
      
      if (error.name === 'NotFoundError') {
        return c.json(errorResponse({
          code: 'TRANSPORTATION_NOT_FOUND',
          message: 'Transportation not found'
        }), 404)
      }
      
      return c.json(errorResponse({
        code: 'INTERNAL_ERROR',
        message: 'Failed to update transportation'
      }), 500)
    }
  }
)

/**
 * DELETE /api/v2/transportation/:id - Delete transportation
 */
transportation.delete('/:id',
  authMiddleware,
  requireAuth,
  validator('param', (value, c) => {
    const result = transportationIdSchema.safeParse(value)
    if (!result.success) {
      return c.json(errorResponse({
        code: 'VALIDATION_ERROR',
        message: 'Invalid transportation ID',
        details: result.error.errors
      }), 400)
    }
    return result.data
  }),
  async (c) => {
    try {
      const { id } = c.req.valid('param')
      await transportationService.deleteTransportation(id)
      
      return c.json(successResponse({
        message: 'Transportation deleted successfully'
      }))
    } catch (error: any) {
      console.error('Error deleting transportation:', error)
      
      if (error.name === 'NotFoundError') {
        return c.json(errorResponse({
          code: 'TRANSPORTATION_NOT_FOUND',
          message: 'Transportation not found'
        }), 404)
      }
      
      return c.json(errorResponse({
        code: 'INTERNAL_ERROR',
        message: 'Failed to delete transportation'
      }), 500)
    }
  }
)

export default transportation