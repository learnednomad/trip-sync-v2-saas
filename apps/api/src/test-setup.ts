// Test setup file
// Mock environment variables for testing
process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/test_db'
process.env.DIRECT_URL = 'postgresql://test:test@localhost:5432/test_db'
process.env.SUPABASE_URL = 'https://test.supabase.co'
process.env.SUPABASE_ANON_KEY = 'test_anon_key'
process.env.SUPABASE_SERVICE_KEY = 'test_service_key'
process.env.JWT_SECRET = 'test_jwt_secret_32_characters_long'
process.env.ALLOWED_ORIGINS = 'http://localhost:3000'
process.env.PORT = '3001'