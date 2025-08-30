# Backend Repository Initialization Guide

## Overview
This guide provides step-by-step instructions for initializing the Trip Sync v2 backend monorepo with Turborepo, proper version control, and development standards for API, database, and shared packages.

## Prerequisites
- Git installed (v2.30+)
- GitHub CLI installed (optional but recommended)
- Node.js 18+ and pnpm installed
- Docker installed (for local development)
- Supabase CLI installed

## Step 1: Initialize Monorepo Structure

```bash
# Navigate to backend directory
cd trip-sync-saas-v2

# Initialize git repository
git init

# Configure git user (if not globally set)
git config user.name "Your Name"
git config user.email "your.email@example.com"
```

## Step 2: Setup Turborepo Configuration

Create `turbo.json`:

```json
{
  "$schema": "https://turbo.build/schema.json",
  "ui": "tui",
  "tasks": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": [".next/**", "!.next/cache/**", "dist/**"]
    },
    "test": {
      "dependsOn": ["^build"]
    },
    "lint": {},
    "dev": {
      "cache": false,
      "persistent": true
    },
    "db:generate": {
      "cache": false
    },
    "db:migrate": {
      "cache": false
    },
    "db:seed": {
      "cache": false
    }
  },
  "globalEnv": [
    "DATABASE_URL",
    "SUPABASE_URL",
    "SUPABASE_ANON_KEY",
    "SUPABASE_SERVICE_KEY",
    "REDIS_URL",
    "NODE_ENV"
  ]
}
```

Create root `package.json`:

```json
{
  "name": "trip-sync-saas-v2",
  "version": "0.0.1",
  "private": true,
  "workspaces": [
    "apps/*",
    "packages/*"
  ],
  "scripts": {
    "build": "turbo run build",
    "dev": "turbo run dev",
    "test": "turbo run test",
    "lint": "turbo run lint",
    "clean": "turbo run clean",
    "db:generate": "turbo run db:generate",
    "db:migrate": "turbo run db:migrate",
    "db:seed": "turbo run db:seed",
    "docker:up": "docker-compose up -d",
    "docker:down": "docker-compose down"
  },
  "devDependencies": {
    "turbo": "^1.13.0",
    "@types/node": "^20.11.0",
    "typescript": "^5.3.0",
    "prettier": "^3.2.0",
    "eslint": "^8.56.0"
  },
  "engines": {
    "node": ">=18.0.0",
    "pnpm": ">=8.0.0"
  },
  "packageManager": "pnpm@8.15.0"
}
```

## Step 3: Create Workspace Structure

```bash
# Create directory structure
mkdir -p apps/api
mkdir -p apps/web
mkdir -p apps/admin
mkdir -p packages/database
mkdir -p packages/shared
mkdir -p packages/auth
mkdir -p packages/types
```

## Step 4: Configure .gitignore

Create `.gitignore` file:

```gitignore
# Dependencies
node_modules/
.pnp
.pnp.js

# Build outputs
dist/
build/
.next/
.turbo/
.vercel/

# Environment variables
.env
.env*.local
.env.development
.env.staging
.env.production

# Database
*.db
*.sqlite
.wrangler/

# Logs
npm-debug.log*
yarn-debug.log*
yarn-error.log*
pnpm-debug.log*
lerna-debug.log*

# OS
.DS_Store
*.pem
Thumbs.db

# IDEs
.vscode/
.idea/
*.swp
*.swo

# Docker
.dockerignore

# Testing
coverage/
.nyc_output/

# Prisma
prisma/migrations/dev.db*

# Misc
*.tgz
*.tar.gz
.cache/
```

## Step 5: Setup Shared TypeScript Configuration

Create `tsconfig.json` at root:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["dom", "dom.iterable", "ES6"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "forceConsistentCasingInFileNames": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "node",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "baseUrl": ".",
    "paths": {
      "@trip-sync/database": ["./packages/database/src"],
      "@trip-sync/shared": ["./packages/shared/src"],
      "@trip-sync/auth": ["./packages/auth/src"],
      "@trip-sync/types": ["./packages/types/src"]
    }
  },
  "include": ["**/*.ts", "**/*.tsx", "**/*.js", "**/*.jsx"],
  "exclude": ["node_modules", "dist", "build"]
}
```

## Step 6: Create Package Configurations

### Database Package (`packages/database/package.json`):

```json
{
  "name": "@trip-sync/database",
  "version": "0.0.1",
  "private": true,
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "scripts": {
    "db:generate": "prisma generate",
    "db:migrate": "prisma migrate dev",
    "db:deploy": "prisma migrate deploy",
    "db:seed": "tsx src/seed.ts",
    "db:studio": "prisma studio"
  },
  "dependencies": {
    "@prisma/client": "^5.9.0",
    "prisma": "^5.9.0"
  },
  "devDependencies": {
    "tsx": "^4.7.0"
  }
}
```

### Shared Package (`packages/shared/package.json`):

```json
{
  "name": "@trip-sync/shared",
  "version": "0.0.1",
  "private": true,
  "main": "./src/index.ts",
  "types": "./src/index.ts",
  "scripts": {
    "build": "tsc",
    "dev": "tsc --watch",
    "clean": "rm -rf dist"
  },
  "dependencies": {
    "zod": "^3.22.0",
    "date-fns": "^3.3.0"
  }
}
```

### API App (`apps/api/package.json`):

```json
{
  "name": "@trip-sync/api",
  "version": "0.0.1",
  "private": true,
  "scripts": {
    "build": "tsc",
    "dev": "tsx watch src/index.ts",
    "start": "node dist/index.js",
    "clean": "rm -rf dist"
  },
  "dependencies": {
    "@trip-sync/database": "workspace:*",
    "@trip-sync/shared": "workspace:*",
    "@trip-sync/types": "workspace:*",
    "hono": "^4.0.0",
    "@hono/node-server": "^1.8.0",
    "ioredis": "^5.3.0"
  },
  "devDependencies": {
    "tsx": "^4.7.0",
    "@types/node": "^20.11.0"
  }
}
```

## Step 7: Initialize Git with Structure

```bash
# Create initial structure files
touch apps/api/src/index.ts
touch packages/database/src/index.ts
touch packages/shared/src/index.ts
touch packages/types/src/index.ts

# Add all files
git add .

# Create initial commit
git commit -m "feat: initialize monorepo structure with Turborepo

- Setup workspace configuration with apps and packages
- Configure TypeScript with shared paths
- Add database package with Prisma
- Add shared utilities package
- Configure API app with Hono framework
- Setup development scripts and tooling"
```

## Step 8: Setup Remote Repository

```bash
# Create and connect remote repository
gh repo create trip-sync-saas-v2 --private --source=. --remote=origin --push

# Create develop branch
git checkout -b develop
git push -u origin develop

# Return to main
git checkout main
```

## Step 9: Configure Branch Protection

Configure on GitHub (Settings → Branches):

### Main Branch Rules:
- ✅ Require pull request before merging
- ✅ Require approvals (1 minimum)
- ✅ Dismiss stale reviews when new commits are pushed
- ✅ Require status checks to pass before merging
- ✅ Require branches to be up to date before merging
- ✅ Include administrators

### Develop Branch Rules:
- ✅ Require pull request before merging
- ✅ Require status checks to pass before merging

## Step 10: Create PR Template

Create `.github/pull_request_template.md`:

```markdown
## Description
Brief description of changes

## Type of Change
- [ ] Bug fix (non-breaking change fixing an issue)
- [ ] New feature (non-breaking change adding functionality)
- [ ] Breaking change (fix or feature causing existing functionality to not work as expected)
- [ ] Database migration
- [ ] API changes
- [ ] Documentation update

## Affected Packages
- [ ] `@trip-sync/api` - Hono API application
- [ ] `@trip-sync/database` - Prisma database package
- [ ] `@trip-sync/shared` - Shared utilities
- [ ] `@trip-sync/auth` - Authentication package
- [ ] `@trip-sync/types` - Type definitions

## Testing
- [ ] Unit tests pass (`pnpm test`)
- [ ] Integration tests pass
- [ ] Database migrations tested
- [ ] API endpoints tested
- [ ] E2E tests pass (if applicable)

## Database Changes
- [ ] Migration files included
- [ ] Seed data updated (if needed)
- [ ] No breaking schema changes
- [ ] Rollback plan documented

## Deployment
- [ ] Environment variables documented
- [ ] Docker configuration updated (if needed)
- [ ] Infrastructure changes documented

## Checklist
- [ ] Code follows project style guidelines
- [ ] Self-review completed
- [ ] Complex code sections commented
- [ ] Documentation updated
- [ ] No new warnings introduced
- [ ] Dependent changes merged

## Related Issues
Closes #(issue number)
```

## Step 11: Setup Code Owners

Create `.github/CODEOWNERS`:

```
# Default owners
* @trip-sync/backend-team

# Database and migrations
/packages/database/ @trip-sync/database-team @trip-sync/backend-lead

# API endpoints
/apps/api/ @trip-sync/api-team

# Web application
/apps/web/ @trip-sync/frontend-team

# Admin dashboard
/apps/admin/ @trip-sync/admin-team

# Shared packages
/packages/ @trip-sync/backend-team

# Infrastructure
/.github/workflows/ @trip-sync/devops
/docker-compose.yml @trip-sync/devops
/Dockerfile* @trip-sync/devops

# Configuration
/turbo.json @trip-sync/backend-lead
/package.json @trip-sync/backend-lead
/tsconfig.json @trip-sync/backend-lead
```

## Step 12: Configure Workspace Dependencies

Install dependencies:

```bash
# Install root dependencies
pnpm install

# Install workspace dependencies
pnpm install -w @trip-sync/database @trip-sync/shared @trip-sync/types
```

## Step 13: Setup Development Environment

Create `docker-compose.yml` for local development:

```yaml
version: '3.8'

services:
  postgres:
    image: postgres:15-alpine
    restart: unless-stopped
    environment:
      POSTGRES_DB: tripsync
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data

  redis:
    image: redis:7-alpine
    restart: unless-stopped
    ports:
      - "6379:6379"
    volumes:
      - redis_data:/data

  adminer:
    image: adminer
    restart: unless-stopped
    ports:
      - "8080:8080"
    depends_on:
      - postgres

volumes:
  postgres_data:
  redis_data:
```

## Step 14: Create Environment Templates

Create `.env.example`:

```env
# Database
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/tripsync"
DATABASE_DIRECT_URL="postgresql://postgres:postgres@localhost:5432/tripsync"

# Supabase
SUPABASE_URL="your-supabase-url"
SUPABASE_ANON_KEY="your-anon-key"
SUPABASE_SERVICE_KEY="your-service-key"

# Redis
REDIS_URL="redis://localhost:6379"

# API
PORT=3000
NODE_ENV=development

# Auth
JWT_SECRET="your-jwt-secret"
JWT_EXPIRES_IN="7d"

# External Services
SENTRY_DSN="your-sentry-dsn"
```

## Verification Checklist

- [ ] Monorepo structure created with Turborepo
- [ ] All workspace packages configured
- [ ] Git repository initialized with proper .gitignore
- [ ] Remote repository connected
- [ ] Branch protection rules configured
- [ ] PR template and issue templates created
- [ ] Code owners configured
- [ ] Docker development environment ready
- [ ] Environment templates created
- [ ] Dependencies installed and linked

## Next Steps

1. Configure Prisma schema in `packages/database`
2. Setup API endpoints in `apps/api`
3. Create database migrations
4. Setup CI/CD workflows
5. Configure deployment pipelines

## Troubleshooting

### Workspace Linking Issues:
```bash
pnpm install --frozen-lockfile
pnpm build
```

### Docker Issues:
```bash
docker-compose down -v  # Remove volumes
docker-compose up -d
```

### TypeScript Path Resolution:
Ensure `baseUrl` and `paths` are correctly configured in `tsconfig.json` and that packages export proper types.

## Related Documentation
- [Database Setup](./02-database-infrastructure.md)
- [CI/CD Configuration](./05-ci-cd-deployment.md)
- [API Development Guide](../architecture/api-architecture.md)