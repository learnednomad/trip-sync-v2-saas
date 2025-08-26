# Trip Sync SaaS v2 - Backend & Web Monorepo

## ⚠️ Documentation Notice

The PRD documents previously stored in this folder have been consolidated into the main documentation structure for better organization and to avoid duplication.

## 📚 Current Documentation Location

All project documentation is now centralized in the `/docs` folder:

### Product Requirements
- **[Admin Dashboard PRD](../docs/ADMIN_DASHBOARD_PRD.md)** - Complete admin dashboard requirements
- **[Web Application PRD](../docs/WEB_APP_PRD.md)** - Public-facing web app requirements
- **[Backend API Architecture](../docs/architecture/12-backend-services-architecture.md)** - Backend services design
- **[Database Schemas](../docs/architecture/17-database-schemas.md)** - Complete data model
- **[API Specifications](../docs/architecture/16-api-specifications-detailed.md)** - Detailed API documentation

### Master Documentation
- **[Documentation Index](../DOCUMENTATION_INDEX.md)** - Complete documentation structure
- **[Master PRD](../docs/prd/index.md)** - Comprehensive product requirements

## 🏗️ Repository Structure

This monorepo will contain:
```
trip-sync-saas-v2/
├── apps/
│   ├── web/           # Next.js public web application
│   ├── dashboard/     # Next.js admin dashboard
│   └── api/           # Hono + Prisma backend API
├── packages/
│   ├── database/      # Prisma schemas and migrations
│   ├── shared/        # Shared utilities and types
│   └── ui/            # Shared UI components
├── workers/           # Background job workers (BullMQ)
└── infrastructure/    # IaC and deployment configs
```

## 🚀 Getting Started

### Prerequisites
- Node.js 18+
- pnpm 8+
- PostgreSQL 14+ (or Supabase account)
- Redis (for queues and caching)

### Development Setup
```bash
# Install dependencies
pnpm install

# Set up environment variables
cp .env.example .env

# Run database migrations
pnpm db:migrate

# Start development servers
pnpm dev
```

### Available Scripts
- `pnpm dev` - Start all services in development mode
- `pnpm build` - Build all applications
- `pnpm test` - Run test suite
- `pnpm lint` - Lint codebase
- `pnpm db:migrate` - Run database migrations
- `pnpm db:seed` - Seed database with sample data

## 📋 Current Development Status

The backend and web components are in the planning phase. Active development is currently focused on the mobile application (Epic 1).

### Next Steps
1. Set up monorepo structure with Turborepo
2. Initialize Next.js applications (web & dashboard)
3. Set up Hono API with Prisma
4. Implement authentication service
5. Create shared component library

## 🔗 Related Resources

- [Mobile App Repository](../trip-sync-mobile-v2/)
- [Architecture Documentation](../docs/architecture/)
- [Development Guidelines](../docs/DEVELOPER_ONBOARDING.md)
- [API Specifications](../docs/architecture/16-api-specifications-detailed.md)

---

**Note**: The duplicate PRD files (BackendAPI_PRD.md, Dashboard_PRD.md, WebApp_PRD.md) have been removed to prevent confusion. Please refer to the centralized documentation in `/docs` for all requirements and specifications.