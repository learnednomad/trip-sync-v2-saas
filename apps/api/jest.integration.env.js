// Environment setup for integration tests
process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://test:test@localhost:5432/trip_sync_test'
process.env.REDIS_URL = process.env.TEST_REDIS_URL || 'redis://localhost:6379/1'
process.env.JWT_SECRET = 'test-jwt-secret-for-integration-tests'
process.env.SUPABASE_URL = 'https://test-project.supabase.co'
process.env.SUPABASE_ANON_KEY = 'test-anon-key'
process.env.SUPABASE_SERVICE_KEY = 'test-service-key'
process.env.ALLOWED_ORIGINS = 'http://localhost:3000,http://localhost:19006'
process.env.PORT = '0' // Let the system assign a random port for tests

// Disable external services during testing
process.env.DISABLE_EXTERNAL_SERVICES = 'true'

// Mock authentication
process.env.MOCK_AUTH = 'true'