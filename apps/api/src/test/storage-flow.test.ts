/**
 * Storage Flow Test
 * Tests the storage endpoints with mobile app API client patterns
 */

import { Hono } from 'hono'
import request from 'supertest'
import { describe, expect, it, beforeAll, afterAll, beforeEach } from '@jest/globals'
import app from '../index'
import { prisma } from '@trip-sync/database'
import { storageService } from '../services/storage'
import { cdnService } from '../services/cdn'

// Test data
const testUser = {
  email: 'storage-test@tripsync.com',
  password: 'SecureTest123!',
  firstName: 'Storage',
  lastName: 'Test'
}

const testFile = {
  avatar: {
    fileName: 'test-avatar.jpg',
    contentType: 'image/jpeg',
    size: 1024 * 50 // 50KB
  },
  tripImage: {
    fileName: 'trip-photo.png',
    contentType: 'image/png',
    size: 1024 * 200 // 200KB
  },
  document: {
    fileName: 'itinerary.pdf',
    contentType: 'application/pdf',
    size: 1024 * 500 // 500KB
  }
}

describe('Storage Flow', () => {
  let testUserId: string
  let accessToken: string
  let testTripId: string

  beforeAll(async () => {
    // Clean up any existing test data
    await cleanup()
  })

  afterAll(async () => {
    // Clean up after tests
    await cleanup()
  })

  async function cleanup() {
    try {
      // Clean up test users from database
      await prisma.user.deleteMany({
        where: {
          email: testUser.email
        }
      })
    } catch (error) {
      console.warn('Cleanup warning:', error)
    }
  }

  async function createTestUser() {
    const response = await request(app.fetch as any)
      .post('/api/v2/auth/register')
      .send(testUser)

    testUserId = response.body.data.user.id
    accessToken = response.body.data.tokens.accessToken
  }

  async function createTestTrip() {
    // Create a test trip in the database
    const trip = await prisma.trip.create({
      data: {
        title: 'Storage Test Trip',
        description: 'Trip for storage testing',
        destination: 'Test Destination',
        startDate: new Date('2024-12-01'),
        endDate: new Date('2024-12-07'),
        ownerId: testUserId,
        status: 'PLANNING'
      }
    })

    // Add user as trip owner
    await prisma.tripParticipant.create({
      data: {
        tripId: trip.id,
        userId: testUserId,
        role: 'OWNER',
        status: 'ACCEPTED'
      }
    })

    testTripId = trip.id
  }

  describe('Storage Configuration', () => {
    it('should return storage configuration', async () => {
      const response = await request(app.fetch as any)
        .get('/api/v2/storage/config')

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('buckets')
      expect(response.body.data).toHaveProperty('cdnUrl')
      expect(response.body.data).toHaveProperty('cdnInfo')
      expect(response.body.data).toHaveProperty('uploadLimits')

      // Verify bucket configurations
      const buckets = response.body.data.buckets
      expect(buckets).toHaveProperty('user-avatars')
      expect(buckets).toHaveProperty('trip-images')
      expect(buckets).toHaveProperty('trip-documents')

      // Verify CDN configuration
      const cdnInfo = response.body.data.cdnInfo
      expect(cdnInfo).toHaveProperty('baseUrl')
      expect(cdnInfo).toHaveProperty('publicBuckets')
      expect(cdnInfo).toHaveProperty('privateBuckets')
      expect(cdnInfo).toHaveProperty('features')
    })

    it('should return CDN information', async () => {
      const response = await request(app.fetch as any)
        .get('/api/v2/storage/cdn/info')

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('baseUrl')
      expect(response.body.data).toHaveProperty('publicBuckets')
      expect(response.body.data).toHaveProperty('privateBuckets')
      expect(response.body.data).toHaveProperty('optimization')
      expect(response.body.data).toHaveProperty('features')
      expect(response.body.data).toHaveProperty('recommendations')
    })
  })

  describe('Storage Initialization', () => {
    beforeEach(async () => {
      if (!testUserId) {
        await createTestUser()
      }
    })

    it('should initialize storage buckets', async () => {
      const response = await request(app.fetch as any)
        .post('/api/v2/storage/initialize')
        .set('Authorization', `Bearer ${accessToken}`)

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('results')
      expect(response.body.data).toHaveProperty('message')

      // Verify buckets were processed
      const results = response.body.data.results
      expect(results).toBeInstanceOf(Array)
      expect(results.length).toBe(3) // Three buckets: avatars, images, documents
    })
  })

  describe('File Upload Endpoints', () => {
    beforeEach(async () => {
      if (!testUserId) {
        await createTestUser()
      }
      if (!testTripId) {
        await createTestTrip()
      }
    })

    it('should handle avatar upload request', async () => {
      const response = await request(app.fetch as any)
        .post('/api/v2/storage/avatar')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          fileName: testFile.avatar.fileName,
          contentType: testFile.avatar.contentType
        })

      expect(response.status).toBe(201)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('message')
      expect(response.body.data).toHaveProperty('userId', testUserId)
      expect(response.body.data).toHaveProperty('fileName', testFile.avatar.fileName)
      expect(response.body.data).toHaveProperty('bucket', 'user-avatars')
    })

    it('should handle trip image upload request', async () => {
      const response = await request(app.fetch as any)
        .post(`/api/v2/storage/trip/${testTripId}/image`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          tripId: testTripId,
          fileName: testFile.tripImage.fileName,
          contentType: testFile.tripImage.contentType
        })

      expect(response.status).toBe(201)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('message')
      expect(response.body.data).toHaveProperty('tripId', testTripId)
      expect(response.body.data).toHaveProperty('fileName', testFile.tripImage.fileName)
      expect(response.body.data).toHaveProperty('bucket', 'trip-images')
    })

    it('should handle trip document upload request', async () => {
      const response = await request(app.fetch as any)
        .post(`/api/v2/storage/trip/${testTripId}/document`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          tripId: testTripId,
          fileName: testFile.document.fileName,
          contentType: testFile.document.contentType
        })

      expect(response.status).toBe(201)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('message')
      expect(response.body.data).toHaveProperty('tripId', testTripId)
      expect(response.body.data).toHaveProperty('fileName', testFile.document.fileName)
      expect(response.body.data).toHaveProperty('bucket', 'trip-documents')
    })

    it('should reject invalid file types', async () => {
      const response = await request(app.fetch as any)
        .post('/api/v2/storage/avatar')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          fileName: 'invalid.exe',
          contentType: 'application/x-executable'
        })

      expect(response.status).toBe(400)
      expect(response.body.success).toBe(false)
      expect(response.body.error.code).toBe('VALIDATION_ERROR')
    })

    it('should reject requests without authentication', async () => {
      const response = await request(app.fetch as any)
        .post('/api/v2/storage/avatar')
        .send({
          fileName: testFile.avatar.fileName,
          contentType: testFile.avatar.contentType
        })

      expect(response.status).toBe(401)
      expect(response.body.success).toBe(false)
      expect(response.body.error.code).toBe('UNAUTHORIZED')
    })
  })

  describe('CDN URL Generation', () => {
    it('should generate public URLs for files', async () => {
      const response = await request(app.fetch as any)
        .post('/api/v2/storage/cdn/url')
        .send({
          bucketName: 'user-avatars',
          filePath: 'user123/avatar.jpg',
          type: 'avatar',
          size: 'md'
        })

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('url')
      expect(response.body.data).toHaveProperty('bucketName', 'user-avatars')
      expect(response.body.data).toHaveProperty('filePath', 'user123/avatar.jpg')
      expect(response.body.data).toHaveProperty('type', 'avatar')
      expect(response.body.data).toHaveProperty('isImage', true)
      expect(response.body.data).toHaveProperty('mimeType')

      // Verify URL format
      const url = response.body.data.url
      expect(url).toContain('/storage/v1/object/public/user-avatars/')
      expect(url).toContain('avatar.jpg')
    })

    it('should generate trip image URLs with srcset', async () => {
      const response = await request(app.fetch as any)
        .post('/api/v2/storage/cdn/url')
        .send({
          bucketName: 'trip-images',
          filePath: 'trips/trip123/photo.jpg',
          type: 'trip-image',
          size: 'large'
        })

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('url')
      expect(response.body.data).toHaveProperty('srcset')
      expect(response.body.data.type).toBe('trip-image')
      expect(response.body.data.isImage).toBe(true)

      // Verify srcset format
      const srcset = response.body.data.srcset
      expect(srcset).toContain('320w')
      expect(srcset).toContain('640w')
      expect(srcset).toContain('768w')
    })

    it('should generate document URLs', async () => {
      const response = await request(app.fetch as any)
        .post('/api/v2/storage/cdn/url')
        .send({
          bucketName: 'trip-documents',
          filePath: 'trips/trip123/documents/itinerary.pdf',
          type: 'document',
          download: true
        })

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('url')
      expect(response.body.data.type).toBe('document')
      expect(response.body.data.isDocument).toBe(true)
      expect(response.body.data.mimeType).toBe('application/pdf')

      // Should not have srcset for documents
      expect(response.body.data).not.toHaveProperty('srcset')
    })
  })

  describe('URL Validation', () => {
    it('should validate file URLs', async () => {
      const testUrls = [
        'https://example.supabase.co/storage/v1/object/public/user-avatars/user123/avatar.jpg',
        'https://example.supabase.co/storage/v1/object/public/trip-images/trips/trip123/photo.png',
        'https://invalid-url.com/not-storage/file.jpg'
      ]

      const response = await request(app.fetch as any)
        .post('/api/v2/storage/cdn/validate')
        .send({ urls: testUrls })

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('results')
      expect(response.body.data).toHaveProperty('totalUrls', 3)
      expect(response.body.data).toHaveProperty('validUrls')
      expect(response.body.data).toHaveProperty('invalidUrls')

      const results = response.body.data.results
      expect(results).toHaveLength(3)

      // First two URLs should be valid Supabase storage URLs
      expect(results[0].valid).toBe(true)
      expect(results[0]).toHaveProperty('bucket')
      expect(results[0]).toHaveProperty('path')

      expect(results[1].valid).toBe(true)
      expect(results[1]).toHaveProperty('bucket')
      expect(results[1]).toHaveProperty('path')

      // Third URL should be invalid
      expect(results[2].valid).toBe(false)
      expect(results[2]).toHaveProperty('error')
    })
  })

  describe('Storage Statistics', () => {
    beforeEach(async () => {
      if (!testUserId) {
        await createTestUser()
      }
    })

    it('should return storage statistics', async () => {
      const response = await request(app.fetch as any)
        .get('/api/v2/storage/stats')
        .set('Authorization', `Bearer ${accessToken}`)

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('buckets')
      expect(response.body.data).toHaveProperty('totalBuckets')
      expect(response.body.data).toHaveProperty('timestamp')

      const buckets = response.body.data.buckets
      expect(buckets).toBeInstanceOf(Array)
      expect(buckets.length).toBe(3)

      // Each bucket should have stats or error info
      buckets.forEach((bucket: any) => {
        expect(bucket).toHaveProperty('bucket')
        // Either has stats or error
        if (bucket.error) {
          expect(bucket).toHaveProperty('error')
        } else {
          expect(bucket).toHaveProperty('fileCount')
          expect(bucket).toHaveProperty('totalSize')
          expect(bucket).toHaveProperty('totalSizeMB')
          expect(bucket).toHaveProperty('public')
        }
      })
    })
  })

  describe('Mobile App Integration Patterns', () => {
    beforeEach(async () => {
      if (!testUserId) {
        await createTestUser()
      }
      if (!testTripId) {
        await createTestTrip()
      }
    })

    it('should match mobile app expected storage config format', async () => {
      const response = await request(app.fetch as any)
        .get('/api/v2/storage/config')

      expect(response.status).toBe(200)

      // Check response format matches mobile app expectations
      expect(response.body).toHaveProperty('success', true)
      expect(response.body).toHaveProperty('data')

      const data = response.body.data
      expect(data).toHaveProperty('buckets')
      expect(data).toHaveProperty('cdnUrl')
      expect(data).toHaveProperty('uploadLimits')

      // Verify upload limits structure for mobile validation
      const limits = data.uploadLimits
      expect(limits).toHaveProperty('maxFileSize')
      expect(limits).toHaveProperty('maxFilesPerUpload')
      expect(limits).toHaveProperty('allowedExtensions')
      expect(limits.allowedExtensions).toBeInstanceOf(Array)
    })

    it('should provide responsive image URLs for mobile optimization', async () => {
      const response = await request(app.fetch as any)
        .post('/api/v2/storage/cdn/url')
        .send({
          bucketName: 'trip-images',
          filePath: 'trips/trip123/photo.jpg',
          type: 'trip-image',
          size: 'medium'
        })

      expect(response.status).toBe(200)
      const data = response.body.data

      // Should provide both URL and srcset for responsive images
      expect(data).toHaveProperty('url')
      expect(data).toHaveProperty('srcset')

      // Verify srcset contains multiple resolutions
      const srcset = data.srcset
      expect(srcset).toContain('320w') // Mobile
      expect(srcset).toContain('640w') // Tablet
      expect(srcset).toContain('768w') // Small desktop
      expect(srcset).toContain('1024w') // Desktop
    })

    it('should handle file upload with mobile-friendly error responses', async () => {
      const response = await request(app.fetch as any)
        .post('/api/v2/storage/avatar')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          fileName: 'test.xyz', // Invalid extension
          contentType: 'application/unknown'
        })

      expect(response.status).toBe(400)
      expect(response.body.success).toBe(false)
      expect(response.body.error).toHaveProperty('code')
      expect(response.body.error).toHaveProperty('message')
      expect(response.body.error).toHaveProperty('timestamp')

      // Error should be descriptive for mobile app handling
      expect(response.body.error.message).toContain('Only JPEG, PNG, and WebP images allowed')
    })

    it('should provide CDN optimization info for mobile apps', async () => {
      const response = await request(app.fetch as any)
        .get('/api/v2/storage/cdn/info')

      expect(response.status).toBe(200)
      const data = response.body.data

      // Verify optimization features are documented
      expect(data).toHaveProperty('features')
      expect(data.features).toHaveProperty('responsiveImages')
      expect(data.features).toHaveProperty('cacheOptimization')
      expect(data.features).toHaveProperty('gzipCompression')

      // Verify recommendations for mobile usage
      expect(data).toHaveProperty('recommendations')
      expect(data.recommendations).toHaveProperty('user-avatars')
      expect(data.recommendations).toHaveProperty('trip-images')
    })
  })
})