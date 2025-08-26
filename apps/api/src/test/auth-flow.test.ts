/**
 * Authentication Flow Test
 * Tests the authentication endpoints with mobile app API client patterns
 */

import { Hono } from 'hono'
import request from 'supertest'
import { describe, expect, it, beforeAll, afterAll, beforeEach } from '@jest/globals'
import app from '../index'
import { prisma } from '@trip-sync/database'
import { supabaseAdmin } from '../config/supabase'

// Test data
const testUser = {
  email: 'test@tripsync.com',
  password: 'SecureTest123!',
  firstName: 'Test',
  lastName: 'User'
}

const testAuth0Token = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJhdXRoMHw2NzUxMmRiMjUyNDVlM2JjOGYwMmE3ZjIiLCJlbWFpbCI6InRlc3RhdXRoMEBleGFtcGxlLmNvbSIsImVtYWlsX3ZlcmlmaWVkIjp0cnVlLCJuYW1lIjoiQXV0aDAgVGVzdCBVc2VyIiwiZ2l2ZW5fbmFtZSI6IkF1dGgwIiwiZmFtaWx5X25hbWUiOiJVc2VyIiwiaWF0IjoxNTE2MjM5MDIyLCJleHAiOjk5OTk5OTk5OTl9.testSignature'

describe('Authentication Flow', () => {
  let testUserId: string
  let accessToken: string
  let refreshToken: string

  beforeAll(async () => {
    // Clean up any existing test data
    await cleanup()
  })

  afterAll(async () => {
    // Clean up after tests
    await cleanup()
  })

  beforeEach(async () => {
    // Reset tokens for each test
    accessToken = ''
    refreshToken = ''
  })

  async function cleanup() {
    try {
      // Clean up test users from database
      await prisma.user.deleteMany({
        where: {
          OR: [
            { email: testUser.email },
            { email: 'testauth0@example.com' }
          ]
        }
      })
      
      // Note: Supabase users would need to be cleaned up via admin API
      // in a real test environment
    } catch (error) {
      console.warn('Cleanup warning:', error)
    }
  }

  describe('Server Configuration', () => {
    it('should return server health status', async () => {
      const response = await request(app.fetch as any)
        .get('/health')

      expect(response.status).toBe(200)
      expect(response.body.status).toBe('healthy')
    })

    it('should return API version info', async () => {
      const response = await request(app.fetch as any)
        .get('/api/v2/info')

      expect(response.status).toBe(200)
      expect(response.body.name).toBe('Trip Sync API')
      expect(response.body.version).toBe('2.0.0')
    })

    it('should return JWT configuration', async () => {
      const response = await request(app.fetch as any)
        .get('/api/v2/auth/config')

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('tokenExpiration')
      expect(response.body.data).toHaveProperty('issuer')
      expect(response.body.data).toHaveProperty('audience')
      expect(response.body.data.tokenExpiration).toHaveProperty('accessToken')
      expect(response.body.data.tokenExpiration).toHaveProperty('refreshToken')
    })
  })

  describe('User Registration', () => {
    it('should register a new user successfully', async () => {
      const response = await request(app.fetch as any)
        .post('/api/v2/auth/register')
        .send(testUser)

      expect(response.status).toBe(201)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('user')
      expect(response.body.data).toHaveProperty('tokens')
      expect(response.body.data.user.email).toBe(testUser.email)
      expect(response.body.data.user.firstName).toBe(testUser.firstName)
      expect(response.body.data.tokens).toHaveProperty('accessToken')
      expect(response.body.data.tokens).toHaveProperty('refreshToken')

      // Store for later tests
      testUserId = response.body.data.user.id
      accessToken = response.body.data.tokens.accessToken
      refreshToken = response.body.data.tokens.refreshToken
    })

    it('should reject registration with invalid email', async () => {
      const response = await request(app.fetch as any)
        .post('/api/v2/auth/register')
        .send({
          ...testUser,
          email: 'invalid-email'
        })

      expect(response.status).toBe(400)
      expect(response.body.success).toBe(false)
    })

    it('should reject registration with weak password', async () => {
      const response = await request(app.fetch as any)
        .post('/api/v2/auth/register')
        .send({
          ...testUser,
          email: 'another@example.com',
          password: '123'
        })

      expect(response.status).toBe(400)
      expect(response.body.success).toBe(false)
    })
  })

  describe('User Authentication', () => {
    beforeEach(async () => {
      // Ensure user exists for login tests
      if (!testUserId) {
        const response = await request(app.fetch as any)
          .post('/api/v2/auth/register')
          .send(testUser)
        
        testUserId = response.body.data.user.id
        accessToken = response.body.data.tokens.accessToken
        refreshToken = response.body.data.tokens.refreshToken
      }
    })

    it('should login with valid credentials', async () => {
      const response = await request(app.fetch as any)
        .post('/api/v2/auth/login')
        .send({
          email: testUser.email,
          password: testUser.password
        })

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('user')
      expect(response.body.data).toHaveProperty('tokens')
      expect(response.body.data.user.email).toBe(testUser.email)
      expect(response.body.data.tokens).toHaveProperty('accessToken')
      expect(response.body.data.tokens).toHaveProperty('refreshToken')
    })

    it('should reject login with invalid credentials', async () => {
      const response = await request(app.fetch as any)
        .post('/api/v2/auth/login')
        .send({
          email: testUser.email,
          password: 'wrongpassword'
        })

      expect(response.status).toBe(401)
      expect(response.body.success).toBe(false)
      expect(response.body.error.code).toBe('INVALID_CREDENTIALS')
    })
  })

  describe('Token Management', () => {
    beforeEach(async () => {
      // Ensure we have tokens for token tests
      if (!accessToken) {
        const response = await request(app.fetch as any)
          .post('/api/v2/auth/login')
          .send({
            email: testUser.email,
            password: testUser.password
          })
        
        accessToken = response.body.data.tokens.accessToken
        refreshToken = response.body.data.tokens.refreshToken
      }
    })

    it('should verify valid token', async () => {
      const response = await request(app.fetch as any)
        .post('/api/v2/auth/verify')
        .send({ token: accessToken })

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data.valid).toBe(true)
      expect(response.body.data).toHaveProperty('user')
    })

    it('should check token expiration status', async () => {
      const response = await request(app.fetch as any)
        .post('/api/v2/auth/token/check')
        .send({ token: accessToken })

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('valid')
      expect(response.body.data).toHaveProperty('expired')
      expect(response.body.data).toHaveProperty('shouldRefresh')
      expect(response.body.data).toHaveProperty('serverTime')
    })

    it('should refresh tokens', async () => {
      const response = await request(app.fetch as any)
        .post('/api/v2/auth/refresh')
        .send({ refreshToken })

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('accessToken')
      expect(response.body.data).toHaveProperty('refreshToken')
      expect(response.body.data).toHaveProperty('expiresIn')
    })
  })

  describe('Protected Endpoints', () => {
    beforeEach(async () => {
      // Ensure we have tokens for protected route tests
      if (!accessToken) {
        const response = await request(app.fetch as any)
          .post('/api/v2/auth/login')
          .send({
            email: testUser.email,
            password: testUser.password
          })
        
        accessToken = response.body.data.tokens.accessToken
        refreshToken = response.body.data.tokens.refreshToken
      }
    })

    it('should access protected route with valid token', async () => {
      const response = await request(app.fetch as any)
        .get('/api/v2/auth/me')
        .set('Authorization', `Bearer ${accessToken}`)

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('user')
      expect(response.body.data.user.email).toBe(testUser.email)
    })

    it('should reject access without token', async () => {
      const response = await request(app.fetch as any)
        .get('/api/v2/auth/me')

      expect(response.status).toBe(401)
      expect(response.body.success).toBe(false)
      expect(response.body.error.code).toBe('UNAUTHORIZED')
    })

    it('should reject access with invalid token', async () => {
      const response = await request(app.fetch as any)
        .get('/api/v2/auth/me')
        .set('Authorization', 'Bearer invalid_token')

      expect(response.status).toBe(401)
      expect(response.body.success).toBe(false)
      expect(response.body.error.code).toBe('UNAUTHORIZED')
    })
  })

  describe('Auth0 Migration (Infrastructure Test)', () => {
    it('should return migration readiness status', async () => {
      const response = await request(app.fetch as any)
        .get('/api/v2/auth/migrate/status')

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('ready')
      expect(response.body.data).toHaveProperty('message')
      expect(response.body.data.ready).toBe(true)
    })

    it('should handle Auth0 migration request (infrastructure test)', async () => {
      // Note: This is testing the endpoint infrastructure
      // In a real scenario, this would fail because the token is a test token
      const response = await request(app.fetch as any)
        .post('/api/v2/auth/migrate/auth0')
        .send({
          auth0Token: testAuth0Token,
          deviceId: 'test-device',
          deviceName: 'Test Device'
        })

      // We expect this to fail with our test token, but the endpoint should exist
      expect(response.status).toBe(400)
      expect(response.body.success).toBe(false)
      expect(response.body.error.code).toBe('MIGRATION_FAILED')
    })

    it('should check user migration status', async () => {
      const response = await request(app.fetch as any)
        .post('/api/v2/auth/migrate/check')
        .send({
          auth0Id: 'auth0|test123'
        })

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('migrated')
      expect(response.body.data.migrated).toBe(false) // No existing migration
    })
  })

  describe('Password Management', () => {
    it('should request password reset', async () => {
      const response = await request(app.fetch as any)
        .post('/api/v2/auth/password/reset')
        .send({
          email: testUser.email
        })

      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
      expect(response.body.data).toHaveProperty('message')
    })

    it('should handle password reset for non-existent email', async () => {
      const response = await request(app.fetch as any)
        .post('/api/v2/auth/password/reset')
        .send({
          email: 'nonexistent@example.com'
        })

      // Should return success for security (don't reveal user existence)
      expect(response.status).toBe(200)
      expect(response.body.success).toBe(true)
    })
  })

  describe('Mobile App Integration Patterns', () => {
    it('should handle mobile app registration flow', async () => {
      const mobileUser = {
        email: 'mobile@tripsync.com',
        password: 'MobileTest123!',
        firstName: 'Mobile',
        lastName: 'User',
        acceptTerms: true,
        marketingConsent: false
      }

      // Step 1: Register
      const registerResponse = await request(app.fetch as any)
        .post('/api/v2/auth/register')
        .send(mobileUser)

      expect(registerResponse.status).toBe(201)
      const { accessToken: mobileAccessToken, refreshToken: mobileRefreshToken } = registerResponse.body.data.tokens

      // Step 2: Verify token works
      const verifyResponse = await request(app.fetch as any)
        .get('/api/v2/auth/me')
        .set('Authorization', `Bearer ${mobileAccessToken}`)

      expect(verifyResponse.status).toBe(200)
      expect(verifyResponse.body.data.user.email).toBe(mobileUser.email)

      // Step 3: Check if token needs refresh
      const checkResponse = await request(app.fetch as any)
        .post('/api/v2/auth/token/check')
        .send({ token: mobileAccessToken })

      expect(checkResponse.status).toBe(200)
      expect(checkResponse.body.data.valid).toBe(true)

      // Step 4: Refresh token
      const refreshResponse = await request(app.fetch as any)
        .post('/api/v2/auth/refresh')
        .send({ refreshToken: mobileRefreshToken })

      expect(refreshResponse.status).toBe(200)
      expect(refreshResponse.body.data).toHaveProperty('accessToken')

      // Cleanup
      await prisma.user.delete({
        where: { email: mobileUser.email }
      })
    })

    it('should match mobile app expected response format', async () => {
      const response = await request(app.fetch as any)
        .post('/api/v2/auth/login')
        .send({
          email: testUser.email,
          password: testUser.password
        })

      expect(response.status).toBe(200)
      
      // Check response format matches mobile app expectations
      expect(response.body).toHaveProperty('success', true)
      expect(response.body).toHaveProperty('data')
      expect(response.body.data).toHaveProperty('user')
      expect(response.body.data).toHaveProperty('tokens')
      
      // User object format
      expect(response.body.data.user).toHaveProperty('id')
      expect(response.body.data.user).toHaveProperty('email')
      expect(response.body.data.user).toHaveProperty('firstName')
      expect(response.body.data.user).toHaveProperty('lastName')
      expect(response.body.data.user).toHaveProperty('roles')
      
      // Token object format (matching mobile app's TokenType)
      expect(response.body.data.tokens).toHaveProperty('accessToken')
      expect(response.body.data.tokens).toHaveProperty('refreshToken')
      expect(response.body.data.tokens).toHaveProperty('expiresIn')
      
      // Token types should be strings
      expect(typeof response.body.data.tokens.accessToken).toBe('string')
      expect(typeof response.body.data.tokens.refreshToken).toBe('string')
      expect(typeof response.body.data.tokens.expiresIn).toBe('number')
    })
  })
})