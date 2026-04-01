# ESLint + Prettier + Husky Configuration

This project is configured with ESLint, Prettier, and Husky for automated code quality and formatting checks on every commit.

## Configuration Files

### 1. ESLint Configuration (`.eslintrc.json`)
- Enforces code quality and best practices
- Configured for both Node.js and Browser environments
- ES2021 features enabled
- Warns on console usage (except `console.warn` and `console.error`)
- Will use TypeScript parser when ESLint v8+ dependencies are installed

### 2. Prettier Configuration (`.prettierrc`)
- Consistent code formatting across the project
- Settings:
  - Semi-colons: enabled
  - Trailing commas: ES5 style
  - Single quotes: enabled
  - Print width: 100 characters
  - Tab width: 2 spaces
  - Arrow parens: always

### 3. Lint-Staged Configuration (`.lintstagedrc.json`)
- Runs ESLint and Prettier on staged files before commit
- Applies to:
  - TypeScript/JavaScript files: `eslint --fix` and `prettier --write`
  - JSON/Markdown/YAML files: `prettier --write`

### 4. Husky Hooks (`.husky/`)
- Pre-commit hook that runs lint-staged
- Prevents commits with code quality issues
- Hook file: `.husky/pre-commit`
- Helper script: `.husky/_/husky.sh`

### 5. Ignore Files
- `.eslintignore`: Directories/files to skip during linting
- `.prettierignore`: Directories/files to skip during formatting

## Installation

### Root Dependencies
The root `package.json` includes:
- `eslint@^8.56.0` - Core linter
- `@typescript-eslint/parser@^6.0.0` - TypeScript support for ESLint
- `@typescript-eslint/eslint-plugin@^6.0.0` - TypeScript-specific rules
- `prettier@^3.2.5` - Code formatter
- `husky@^9.0.11` - Git hooks manager
- `lint-staged@^15.2.2` - Run linters on staged files
- `eslint-plugin-react@^7.34.1` - React linting rules (optional)
- `eslint-plugin-react-hooks@^4.6.0` - React hooks rules (optional)

### Frontend Dependencies
The frontend `package.json` includes the same tools configured for React + TypeScript + Vite.

### Setup Instructions

1. **Install dependencies:**
   ```bash
   npm install
   cd frontend && npm install && cd ..
   ```

2. **Initialize Husky (if not already done):**
   ```bash
   npx husky install
   ```

3. **Make the pre-commit hook executable:**
   ```bash
   chmod +x .husky/pre-commit
   ```

## Usage

### Running Linters Manually

**ESLint:**
```bash
# Check files
npx eslint src/ frontend/src/

# Check with TypeScript support (requires dependencies)
npx eslint --ext .ts,.tsx src/ frontend/src/

# Fix issues automatically
npx eslint --fix src/ frontend/src/
```

**Prettier:**
```bash
# Check formatting
npx prettier --check .

# Format files
npx prettier --write .
```

**Lint-Staged:**
```bash
# Test lint-staged on current staged files
npx lint-staged
```

### Pre-Commit Checks

When you commit with `git commit`, the pre-commit hook automatically:
1. Runs ESLint on staged TypeScript/JavaScript files
2. Fixes auto-fixable issues
3. Runs Prettier on staged files
4. Prevents commit if there are unfixable linting errors

### Bypassing Hooks (Not Recommended)

To commit without running hooks:
```bash
git commit --no-verify
```

## Scripts in package.json

The lint script can be added to package.json for convenience:
```json
{
  "scripts": {
    "lint": "eslint src/**/*.ts",
    "lint:fix": "eslint --fix src/**/*.ts && prettier --write ."
  }
}
```

## Notes

- The setup uses ESLint 8 for the root and backend (for compatibility)
- The frontend includes ESLint 9 configuration in its package.json
- TypeScript parser is required for linting `.ts` and `.tsx` files
- All configurations are already in place and ready to use after running `npm install`
- The pre-commit hook will automatically run on `git commit`
