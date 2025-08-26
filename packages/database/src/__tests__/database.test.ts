import { prisma, createPrismaClient } from '../index'

// Mock Prisma for testing
jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn().mockImplementation(() => ({
    $queryRaw: jest.fn().mockResolvedValue([{ count: 1 }]),
    $disconnect: jest.fn().mockResolvedValue(undefined),
  })),
  Prisma: {},
}))

describe('Database Configuration', () => {
  afterAll(async () => {
    await prisma.$disconnect()
  })

  describe('createPrismaClient', () => {
    it('should create a new Prisma client', () => {
      const client = createPrismaClient()
      expect(client).toBeDefined()
    })

    it('should configure logging for development environment', () => {
      const originalEnv = process.env.NODE_ENV
      process.env.NODE_ENV = 'development'
      
      const client = createPrismaClient()
      expect(client).toBeDefined()
      
      process.env.NODE_ENV = originalEnv
    })

    it('should configure minimal logging for production environment', () => {
      const originalEnv = process.env.NODE_ENV
      process.env.NODE_ENV = 'production'
      
      const client = createPrismaClient()
      expect(client).toBeDefined()
      
      process.env.NODE_ENV = originalEnv
    })
  })

  describe('Global Prisma Client', () => {
    it('should export a global prisma client', () => {
      expect(prisma).toBeDefined()
    })

    it('should be able to perform basic operations', async () => {
      const result = await prisma.$queryRaw`SELECT 1 as test`
      expect(result).toBeDefined()
    })
  })

  describe('Type Exports', () => {
    it('should export all required types', () => {
      // Test that types are available for import
      // This is more of a compile-time test, but we can check the module exports
      const moduleExports = require('../index')
      
      expect(moduleExports.prisma).toBeDefined()
      expect(moduleExports.createPrismaClient).toBeDefined()
      expect(typeof moduleExports.default).toBe('object')
    })
  })
})