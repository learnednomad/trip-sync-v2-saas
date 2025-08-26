# Integration Tests

Comprehensive integration tests for the Trip Sync v2 Core Trip Management Module.

## Overview

These integration tests validate the complete functionality of Task 6 (Integration Testing) from Story Backend-3.1. They test the entire trip management system including caching, real-time updates, participant management, and performance under load.

## Test Suites

### 1. Trip Lifecycle Tests (`trip-lifecycle.test.ts`)
Tests the complete CRUD lifecycle of trips:
- ✅ Create → Read → Update → Delete flow
- ✅ Cache integration during lifecycle operations
- ✅ Error handling for invalid operations
- ✅ Concurrent trip operations performance

### 2. Participant Management Tests (`participant-management.test.ts`)
Tests participant workflows with role-based access control:
- ✅ Invitation flow (creator invites participants)
- ✅ Response flow (participants accept/decline invitations)
- ✅ Role-based permissions (CREATOR, ADMIN, PARTICIPANT)
- ✅ Participant removal and leaving functionality
- ✅ Bulk participant operations

### 3. Real-time Updates Tests (`realtime-updates.test.ts`)
Tests WebSocket-based real-time functionality:
- ✅ WebSocket connection management
- ✅ Trip update broadcasting to all participants
- ✅ Participant change notifications
- ✅ Presence tracking (online/offline status)
- ✅ Cache coordination with real-time updates
- ✅ Connection resilience and reconnection handling
- ✅ Performance under multiple concurrent connections

### 4. Cache Load Testing (`cache-load-testing.test.ts`)
Tests caching behavior under various load scenarios:
- ✅ High-volume concurrent read operations
- ✅ Rapid update and invalidation cycles
- ✅ Bulk participant operations with cache invalidation
- ✅ Memory pressure testing
- ✅ Cache performance metrics validation
- ✅ Cache hit rate optimization

### 5. Mobile API Contract Tests (`mobile-api-contract.test.ts`)
Validates API contract compatibility with mobile app:
- ✅ Response schema validation (Zod schemas)
- ✅ HTTP header requirements for mobile
- ✅ Error response format consistency
- ✅ Pagination support
- ✅ Offline-first friendly data structures
- ✅ Response size optimization for mobile networks
- ✅ API versioning support

### 6. Large Dataset Performance Tests (`large-dataset-performance.test.ts`)
Performance testing with realistic large-scale data:
- ✅ Trip creation with 1000+ user base
- ✅ Bulk participant management (1000+ participants per trip)
- ✅ Trip list performance with large datasets
- ✅ Database consistency under load
- ✅ Memory and resource management
- ✅ Concurrent request handling

## Performance Thresholds

The tests enforce these performance requirements:
- **Trip Creation**: < 2 seconds
- **Bulk Participant Addition**: < 10 seconds for 1000 participants  
- **Trip List Queries**: < 3 seconds with large datasets
- **Trip Details with Participants**: < 1.5 seconds
- **Cache Hit Improvement**: > 50% performance gain
- **Concurrent Requests**: Support 20+ simultaneous users

## Running Integration Tests

### Prerequisites
- PostgreSQL test database
- Redis test instance
- Node.js and npm installed

### Commands

```bash
# Run all integration tests
npm run test:integration

# Run integration tests in watch mode
npm run test:integration:watch

# Run specific test suite
npm run test:integration -- trip-lifecycle.test.ts

# Run all tests (unit + integration)
npm run test:all
```

### Environment Setup

Integration tests use these environment variables:

```bash
NODE_ENV=test
TEST_DATABASE_URL=postgresql://test:test@localhost:5432/trip_sync_test
TEST_REDIS_URL=redis://localhost:6379/1
MOCK_AUTH=true
DISABLE_EXTERNAL_SERVICES=true
```

## Test Data Management

Each test suite:
- Creates fresh test data in `beforeEach`
- Cleans up test data in `afterEach`
- Uses unique identifiers to avoid conflicts
- Isolates cache state between tests

### Large Dataset Tests
- Creates 1000 test users
- Tests with 50+ trips
- Simulates 1000+ participants per trip
- Includes performance monitoring and metrics

## Coverage and Validation

### Acceptance Criteria Validation
✅ **AC 6.1**: Trip lifecycle tests (create → update → delete)
✅ **AC 6.2**: Participant management flows with different roles
✅ **AC 6.3**: Real-time updates across multiple client connections
✅ **AC 6.4**: Caching behavior under various load scenarios
✅ **AC 6.5**: Mobile app API contract compatibility
✅ **AC 6.6**: Performance with large datasets (1000+ participants)

### Integration Points Tested
- Database operations (Prisma ORM)
- Redis caching layer
- WebSocket real-time updates
- HTTP API endpoints
- Authentication and authorization
- Error handling and validation
- Performance monitoring

## Continuous Integration

Integration tests are designed for CI/CD pipelines:
- Configurable timeouts (up to 2 minutes for intensive tests)
- JUnit XML reporting for CI systems
- Parallel test execution where safe
- Resource cleanup on test failure
- Performance regression detection

## Monitoring and Metrics

Tests collect performance metrics:
- Response times for all operations
- Cache hit/miss ratios
- Database query performance
- Memory usage patterns
- Concurrent request handling
- WebSocket connection stability

## Troubleshooting

### Common Issues

1. **Database Connection Errors**
   - Ensure test database is running
   - Check DATABASE_URL environment variable
   - Run database migrations for test environment

2. **Redis Connection Errors**  
   - Ensure Redis test instance is running
   - Check REDIS_URL environment variable
   - Tests fall back to in-memory cache if Redis unavailable

3. **WebSocket Connection Issues**
   - Tests start their own server instance
   - Check for port conflicts
   - Verify Socket.IO client/server compatibility

4. **Performance Test Failures**
   - May indicate system resource constraints
   - Adjust performance thresholds for slower systems
   - Check for background processes affecting performance

5. **Memory Issues**
   - Large dataset tests use significant memory
   - Ensure sufficient system RAM (8GB+ recommended)
   - Tests include memory cleanup procedures

### Debug Mode

Enable verbose logging:
```bash
DEBUG=* npm run test:integration
```

### Test Isolation

If tests interfere with each other:
```bash
npm run test:integration -- --runInBand
```

## Architecture Integration

These tests validate the complete architecture:
- **API Layer**: Hono framework with middleware
- **Cache Layer**: Redis with in-memory fallback
- **Database Layer**: Prisma with PostgreSQL
- **Real-time Layer**: Socket.IO WebSocket connections
- **Security Layer**: JWT authentication and RBAC
- **Validation Layer**: Zod schema validation

The integration tests ensure all components work together correctly under realistic load conditions and provide confidence in the system's reliability and performance.