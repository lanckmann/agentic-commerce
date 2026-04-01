# Contributing to Agentic Commerce Engine

Thank you for your interest in contributing! This document provides guidelines and instructions for getting started with development.

## Table of Contents

- [Prerequisites](#prerequisites)
- [Development Setup](#development-setup)
- [Project Structure](#project-structure)
- [Branching Strategy](#branching-strategy)
- [Commit Message Format](#commit-message-format)
- [Pull Request Process](#pull-request-process)
- [Testing](#testing)
- [Code Style](#code-style)
- [Internationalization (i18n)](#internationalization-i18n)
- [Common Issues](#common-issues)

## Prerequisites

Before you begin, ensure you have the following installed:

- **Node.js** 20.x or higher (LTS recommended)
- **npm** 10.x or higher
- **Git** 2.40 or higher
- **Redis** 7.0 or higher (for local caching and session management)
- **Shopify Partner Account** (for API access and testing)

To check your versions, run:
```bash
node --version
npm --version
git --version
redis-cli --version
```

## Development Setup

### 1. Clone the Repository

```bash
git clone https://github.com/your-org/agentic-commerce-engine.git
cd agentic-commerce-engine
```

### 2. Install Dependencies

```bash
npm install
```

This will install all required packages for both backend and frontend.

### 3. Environment Configuration

Create a `.env.local` file in the project root with the following variables:

```env
# Shopify Configuration
SHOPIFY_API_KEY=your_api_key
SHOPIFY_API_SECRET=your_api_secret
SHOPIFY_REDIRECT_URI=http://localhost:3000/oauth/callback

# OAuth & Security
OAUTH_CLIENT_ID=your_client_id
OAUTH_CLIENT_SECRET=your_client_secret
SESSION_SECRET=generate_a_random_string

# Redis Configuration
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_DB=0

# AI Services
ANTHROPIC_API_KEY=your_anthropic_key

# Environment
NODE_ENV=development
PORT=3000
```

**Note:** Never commit `.env.local` to version control. Use `.env.example` for template reference.

### 4. Start Redis

```bash
redis-server
# In a new terminal window, you can verify it's running:
redis-cli ping  # Should return "PONG"
```

### 5. Start Development Server

```bash
npm run dev
```

This will start both the backend (port 3000) and frontend development servers in parallel.

The application will be available at `http://localhost:3000`.

## Project Structure

```
agentic-commerce-engine/
├── src/
│   ├── server/
│   │   ├── mcp/               # MCP Server implementation (10 tools)
│   │   ├── auth/              # OAuth 2.0 + PKCE authentication
│   │   ├── routes/            # Express API routes
│   │   │   ├── merchant/      # Merchant dashboard endpoints
│   │   │   └── admin/         # Admin management endpoints
│   │   ├── middleware/        # Express middleware (auth, validation, rate limiting)
│   │   ├── services/          # Business logic (Shopify, Redis, AI)
│   │   ├── webhooks/          # Webhook handlers
│   │   ├── utils/             # Utility functions
│   │   └── server.ts          # Express app entry point
│   ├── client/
│   │   ├── pages/             # React components (13 pages)
│   │   ├── components/        # Reusable UI components
│   │   ├── hooks/             # Custom React hooks
│   │   ├── stores/            # State management
│   │   ├── utils/             # Client utilities
│   │   ├── styles/            # Global styles
│   │   ├── i18n.ts            # i18n configuration
│   │   └── App.tsx            # Root component
│   └── shared/
│       ├── types/             # Shared TypeScript types
│       ├── schemas/           # Zod validation schemas
│       └── constants/         # Shared constants
├── tests/
│   ├── unit/                  # Unit tests
│   ├── api/                   # API integration tests
│   └── e2e/                   # End-to-end tests
├── docs/
│   ├── API.md                 # API documentation
│   ├── SECURITY.md            # Security policy
│   └── ARCHITECTURE.md        # Technical architecture
├── .eslintrc.json             # ESLint configuration
├── .prettierrc.json           # Prettier configuration
├── tsconfig.json              # TypeScript configuration
├── package.json
└── README.md
```

## Branching Strategy

We follow a simplified Git Flow strategy:

### Branch Naming Conventions

- **Feature branches**: `feature/short-description`
  - Example: `feature/add-loyalty-dashboard`

- **Bug fix branches**: `fix/short-description`
  - Example: `fix/cart-calculation-error`

- **Documentation branches**: `docs/short-description`
  - Example: `docs/api-endpoint-guide`

- **Refactor branches**: `refactor/short-description`
  - Example: `refactor/auth-middleware`

### Branch Rules

- Branch from `develop` for new work
- All branches must be up-to-date with `develop` before PR submission
- Use `git rebase` instead of `git merge` to keep history clean
- Delete branch after merge is complete

## Commit Message Format

We use **Conventional Commits** to structure commit messages:

```
<type>(<scope>): <subject>

<body>

<footer>
```

### Types

- **feat**: A new feature
- **fix**: A bug fix
- **docs**: Documentation changes
- **style**: Code style changes (formatting, missing semicolons, etc.)
- **refactor**: Code refactoring without feature change
- **perf**: Performance improvements
- **test**: Adding or updating tests
- **chore**: Build, dependency, or tooling changes

### Scope

Optional scope indicating the area of the codebase affected:
- `auth`, `api`, `ui`, `mcp`, `cache`, `shopify`, etc.

### Examples

```
feat(cart): add coupon code validation

- Validate coupon format and expiration
- Apply discount to cart total
- Show validation errors to user

Closes #123
```

```
fix(auth): prevent PKCE state parameter reuse

Added state parameter validation in token exchange flow
to prevent authorization code reuse attacks.

Closes #456
```

```
docs(api): update endpoint documentation

Added rate limiting details to API.md for all merchant routes.
```

## Pull Request Process

### Before Submitting

1. **Update your branch** with latest changes from `develop`:
   ```bash
   git fetch origin
   git rebase origin/develop
   ```

2. **Run all checks locally**:
   ```bash
   npm run lint      # Check code style
   npm run build     # Build for production
   npm test          # Run unit tests
   npm run test:api  # Run API tests
   ```

3. **Review your own code** before requesting review

### PR Guidelines

- **Title**: Use the format `[TYPE] Short description` (e.g., `[FEAT] Add loyalty dashboard`)
- **Description**: Include:
  - What problem does this PR solve?
  - How does it solve it?
  - Any breaking changes?
  - Screenshots for UI changes
  - Checklist of testing performed

### Template

```markdown
## Description
Brief description of changes

## Related Issue
Closes #123

## Type of Change
- [ ] Bug fix
- [ ] New feature
- [ ] Breaking change
- [ ] Documentation update

## Testing
- [ ] Unit tests added/updated
- [ ] API tests passed
- [ ] Manual testing completed
- [ ] No new warnings generated

## Checklist
- [ ] Code follows style guidelines
- [ ] Comments added for complex logic
- [ ] Documentation updated
- [ ] All tests passing
- [ ] Rebased onto develop
```

### Review Process

- Minimum 2 approvals required before merge
- All CI checks must pass
- No merge conflicts
- Code coverage maintained or improved

## Testing

### Running Tests

```bash
# Run all tests
npm test

# Run tests in watch mode (recommended during development)
npm test -- --watch

# Run API/integration tests
npm run test:api

# Run end-to-end tests
npm run test:e2e

# Run tests with coverage report
npm test -- --coverage
```

### Writing Tests

- Unit tests in `tests/unit/`
- API tests in `tests/api/`
- E2E tests in `tests/e2e/`
- Use `.test.ts` or `.spec.ts` file extensions
- Target minimum 80% code coverage

Example test:
```typescript
import { describe, it, expect, beforeEach } from 'vitest';
import { createCart } from '@/server/services/cart';

describe('Cart Service', () => {
  beforeEach(() => {
    // Setup
  });

  it('should create a cart with valid input', async () => {
    const result = await createCart({ customerId: '123' });
    expect(result).toBeDefined();
    expect(result.id).toBeTruthy();
  });
});
```

## Code Style

### Linting and Formatting

```bash
# Check for style violations
npm run lint

# Automatically fix style violations
npm run lint:fix

# Format code with Prettier
npm run format

# Format and stage changes
npm run format:staged
```

### ESLint Rules

Key rules enforced:
- No unused variables
- No console.log in production code
- Type safety with TypeScript strict mode
- Import statement organization

### Prettier Configuration

- 2-space indentation
- Single quotes for strings
- Trailing commas where valid
- Line length: 100 characters

### Best Practices

- Use TypeScript for all new code
- Avoid `any` types; use proper interfaces
- Keep functions small and focused (under 50 lines)
- Add JSDoc comments for public APIs
- Use descriptive variable names
- Handle errors explicitly

## Internationalization (i18n)

All user-facing strings must support i18n.

### Adding Translatable Strings

1. **In React components**, use the `useI18n()` hook:
   ```typescript
   import { useI18n } from '@/client/hooks/useI18n';

   export function MyComponent() {
     const t = useI18n();
     return <h1>{t('dashboard.welcome')}</h1>;
   }
   ```

2. **Add translation keys** to `src/client/i18n.ts`:
   ```typescript
   export const translations = {
     en: {
       dashboard: {
         welcome: 'Welcome to your dashboard',
       },
     },
     fr: {
       dashboard: {
         welcome: 'Bienvenue sur votre tableau de bord',
       },
     },
   };
   ```

### Translation Management

- **Never hardcode strings** in the UI
- Keys should be hierarchical: `section.subsection.key`
- Maintain both EN and FR translations simultaneously
- Use translation management tool or spreadsheet for large updates

## Common Issues

### Redis Connection Fails

**Problem**: `Error: ECONNREFUSED 127.0.0.1:6379`

**Solution**:
```bash
# Start Redis server
redis-server

# Verify connection
redis-cli ping
```

### OAuth Configuration Issues

**Problem**: `Invalid redirect URI`

**Solution**: Ensure `SHOPIFY_REDIRECT_URI` in `.env.local` matches your Shopify app settings exactly.

### Tests Failing Locally but Passing in CI

**Problem**: Different Node/npm versions

**Solution**:
```bash
nvm use  # Use the version specified in .nvmrc
npm ci   # Use clean install instead of npm install
```

### Type Errors After Pulling

**Problem**: TypeScript compilation errors

**Solution**:
```bash
npm install              # Update dependencies
npm run build            # Rebuild
npm run type-check       # Run TypeScript checker
```

## Getting Help

- Check existing GitHub issues
- Review documentation in `/docs`
- Ask in project Slack channel
- Submit a discussion in GitHub Discussions

## Code of Conduct

Please note that this project is released with a [Contributor Code of Conduct](CODE_OF_CONDUCT.md). By participating in this project you agree to abide by its terms.

Thank you for contributing!
