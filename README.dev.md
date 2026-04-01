# 🛠️ Development Environment Setup

This guide explains how to set up and run the Agentic Commerce Engine locally using Docker Compose.

## 📋 Prerequisites

- **Docker Desktop** (includes Docker Compose)
  - [macOS](https://docs.docker.com/desktop/install/mac-install/)
  - [Windows (WSL2)](https://docs.docker.com/desktop/install/windows-install/)
  - [Linux](https://docs.docker.com/desktop/install/linux-install/)
- **Make** (optional but recommended)
  - macOS: Pre-installed or `brew install make`
  - Linux: `sudo apt install make` or `sudo yum install make`
  - Windows WSL2: `sudo apt install make`
- **Node.js 20+** (for local development without Docker)

## 🚀 Quick Start

### 1. Clone and Setup

```bash
# Clone the repository
git clone https://github.com/agentic-commerce/agentic-first.git
cd agentic-first

# Copy environment file (automatically done by make dev)
cp .env.example .env
```

### 2. Start All Services

```bash
# Using Make (recommended)
make dev

# Or using Docker Compose directly
docker compose -f docker-compose.dev.yml up
```

### 3. Access the Application

| Service | URL | Credentials |
|---------|-----|-------------|
| **Backend API** | http://localhost:3000 | - |
| **Frontend (Vite)** | http://localhost:5173 | - |
| **Redis Commander** | http://localhost:8081 | admin / admin |
| **Redis Insight** | http://localhost:8001 | - |

## 📦 Services Overview

### Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    Docker Network (agentic-dev)                 │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌─────────────┐    ┌─────────────┐    ┌─────────────────────┐ │
│  │  Frontend   │───▶│   Backend   │───▶│   PostgreSQL 16     │ │
│  │  (Vite)     │    │  (tsx watch)│    │   (Durable Storage) │ │
│  │  :5173      │    │  :3000      │    │   :5432             │ │
│  └─────────────┘    └──────┬──────┘    └─────────────────────┘ │
│                            │                                    │
│                            ▼                                    │
│                     ┌─────────────┐    ┌─────────────────────┐ │
│                     │   Redis 7   │◀───│  Redis Commander    │ │
│                     │  (Cache/    │    │  (Debug GUI)        │ │
│                     │   Queues)   │    │  :8081              │ │
│                     │  :6379      │    └─────────────────────┘ │
│                     └─────────────┘                             │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### Service Details

| Service | Image | Description |
|---------|-------|-------------|
| **redis** | `redis/redis-stack:7.2.0-v10` | Redis 7 with RDB persistence, RediSearch |
| **redis-commander** | `rediscommander/redis-commander` | Web GUI for Redis debugging |
| **postgres** | `postgres:16-alpine` | PostgreSQL for durable storage |
| **backend** | `node:20-alpine` | Express API with tsx hot-reload |
| **frontend** | `node:20-alpine` | Vite React with HMR |

## 🎯 Make Commands

```bash
# Show all available commands
make help

# Main Commands
make dev              # Start all services
make dev-down         # Stop all services
make dev-restart      # Restart all services
make dev-logs         # Follow logs for all services

# Individual Services
make dev-redis        # Start Redis + Redis Commander only
make dev-backend      # Start Backend + dependencies
make dev-frontend     # Start Frontend only
make dev-db           # Start PostgreSQL + Redis only

# Utility Commands
make dev-ps           # Show running containers
make dev-clean        # Stop and remove volumes (destructive)
make dev-shell-backend    # Open shell in backend container
make dev-shell-frontend   # Open shell in frontend container
make dev-logs-backend     # Follow backend logs only
make dev-logs-frontend    # Follow frontend logs only

# Database Commands
make dev-db-migrate   # Run Prisma migrations
make dev-db-seed      # Seed the database
make dev-db-studio    # Open Prisma Studio (local)
```

## 🔧 Configuration

### Environment Variables

Key variables in `.env`:

```bash
# Database
DATABASE_URL="postgresql://agentic:agentic_secret@localhost:5432/agentic_commerce"

# Redis
REDIS_URL=redis://localhost:6379
REDIS_HOST=localhost
REDIS_PORT=6379

# Ports (customizable)
BACKEND_PORT=3000
FRONTEND_PORT=5173
REDIS_COMMANDER_PORT=8081
REDIS_INSIGHT_PORT=8001
POSTGRES_PORT=5432

# Redis Commander Auth
REDIS_COMMANDER_USER=admin
REDIS_COMMANDER_PASSWORD=admin
```

### Redis Persistence

Redis is configured with RDB (Redis Database) persistence:
- Saves every 60 seconds if at least 1 key changed
- Saves every 300 seconds if at least 10 keys changed
- Saves every 900 seconds if at least 100 keys changed

Data is persisted in the `redis_dev_data` Docker volume.

## 🔄 Hot Reloading

### Backend (tsx watch)
The backend uses `tsx watch` for hot-reloading:
- Automatically restarts on `.ts` file changes
- Source maps enabled for debugging
- Mounted volume: `./src` → `/app/src`

### Frontend (Vite HMR)
Vite provides instant Hot Module Replacement:
- Changes reflect immediately in browser
- No full page reload needed
- WebSocket on port 5173

## 🐛 Debugging

### Redis Commander
Access http://localhost:8081 to:
- Browse all Redis keys
- View/edit values
- Execute Redis commands
- Monitor real-time activity

### Redis Insight (Built-in)
Access http://localhost:8001 for the official Redis GUI:
- Advanced debugging tools
- Query profiling
- Memory analysis

### View Logs

```bash
# All services
make dev-logs

# Specific service
make dev-logs-backend
make dev-logs-frontend
make dev-logs-redis

# Or with docker compose
docker compose -f docker-compose.dev.yml logs -f backend
```

### Shell Access

```bash
# Backend container
make dev-shell-backend

# Frontend container
make dev-shell-frontend
```

## 💻 Platform-Specific Notes

### macOS
- Docker Desktop handles everything automatically
- Ensure Docker has sufficient resources (4GB+ RAM recommended)

### Linux
- Add user to docker group: `sudo usermod -aG docker $USER`
- Log out and back in for group changes

### Windows (WSL2)

1. **Install WSL2**
   ```powershell
   wsl --install
   ```

2. **Install Docker Desktop**
   - Enable WSL2 backend in Docker Desktop settings

3. **Clone repo inside WSL2** (better performance)
   ```bash
   cd ~
   git clone https://github.com/agentic-commerce/agentic-first.git
   ```

4. **Run commands from WSL2 terminal**
   ```bash
   make dev
   ```

> ⚠️ **Performance Tip**: For best performance on Windows, clone the repo inside WSL2 filesystem (`/home/username/`) rather than `/mnt/c/`.

## 🧹 Cleanup

```bash
# Stop services and keep data
make dev-down

# Stop services and DELETE all data (volumes)
make dev-clean

# Remove unused Docker resources
make dev-prune
```

## ❓ Troubleshooting

### Port Already in Use
```bash
# Find process using port
lsof -i :3000  # macOS/Linux
netstat -ano | findstr :3000  # Windows

# Change ports in .env
BACKEND_PORT=3001
FRONTEND_PORT=5174
```

### Container Won't Start
```bash
# Check logs
docker compose -f docker-compose.dev.yml logs <service-name>

# Rebuild containers
docker compose -f docker-compose.dev.yml up --build
```

### Database Connection Issues
```bash
# Ensure PostgreSQL is healthy
docker compose -f docker-compose.dev.yml ps

# Reset database
make dev-db-reset
```

### Node Modules Issues
```bash
# Remove volume and reinstall
docker volume rm agentic-first-main_backend_node_modules
docker volume rm agentic-first-main_frontend_node_modules
make dev
```

### Permission Denied (Linux)
```bash
# Fix Docker permissions
sudo chmod 666 /var/run/docker.sock

# Or add user to docker group
sudo usermod -aG docker $USER
# Then log out and log back in
```

## 📚 Additional Resources

- [Docker Compose Documentation](https://docs.docker.com/compose/)
- [Redis Documentation](https://redis.io/documentation)
- [Prisma Documentation](https://www.prisma.io/docs)
- [Vite Documentation](https://vitejs.dev/guide/)
