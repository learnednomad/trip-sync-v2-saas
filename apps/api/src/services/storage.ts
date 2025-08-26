import { supabaseAdmin } from '@/config/supabase'
import { prisma } from '@trip-sync/database'

export interface FileUploadRequest {
  file: File | Buffer
  fileName: string
  contentType?: string
  bucketName: string
  path?: string
  userId: string
}

export interface FileUploadResult {
  path: string
  publicUrl: string
  fullPath: string
  bucketName: string
  fileSize: number
}

export interface StorageBucket {
  name: string
  id: string
  public: boolean
  allowedMimeTypes?: string[]
  fileSizeLimit?: number
}

export class StorageService {
  // Storage bucket configurations
  private readonly buckets: StorageBucket[] = [
    {
      name: 'user-avatars',
      id: 'user-avatars',
      public: true,
      allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
      fileSizeLimit: 5 * 1024 * 1024 // 5MB
    },
    {
      name: 'trip-images',
      id: 'trip-images', 
      public: true,
      allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
      fileSizeLimit: 10 * 1024 * 1024 // 10MB
    },
    {
      name: 'trip-documents',
      id: 'trip-documents',
      public: false,
      allowedMimeTypes: ['application/pdf', 'image/jpeg', 'image/png', 'text/plain', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
      fileSizeLimit: 25 * 1024 * 1024 // 25MB
    }
  ]

  /**
   * Initialize all storage buckets with proper policies
   */
  async initializeStorageBuckets(): Promise<any> {
    const results = []
    
    for (const bucketConfig of this.buckets) {
      try {
        // Create bucket if it doesn't exist
        const { data: existingBucket, error: bucketCheckError } = await supabaseAdmin.storage
          .getBucket(bucketConfig.id)
        
        if (bucketCheckError && bucketCheckError.message.includes('not found')) {
          console.log(`Creating bucket: ${bucketConfig.name}`)
          
          const { data: bucket, error: createError } = await supabaseAdmin.storage
            .createBucket(bucketConfig.id, {
              public: bucketConfig.public,
              allowedMimeTypes: bucketConfig.allowedMimeTypes,
              fileSizeLimit: bucketConfig.fileSizeLimit
            })
          
          if (createError) {
            throw new Error(`Failed to create bucket ${bucketConfig.name}: ${createError.message}`)
          }
          
          results.push({ bucket: bucketConfig.name, action: 'created', data: bucket })
        } else if (!bucketCheckError) {
          results.push({ bucket: bucketConfig.name, action: 'exists', data: existingBucket })
        } else {
          throw bucketCheckError
        }
        
        // Update bucket configuration
        const { data: updateData, error: updateError } = await supabaseAdmin.storage
          .updateBucket(bucketConfig.id, {
            public: bucketConfig.public,
            allowedMimeTypes: bucketConfig.allowedMimeTypes,
            fileSizeLimit: bucketConfig.fileSizeLimit
          })
        
        if (updateError) {
          console.warn(`Failed to update bucket ${bucketConfig.name}:`, updateError.message)
        }
        
      } catch (error) {
        console.error(`Error initializing bucket ${bucketConfig.name}:`, error)
        results.push({ bucket: bucketConfig.name, action: 'error', error: error instanceof Error ? error.message : String(error) })
      }
    }
    
    return {
      success: true,
      results,
      message: `Initialized ${results.length} storage buckets`
    }
  }

  /**
   * Upload file to specified bucket with validation
   */
  async uploadFile(request: FileUploadRequest): Promise<FileUploadResult> {
    const bucket = this.buckets.find(b => b.id === request.bucketName)
    if (!bucket) {
      throw new Error(`Invalid bucket: ${request.bucketName}`)
    }

    // Validate file type
    if (bucket.allowedMimeTypes && request.contentType) {
      if (!bucket.allowedMimeTypes.includes(request.contentType)) {
        throw new Error(`File type ${request.contentType} not allowed for bucket ${request.bucketName}`)
      }
    }

    // Generate file path
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
    const basePath = request.path || `${request.userId}/${timestamp}`
    const fullPath = `${basePath}/${request.fileName}`

    try {
      // Upload file to Supabase Storage
      const { data: uploadData, error: uploadError } = await supabaseAdmin.storage
        .from(request.bucketName)
        .upload(fullPath, request.file, {
          cacheControl: '3600',
          upsert: false,
          contentType: request.contentType
        })

      if (uploadError) {
        throw new Error(`Upload failed: ${uploadError.message}`)
      }

      // Get public URL
      const { data: publicUrlData } = supabaseAdmin.storage
        .from(request.bucketName)
        .getPublicUrl(uploadData.path)

      // Calculate file size
      const fileSize = request.file instanceof Buffer ? request.file.length : 
                     (request.file as any)?.size || 0

      return {
        path: uploadData.path,
        publicUrl: publicUrlData.publicUrl,
        fullPath: uploadData.fullPath || fullPath,
        bucketName: request.bucketName,
        fileSize
      }
    } catch (error) {
      console.error('File upload error:', error)
      throw error
    }
  }

  /**
   * Delete file from storage
   */
  async deleteFile(bucketName: string, filePath: string): Promise<boolean> {
    try {
      const { error } = await supabaseAdmin.storage
        .from(bucketName)
        .remove([filePath])

      if (error) {
        throw new Error(`Delete failed: ${error.message}`)
      }

      return true
    } catch (error) {
      console.error('File delete error:', error)
      throw error
    }
  }

  /**
   * Get signed URL for private files
   */
  async getSignedUrl(bucketName: string, filePath: string, expiresIn: number = 3600): Promise<string> {
    try {
      const { data, error } = await supabaseAdmin.storage
        .from(bucketName)
        .createSignedUrl(filePath, expiresIn)

      if (error) {
        throw new Error(`Signed URL creation failed: ${error.message}`)
      }

      return data.signedUrl
    } catch (error) {
      console.error('Signed URL creation error:', error)
      throw error
    }
  }

  /**
   * Get public URL for public files
   */
  getPublicUrl(bucketName: string, filePath: string): string {
    const { data } = supabaseAdmin.storage
      .from(bucketName)
      .getPublicUrl(filePath)
    
    return data.publicUrl
  }

  /**
   * List files in a bucket path
   */
  async listFiles(bucketName: string, path: string = '', limit: number = 100): Promise<any> {
    try {
      const { data, error } = await supabaseAdmin.storage
        .from(bucketName)
        .list(path, {
          limit,
          offset: 0,
          sortBy: { column: 'created_at', order: 'desc' }
        })

      if (error) {
        throw new Error(`List files failed: ${error.message}`)
      }

      return data || []
    } catch (error) {
      console.error('List files error:', error)
      throw error
    }
  }

  /**
   * Update user avatar and store reference in database
   */
  async updateUserAvatar(userId: string, file: File | Buffer, fileName: string, contentType: string) {
    // First, delete existing avatar if it exists
    const existingUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { avatarUrl: true }
    })

    if (existingUser?.avatarUrl) {
      // Extract path from existing avatar URL
      try {
        const url = new URL(existingUser.avatarUrl)
        const pathParts = url.pathname.split('/')
        const bucketIndex = pathParts.findIndex(part => part === 'user-avatars')
        if (bucketIndex !== -1 && bucketIndex < pathParts.length - 1) {
          const filePath = pathParts.slice(bucketIndex + 1).join('/')
          await this.deleteFile('user-avatars', filePath)
        }
      } catch (error) {
        console.warn('Failed to delete existing avatar:', error)
      }
    }

    // Upload new avatar
    const uploadResult = await this.uploadFile({
      file,
      fileName,
      contentType,
      bucketName: 'user-avatars',
      userId
    })

    // Update user record
    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: { avatarUrl: uploadResult.publicUrl },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        avatarUrl: true
      }
    })

    return {
      user: updatedUser,
      upload: uploadResult
    }
  }

  /**
   * Upload trip image and return reference
   */
  async uploadTripImage(tripId: string, userId: string, file: File | Buffer, fileName: string, contentType: string) {
    // Verify user has permission to add images to this trip
    const tripParticipant = await prisma.tripParticipant.findFirst({
      where: {
        tripId,
        userId,
        status: 'ACCEPTED'
      }
    })

    if (!tripParticipant) {
      throw new Error('User not authorized to upload images to this trip')
    }

    // Upload image
    const uploadResult = await this.uploadFile({
      file,
      fileName,
      contentType,
      bucketName: 'trip-images',
      path: `trips/${tripId}`,
      userId
    })

    return uploadResult
  }

  /**
   * Upload trip document and return reference
   */
  async uploadTripDocument(tripId: string, userId: string, file: File | Buffer, fileName: string, contentType: string) {
    // Verify user has permission to add documents to this trip
    const tripParticipant = await prisma.tripParticipant.findFirst({
      where: {
        tripId,
        userId,
        status: 'ACCEPTED'
      }
    })

    if (!tripParticipant) {
      throw new Error('User not authorized to upload documents to this trip')
    }

    // Upload document
    const uploadResult = await this.uploadFile({
      file,
      fileName,
      contentType,
      bucketName: 'trip-documents',
      path: `trips/${tripId}/documents`,
      userId
    })

    return uploadResult
  }

  /**
   * Get storage statistics
   */
  async getStorageStats() {
    const stats = []
    
    for (const bucket of this.buckets) {
      try {
        const files = await this.listFiles(bucket.id, '', 1000)
        const totalSize = files.reduce((sum: number, file: any) => sum + (file.metadata?.size || 0), 0)
        
        stats.push({
          bucket: bucket.name,
          fileCount: files.length,
          totalSize,
          totalSizeMB: Math.round(totalSize / (1024 * 1024) * 100) / 100,
          public: bucket.public,
          allowedTypes: bucket.allowedMimeTypes?.length || 0,
          sizeLimit: bucket.fileSizeLimit
        })
      } catch (error) {
        stats.push({
          bucket: bucket.name,
          error: error instanceof Error ? error.message : String(error)
        })
      }
    }
    
    return {
      buckets: stats,
      totalBuckets: this.buckets.length,
      timestamp: new Date().toISOString()
    }
  }
}

export const storageService = new StorageService()