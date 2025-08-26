import { env } from '@/config/env'

export interface CDNConfig {
  baseUrl: string
  publicBuckets: string[]
  privateBuckets: string[]
  optimization: {
    imageFormats: string[]
    cacheControl: Record<string, string>
    compression: boolean
  }
}

export interface ImageTransformOptions {
  width?: number
  height?: number
  quality?: number
  format?: 'webp' | 'jpeg' | 'png'
  fit?: 'cover' | 'contain' | 'fill'
}

export interface CDNUrlOptions {
  bucketName: string
  filePath: string
  transform?: ImageTransformOptions
  cacheControl?: string
  download?: boolean
}

export class CDNService {
  private readonly config: CDNConfig

  constructor() {
    this.config = {
      baseUrl: `${env.SUPABASE_URL}/storage/v1/object`,
      publicBuckets: ['user-avatars', 'trip-images'],
      privateBuckets: ['trip-documents'],
      optimization: {
        imageFormats: ['webp', 'jpeg', 'png', 'gif'],
        cacheControl: {
          'user-avatars': 'public, max-age=86400, s-maxage=86400', // 24 hours
          'trip-images': 'public, max-age=86400, s-maxage=86400',  // 24 hours
          'trip-documents': 'private, max-age=3600, s-maxage=3600' // 1 hour
        },
        compression: true
      }
    }
  }

  /**
   * Get CDN URL for public files with optional transformations
   */
  getPublicUrl(options: CDNUrlOptions): string {
    const { bucketName, filePath, transform, cacheControl, download } = options
    
    // Base URL for public files
    let url = `${this.config.baseUrl}/public/${bucketName}/${filePath}`
    
    // Add query parameters for transformations and options
    const params = new URLSearchParams()
    
    // Image transformations (if supported by Supabase in the future)
    if (transform) {
      if (transform.width) params.append('width', transform.width.toString())
      if (transform.height) params.append('height', transform.height.toString())
      if (transform.quality) params.append('quality', transform.quality.toString())
      if (transform.format) params.append('format', transform.format)
      if (transform.fit) params.append('fit', transform.fit)
    }
    
    // Cache control override
    if (cacheControl) {
      params.append('cache-control', cacheControl)
    }
    
    // Force download
    if (download) {
      params.append('download', 'true')
    }
    
    // Add parameters to URL if any exist
    if (params.toString()) {
      url += `?${params.toString()}`
    }
    
    return url
  }

  /**
   * Get optimized image URL with automatic format selection
   */
  getOptimizedImageUrl(bucketName: string, filePath: string, options: ImageTransformOptions = {}): string {
    // Default optimization settings for images
    const optimized: ImageTransformOptions = {
      format: 'webp', // Modern format with better compression
      quality: 85, // Good balance between quality and size
      fit: 'cover',
      ...options
    }
    
    return this.getPublicUrl({
      bucketName,
      filePath,
      transform: optimized
    })
  }

  /**
   * Get avatar URL with standard sizing options
   */
  getAvatarUrl(filePath: string, size: 'sm' | 'md' | 'lg' | 'xl' = 'md'): string {
    const sizes = {
      sm: { width: 32, height: 32 },
      md: { width: 64, height: 64 },
      lg: { width: 128, height: 128 },
      xl: { width: 256, height: 256 }
    }
    
    return this.getOptimizedImageUrl('user-avatars', filePath, {
      ...sizes[size],
      fit: 'cover',
      format: 'webp',
      quality: 90
    })
  }

  /**
   * Get trip image URL with responsive sizing
   */
  getTripImageUrl(filePath: string, size: 'thumbnail' | 'medium' | 'large' | 'full' = 'medium'): string {
    const sizes = {
      thumbnail: { width: 200, height: 150 },
      medium: { width: 400, height: 300 },
      large: { width: 800, height: 600 },
      full: {} // No size constraints
    }
    
    return this.getOptimizedImageUrl('trip-images', filePath, {
      ...sizes[size],
      fit: 'cover',
      format: 'webp',
      quality: 85
    })
  }

  /**
   * Get document download URL
   */
  getDocumentUrl(filePath: string, forceDownload: boolean = false): string {
    return this.getPublicUrl({
      bucketName: 'trip-documents',
      filePath,
      download: forceDownload,
      cacheControl: this.config.optimization.cacheControl['trip-documents']
    })
  }

  /**
   * Generate srcset for responsive images
   */
  generateImageSrcSet(bucketName: string, filePath: string, widths: number[] = [320, 640, 768, 1024, 1280]): string {
    const srcsetEntries = widths.map(width => {
      const url = this.getOptimizedImageUrl(bucketName, filePath, {
        width,
        format: 'webp',
        quality: 85,
        fit: 'cover'
      })
      return `${url} ${width}w`
    })
    
    return srcsetEntries.join(', ')
  }

  /**
   * Get cache control header for bucket
   */
  getCacheControl(bucketName: string): string {
    return this.config.optimization.cacheControl[bucketName] || 'public, max-age=3600'
  }

  /**
   * Check if bucket is public
   */
  isPublicBucket(bucketName: string): boolean {
    return this.config.publicBuckets.includes(bucketName)
  }

  /**
   * Get CDN statistics and performance info
   */
  getCDNInfo() {
    return {
      baseUrl: this.config.baseUrl,
      publicBuckets: this.config.publicBuckets,
      privateBuckets: this.config.privateBuckets,
      optimization: {
        imageFormats: this.config.optimization.imageFormats,
        compressionEnabled: this.config.optimization.compression,
        cacheSettings: this.config.optimization.cacheControl
      },
      features: {
        imageTransformation: false, // Supabase doesn't support this yet
        automaticWebP: false, // Would need to be handled client-side
        responsiveImages: true, // Via srcset generation
        cacheOptimization: true,
        gzipCompression: true // Supabase handles this
      },
      recommendations: {
        'user-avatars': 'Use getAvatarUrl() for consistent sizing',
        'trip-images': 'Use getTripImageUrl() with appropriate size',
        'trip-documents': 'Use getDocumentUrl() with forceDownload for secure access'
      }
    }
  }

  /**
   * Validate file URL format
   */
  validateFileUrl(url: string): { valid: boolean; bucket?: string; path?: string; error?: string } {
    try {
      const urlObj = new URL(url)
      
      // Check if it's a Supabase storage URL
      if (!url.includes('/storage/v1/object/')) {
        return { valid: false, error: 'Not a Supabase storage URL' }
      }
      
      // Extract bucket and path
      const pathParts = urlObj.pathname.split('/')
      const storageIndex = pathParts.findIndex(part => part === 'object')
      
      if (storageIndex === -1) {
        return { valid: false, error: 'Invalid storage URL format' }
      }
      
      const bucket = pathParts[storageIndex + 2] // Skip 'object' and 'public'
      const path = pathParts.slice(storageIndex + 3).join('/')
      
      if (!bucket || !path) {
        return { valid: false, error: 'Missing bucket or path' }
      }
      
      return { valid: true, bucket, path }
    } catch (error) {
      return { valid: false, error: 'Invalid URL format' }
    }
  }

  /**
   * Get file extension from path
   */
  getFileExtension(filePath: string): string {
    return filePath.split('.').pop()?.toLowerCase() || ''
  }

  /**
   * Check if file is an image
   */
  isImageFile(filePath: string): boolean {
    const imageExtensions = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg']
    return imageExtensions.includes(this.getFileExtension(filePath))
  }

  /**
   * Check if file is a document
   */
  isDocumentFile(filePath: string): boolean {
    const docExtensions = ['pdf', 'doc', 'docx', 'txt', 'rtf']
    return docExtensions.includes(this.getFileExtension(filePath))
  }

  /**
   * Get appropriate MIME type for file
   */
  getMimeType(filePath: string): string {
    const extension = this.getFileExtension(filePath)
    
    const mimeTypes: Record<string, string> = {
      'jpg': 'image/jpeg',
      'jpeg': 'image/jpeg', 
      'png': 'image/png',
      'webp': 'image/webp',
      'gif': 'image/gif',
      'pdf': 'application/pdf',
      'doc': 'application/msword',
      'docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'txt': 'text/plain'
    }
    
    return mimeTypes[extension] || 'application/octet-stream'
  }
}

export const cdnService = new CDNService()