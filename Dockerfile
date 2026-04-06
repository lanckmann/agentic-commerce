# Stage 1: Build
FROM node:20-alpine AS builder

WORKDIR /app

# Install OpenSSL for Prisma
RUN apk add --no-cache openssl

COPY package*.json ./
# Cache-bust: prisma migrations added 2026-04-06
COPY prisma/ ./prisma/

RUN npm ci || (rm -rf node_modules && npm install --no-audit)

# Generate Prisma client
RUN npx prisma generate

COPY tsconfig.json ./
COPY src/ ./src/

RUN npm run build

RUN npm prune --production

# Stage 2: Production
FROM node:20-alpine AS production

# Install OpenSSL for Prisma runtime
RUN apk add --no-cache openssl

RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001 -G nodejs

WORKDIR /app

COPY --from=builder --chown=nodejs:nodejs /app/dist ./dist
COPY --from=builder --chown=nodejs:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=nodejs:nodejs /app/package.json ./package.json
COPY --from=builder --chown=nodejs:nodejs /app/prisma ./prisma

USER nodejs

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:3000/health || exit 1

# Default: run the API server
# Override with CMD ["node", "dist/worker.js"] for the BullMQ worker
# See scripts/migrate.sh and .github/workflows/ci.yml (migrate job)
CMD ["sh", "-c", "echo 'Starting node...' && node --unhandled-rejections=throw dist/server.js 2>&1"]
