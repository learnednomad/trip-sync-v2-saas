/**
 * Utility functions for creating consistent API responses
 */

export interface ApiResponse<T = any> {
  success: boolean
  data?: T
  error?: {
    code: string
    message: string
    details?: any
    timestamp: string
    path: string
  }
  metadata?: {
    page?: number
    limit?: number
    total?: number
    hasMore?: boolean
  }
}

export function createSuccessResponse<T = any>(
  data?: T, 
  metadata?: ApiResponse['metadata']
): ApiResponse<T> {
  return {
    success: true,
    data,
    ...(metadata && { metadata })
  }
}

export function createErrorResponse(
  code: string,
  message: string,
  path: string,
  details?: any
): ApiResponse {
  return {
    success: false,
    error: {
      code,
      message,
      details,
      timestamp: new Date().toISOString(),
      path
    }
  }
}