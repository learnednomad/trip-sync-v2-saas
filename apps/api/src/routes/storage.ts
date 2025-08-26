import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { z } from 'zod'
import { storageService } from '@/services/storage'
import { cdnService } from '@/services/cdn'
import { authMiddleware, getCurrentUser } from '@/middleware/auth'

const storage = new Hono()

// File upload validation schemas
const avatarUploadSchema = z.object({
  fileName: z.string().min(1, 'File name is required'),
  contentType: z.string().regex(/^image\/(jpeg|png|webp)$/, 'Only JPEG, PNG, and WebP images allowed'),
})

const tripImageUploadSchema = z.object({
  tripId: z.string().uuid('Invalid trip ID'),
  fileName: z.string().min(1, 'File name is required'),
  contentType: z.string().regex(/^image\/(jpeg|png|webp|gif)$/, 'Only JPEG, PNG, WebP, and GIF images allowed'),
})

const tripDocumentUploadSchema = z.object({
  tripId: z.string().uuid('Invalid trip ID'),
  fileName: z.string().min(1, 'File name is required'),
  contentType: z.string().regex(/^(application\/pdf|image\/(jpeg|png)|text\/plain|application\/(msword|vnd\.openxmlformats-officedocument\.wordprocessingml\.document))$/, 'File type not allowed'),
})

const deleteFileSchema = z.object({
  bucketName: z.enum(['user-avatars', 'trip-images', 'trip-documents'], { 
    message: 'Invalid bucket name' 
  }),
  filePath: z.string().min(1, 'File path is required')
})

const getSignedUrlSchema = z.object({
  bucketName: z.string().min(1, 'Bucket name is required'),
  filePath: z.string().min(1, 'File path is required'),
  expiresIn: z.number().min(300).max(604800).optional() // 5 minutes to 7 days
})

// GET /storage/config - Get storage configuration (public endpoint)
storage.get('/config', async (c) => {
  try {
    return c.json({
      success: true,
      data: {
        buckets: {
          'user-avatars': {
            public: true,
            allowedTypes: ['image/jpeg', 'image/png', 'image/webp'],
            maxSize: '5MB'
          },
          'trip-images': {
            public: true,
            allowedTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
            maxSize: '10MB'
          },
          'trip-documents': {
            public: false,
            allowedTypes: ['application/pdf', 'image/jpeg', 'image/png', 'text/plain', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
            maxSize: '25MB'
          }
        },
        cdnUrl: process.env.SUPABASE_URL + '/storage/v1/object/public/',
        cdnInfo: cdnService.getCDNInfo(),
        uploadLimits: {
          maxFileSize: 25 * 1024 * 1024, // 25MB
          maxFilesPerUpload: 1,
          allowedExtensions: ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.pdf', '.txt', '.doc', '.docx']
        }
      }
    })
  } catch (error) {
    console.error('Storage config endpoint error:', error)
    
    return c.json({
      success: false,
      error: {
        code: 'CONFIG_FETCH_FAILED',
        message: 'Failed to get storage configuration',
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, 500)
  }
})

// POST /storage/initialize - Initialize storage buckets (admin endpoint)
storage.post('/initialize', authMiddleware, async (c) => {
  try {
    const user = getCurrentUser(c)
    
    // This should be restricted to admin users in production
    // For now, any authenticated user can initialize (for development)
    
    const result = await storageService.initializeStorageBuckets()
    
    return c.json({
      success: true,
      data: result
    })
  } catch (error) {
    console.error('Storage initialization error:', error)
    
    const message = error instanceof Error ? error.message : 'Storage initialization failed'
    
    return c.json({
      success: false,
      error: {
        code: 'INITIALIZATION_FAILED',
        message,
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, 500)
  }
})

// POST /storage/avatar - Upload user avatar
storage.post('/avatar', authMiddleware, zValidator('json', avatarUploadSchema), async (c) => {
  try {
    const user = getCurrentUser(c)
    const data = c.req.valid('json')
    
    if (!user) {
      return c.json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'User not found in context',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 401)
    }

    // Note: In a real implementation, you'd get the file from FormData
    // This is a placeholder for the file upload logic
    // const formData = await c.req.formData()
    // const file = formData.get('file') as File
    
    // For now, we'll simulate the response structure
    return c.json({
      success: true,
      data: {
        message: 'Avatar upload endpoint ready',
        userId: user.id,
        fileName: data.fileName,
        contentType: data.contentType,
        bucket: 'user-avatars',
        // In real implementation:
        // user: result.user,
        // upload: result.upload
      }
    }, 201)
  } catch (error) {
    console.error('Avatar upload error:', error)
    
    const message = error instanceof Error ? error.message : 'Avatar upload failed'
    
    return c.json({
      success: false,
      error: {
        code: 'UPLOAD_FAILED',
        message,
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, 500)
  }
})

// POST /storage/trip/:tripId/image - Upload trip image
storage.post('/trip/:tripId/image', authMiddleware, zValidator('json', tripImageUploadSchema), async (c) => {
  try {
    const user = getCurrentUser(c)
    const tripId = c.req.param('tripId')
    const data = c.req.valid('json')
    
    if (!user) {
      return c.json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'User not found in context',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 401)
    }

    if (tripId !== data.tripId) {
      return c.json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Trip ID mismatch',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 400)
    }

    // Placeholder for trip image upload logic
    return c.json({
      success: true,
      data: {
        message: 'Trip image upload endpoint ready',
        tripId: data.tripId,
        fileName: data.fileName,
        contentType: data.contentType,
        bucket: 'trip-images'
      }
    }, 201)
  } catch (error) {
    console.error('Trip image upload error:', error)
    
    const message = error instanceof Error ? error.message : 'Trip image upload failed'
    
    return c.json({
      success: false,
      error: {
        code: 'UPLOAD_FAILED',
        message,
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, 500)
  }
})

// POST /storage/trip/:tripId/document - Upload trip document
storage.post('/trip/:tripId/document', authMiddleware, zValidator('json', tripDocumentUploadSchema), async (c) => {
  try {
    const user = getCurrentUser(c)
    const tripId = c.req.param('tripId')
    const data = c.req.valid('json')
    
    if (!user) {
      return c.json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'User not found in context',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 401)
    }

    if (tripId !== data.tripId) {
      return c.json({
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Trip ID mismatch',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 400)
    }

    // Placeholder for trip document upload logic
    return c.json({
      success: true,
      data: {
        message: 'Trip document upload endpoint ready',
        tripId: data.tripId,
        fileName: data.fileName,
        contentType: data.contentType,
        bucket: 'trip-documents'
      }
    }, 201)
  } catch (error) {
    console.error('Trip document upload error:', error)
    
    const message = error instanceof Error ? error.message : 'Trip document upload failed'
    
    return c.json({
      success: false,
      error: {
        code: 'UPLOAD_FAILED',
        message,
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, 500)
  }
})

// DELETE /storage/file - Delete file
storage.delete('/file', authMiddleware, zValidator('json', deleteFileSchema), async (c) => {
  try {
    const user = getCurrentUser(c)
    const data = c.req.valid('json')
    
    if (!user) {
      return c.json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'User not found in context',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 401)
    }

    // Additional authorization checks would go here
    // - Verify user owns the file or has permission to delete it
    
    const result = await storageService.deleteFile(data.bucketName, data.filePath)
    
    return c.json({
      success: true,
      data: {
        deleted: result,
        bucketName: data.bucketName,
        filePath: data.filePath
      }
    })
  } catch (error) {
    console.error('File deletion error:', error)
    
    const message = error instanceof Error ? error.message : 'File deletion failed'
    
    return c.json({
      success: false,
      error: {
        code: 'DELETE_FAILED',
        message,
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, 500)
  }
})

// POST /storage/signed-url - Get signed URL for private files
storage.post('/signed-url', authMiddleware, zValidator('json', getSignedUrlSchema), async (c) => {
  try {
    const user = getCurrentUser(c)
    const data = c.req.valid('json')
    
    if (!user) {
      return c.json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'User not found in context',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 401)
    }

    // Additional authorization checks would go here
    // - Verify user has access to the requested file
    
    const signedUrl = await storageService.getSignedUrl(
      data.bucketName, 
      data.filePath, 
      data.expiresIn || 3600
    )
    
    return c.json({
      success: true,
      data: {
        signedUrl,
        expiresIn: data.expiresIn || 3600,
        bucketName: data.bucketName,
        filePath: data.filePath
      }
    })
  } catch (error) {
    console.error('Signed URL creation error:', error)
    
    const message = error instanceof Error ? error.message : 'Signed URL creation failed'
    
    return c.json({
      success: false,
      error: {
        code: 'SIGNED_URL_FAILED',
        message,
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, 500)
  }
})

// GET /storage/stats - Get storage statistics (admin endpoint)
storage.get('/stats', authMiddleware, async (c) => {
  try {
    const user = getCurrentUser(c)
    
    if (!user) {
      return c.json({
        success: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'User not found in context',
          timestamp: new Date().toISOString(),
          path: c.req.url
        }
      }, 401)
    }

    // This should be restricted to admin users in production
    const stats = await storageService.getStorageStats()
    
    return c.json({
      success: true,
      data: stats
    })
  } catch (error) {
    console.error('Storage stats error:', error)
    
    const message = error instanceof Error ? error.message : 'Failed to get storage statistics'
    
    return c.json({
      success: false,
      error: {
        code: 'STATS_FAILED',
        message,
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, 500)
  }
})

// GET /storage/cdn/info - Get CDN configuration and capabilities
storage.get('/cdn/info', async (c) => {
  try {
    const cdnInfo = cdnService.getCDNInfo()
    
    return c.json({
      success: true,
      data: cdnInfo
    })
  } catch (error) {
    console.error('CDN info endpoint error:', error)
    
    return c.json({
      success: false,
      error: {
        code: 'CDN_INFO_FAILED',
        message: 'Failed to get CDN information',
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, 500)
  }
})

// POST /storage/cdn/url - Generate optimized URLs for files
storage.post('/cdn/url', zValidator('json', z.object({
  bucketName: z.string().min(1, 'Bucket name is required'),
  filePath: z.string().min(1, 'File path is required'),
  type: z.enum(['public', 'avatar', 'trip-image', 'document']).default('public'),
  size: z.string().optional(),
  quality: z.number().min(10).max(100).optional(),
  format: z.enum(['webp', 'jpeg', 'png']).optional(),
  download: z.boolean().optional()
})), async (c) => {
  try {
    const data = c.req.valid('json')
    
    let url: string
    let srcset: string | undefined
    
    switch (data.type) {
      case 'avatar':
        const avatarSize = (data.size as 'sm' | 'md' | 'lg' | 'xl') || 'md'
        url = cdnService.getAvatarUrl(data.filePath, avatarSize)
        break
        
      case 'trip-image':
        const imageSize = (data.size as 'thumbnail' | 'medium' | 'large' | 'full') || 'medium'
        url = cdnService.getTripImageUrl(data.filePath, imageSize)
        srcset = cdnService.generateImageSrcSet(data.bucketName, data.filePath)
        break
        
      case 'document':
        url = cdnService.getDocumentUrl(data.filePath, data.download || false)
        break
        
      default:
        url = cdnService.getPublicUrl({
          bucketName: data.bucketName,
          filePath: data.filePath,
          transform: {
            quality: data.quality,
            format: data.format
          },
          download: data.download
        })
    }
    
    const result: any = {
      url,
      bucketName: data.bucketName,
      filePath: data.filePath,
      type: data.type,
      isImage: cdnService.isImageFile(data.filePath),
      isDocument: cdnService.isDocumentFile(data.filePath),
      mimeType: cdnService.getMimeType(data.filePath)
    }
    
    if (srcset) {
      result.srcset = srcset
    }
    
    return c.json({
      success: true,
      data: result
    })
  } catch (error) {
    console.error('CDN URL generation error:', error)
    
    const message = error instanceof Error ? error.message : 'CDN URL generation failed'
    
    return c.json({
      success: false,
      error: {
        code: 'CDN_URL_FAILED',
        message,
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, 500)
  }
})

// POST /storage/cdn/validate - Validate file URLs
storage.post('/cdn/validate', zValidator('json', z.object({
  urls: z.array(z.string().url()).min(1).max(10)
})), async (c) => {
  try {
    const data = c.req.valid('json')
    
    const validationResults = data.urls.map(url => {
      const validation = cdnService.validateFileUrl(url)
      return {
        url,
        ...validation
      }
    })
    
    return c.json({
      success: true,
      data: {
        results: validationResults,
        totalUrls: data.urls.length,
        validUrls: validationResults.filter(r => r.valid).length,
        invalidUrls: validationResults.filter(r => !r.valid).length
      }
    })
  } catch (error) {
    console.error('URL validation error:', error)
    
    const message = error instanceof Error ? error.message : 'URL validation failed'
    
    return c.json({
      success: false,
      error: {
        code: 'URL_VALIDATION_FAILED',
        message,
        timestamp: new Date().toISOString(),
        path: c.req.url
      }
    }, 500)
  }
})

export { storage }