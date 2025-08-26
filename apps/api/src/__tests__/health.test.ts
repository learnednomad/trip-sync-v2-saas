import { describe, it, expect, beforeAll, afterAll } from '@jest/globals'
import app from '../index'

describe('API Health Endpoints', () => {
  describe('GET /health', () => {
    it('should return health status', async () => {
      const req = new Request('http://localhost/health')
      const res = await app.fetch(req)
      
      expect(res.status).toBe(200)
      
      const data = await res.json()
      expect(data).toHaveProperty('status')
      expect(data).toHaveProperty('timestamp')
      expect(data).toHaveProperty('environment')
      expect(data).toHaveProperty('services')
      expect(data).toHaveProperty('version')
      
      expect(data.services).toHaveProperty('database')
      expect(data.services).toHaveProperty('prisma')
    })
  })

  describe('GET /api/v2/info', () => {
    it('should return API information', async () => {
      const req = new Request('http://localhost/api/v2/info')
      const res = await app.fetch(req)
      
      expect(res.status).toBe(200)
      
      const data = await res.json()
      expect(data).toHaveProperty('name', 'Trip Sync API')
      expect(data).toHaveProperty('version', '2.0.0')
      expect(data).toHaveProperty('description', 'Trip Sync v2 Backend API')
      expect(data).toHaveProperty('environment')
      expect(data).toHaveProperty('timestamp')
    })
  })

  describe('404 Handler', () => {
    it('should return 404 for non-existent endpoints', async () => {
      const req = new Request('http://localhost/non-existent-endpoint')
      const res = await app.fetch(req)
      
      expect(res.status).toBe(404)
      
      const data = await res.json()
      expect(data).toHaveProperty('success', false)
      expect(data).toHaveProperty('error')
      expect(data.error).toHaveProperty('code', 'NOT_FOUND')
      expect(data.error).toHaveProperty('message')
      expect(data.error).toHaveProperty('timestamp')
      expect(data.error).toHaveProperty('path')
    })
  })

  describe('CORS Headers', () => {
    it('should include CORS headers in responses', async () => {
      const req = new Request('http://localhost/api/v2/info', {
        headers: {
          'Origin': 'http://localhost:3000'
        }
      })
      const res = await app.fetch(req)
      
      expect(res.status).toBe(200)
      expect(res.headers.get('access-control-allow-origin')).toBeTruthy()
    })
  })
})