# =============================================================================
# Makefile - Agentic Commerce Engine Development
# =============================================================================
# Cross-platform (macOS, Linux, Windows WSL2)
# Usage: make <command>
# =============================================================================

.PHONY: help dev dev-backend dev-frontend dev-redis dev-down dev-logs dev-clean dev-restart dev-ps dev-shell-backend dev-shell-frontend

# Default target
.DEFAULT_GOAL := help

# Docker Compose file
COMPOSE_FILE := docker-compose.dev.yml
COMPOSE_CMD := docker compose -f $(COMPOSE_FILE)

# Colors for output (works on Unix-like systems)
CYAN := \033[36m
GREEN := \033[32m
YELLOW := \033[33m
RED := \033[31m
RESET := \033[0m

# =============================================================================
# Help
# =============================================================================

help: ## Show this help message
	@echo ""
	@echo "$(CYAN)Agentic Commerce Engine - Development Commands$(RESET)"
	@echo "================================================"
	@echo ""
	@echo "$(GREEN)Main Commands:$(RESET)"
	@echo "  make dev              Start all services (Redis, PostgreSQL, Backend, Frontend)"
	@echo "  make dev-down         Stop all services"
	@echo "  make dev-restart      Restart all services"
	@echo "  make dev-logs         Follow logs for all services"
	@echo ""
	@echo "$(GREEN)Individual Services:$(RESET)"
	@echo "  make dev-redis        Start Redis + Redis Commander only"
	@echo "  make dev-backend      Start Backend + dependencies (Redis, PostgreSQL)"
	@echo "  make dev-frontend     Start Frontend only"
	@echo "  make dev-db           Start PostgreSQL + Redis only"
	@echo ""
	@echo "$(GREEN)Utility Commands:$(RESET)"
	@echo "  make dev-ps           Show running containers"
	@echo "  make dev-clean        Stop and remove volumes (⚠️  destructive)"
	@echo "  make dev-shell-backend   Open shell in backend container"
	@echo "  make dev-shell-frontend  Open shell in frontend container"
	@echo "  make dev-logs-backend    Follow backend logs only"
	@echo "  make dev-logs-frontend   Follow frontend logs only"
	@echo "  make dev-logs-redis      Follow Redis logs only"
	@echo ""
	@echo "$(GREEN)URLs:$(RESET)"
	@echo "  Backend API:      http://localhost:3000"
	@echo "  Frontend (Vite):  http://localhost:5173"
	@echo "  Redis Commander:  http://localhost:8081 (admin/admin)"
	@echo "  Redis Insight:    http://localhost:8001"
	@echo "  Prisma Studio:    Run 'npx prisma studio' locally"
	@echo ""

# =============================================================================
# Environment Setup
# =============================================================================

.env: ## Copy .env.example to .env if not exists
	@if [ ! -f .env ]; then \
		echo "$(YELLOW)📋 Creating .env from .env.example...$(RESET)"; \
		cp .env.example .env; \
		echo "$(GREEN)✓ .env created. Please update with your values.$(RESET)"; \
	else \
		echo "$(GREEN)✓ .env already exists$(RESET)"; \
	fi

# =============================================================================
# Main Commands
# =============================================================================

dev: .env ## Start all development services
	@echo "$(CYAN)🚀 Starting all development services...$(RESET)"
	$(COMPOSE_CMD) up --build

dev-detach: .env ## Start all services in detached mode
	@echo "$(CYAN)🚀 Starting all services in background...$(RESET)"
	$(COMPOSE_CMD) up -d --build
	@echo ""
	@echo "$(GREEN)✓ Services started in background$(RESET)"
	@echo "  Run 'make dev-logs' to follow logs"
	@echo "  Run 'make dev-ps' to see status"

dev-down: ## Stop all development services
	@echo "$(YELLOW)⏹️  Stopping all services...$(RESET)"
	$(COMPOSE_CMD) down
	@echo "$(GREEN)✓ All services stopped$(RESET)"

dev-restart: ## Restart all services
	@echo "$(YELLOW)🔄 Restarting all services...$(RESET)"
	$(COMPOSE_CMD) restart

dev-logs: ## Follow logs for all services
	$(COMPOSE_CMD) logs -f

dev-ps: ## Show running containers
	$(COMPOSE_CMD) ps

# =============================================================================
# Individual Services
# =============================================================================

dev-redis: .env ## Start Redis + Redis Commander only
	@echo "$(CYAN)🔴 Starting Redis + Redis Commander...$(RESET)"
	$(COMPOSE_CMD) up redis redis-commander

dev-backend: .env ## Start Backend with dependencies (Redis, PostgreSQL)
	@echo "$(CYAN)⚙️  Starting Backend + dependencies...$(RESET)"
	$(COMPOSE_CMD) up redis postgres backend

dev-frontend: .env ## Start Frontend only (requires backend running separately)
	@echo "$(CYAN)🎨 Starting Frontend...$(RESET)"
	$(COMPOSE_CMD) up frontend

dev-db: .env ## Start PostgreSQL + Redis only
	@echo "$(CYAN)💾 Starting databases (PostgreSQL + Redis)...$(RESET)"
	$(COMPOSE_CMD) up redis postgres

# =============================================================================
# Service-specific Logs
# =============================================================================

dev-logs-backend: ## Follow backend logs only
	$(COMPOSE_CMD) logs -f backend

dev-logs-frontend: ## Follow frontend logs only
	$(COMPOSE_CMD) logs -f frontend

dev-logs-redis: ## Follow Redis logs only
	$(COMPOSE_CMD) logs -f redis

# =============================================================================
# Shell Access
# =============================================================================

dev-shell-backend: ## Open shell in backend container
	@echo "$(CYAN)Opening shell in backend container...$(RESET)"
	$(COMPOSE_CMD) exec backend sh

dev-shell-frontend: ## Open shell in frontend container
	@echo "$(CYAN)Opening shell in frontend container...$(RESET)"
	$(COMPOSE_CMD) exec frontend sh

# =============================================================================
# Cleanup
# =============================================================================

dev-clean: ## Stop and remove all volumes (⚠️  destructive - deletes data)
	@echo "$(RED)⚠️  WARNING: This will delete all development data!$(RESET)"
	@echo "Press Ctrl+C to cancel, or wait 5 seconds to continue..."
	@sleep 5
	@echo "$(YELLOW)🧹 Cleaning up...$(RESET)"
	$(COMPOSE_CMD) down -v --remove-orphans
	@echo "$(GREEN)✓ Cleanup complete$(RESET)"

dev-prune: ## Remove unused Docker resources
	@echo "$(YELLOW)🧹 Pruning unused Docker resources...$(RESET)"
	docker system prune -f
	@echo "$(GREEN)✓ Prune complete$(RESET)"

# =============================================================================
# Database Commands
# =============================================================================

dev-db-migrate: ## Run Prisma migrations
	@echo "$(CYAN)📦 Running database migrations...$(RESET)"
	$(COMPOSE_CMD) exec backend npx prisma migrate dev

dev-db-seed: ## Seed the database
	@echo "$(CYAN)🌱 Seeding database...$(RESET)"
	$(COMPOSE_CMD) exec backend npx prisma db seed

dev-db-reset: ## Reset database (⚠️  destructive)
	@echo "$(RED)⚠️  WARNING: This will reset the database!$(RESET)"
	@echo "Press Ctrl+C to cancel, or wait 3 seconds to continue..."
	@sleep 3
	$(COMPOSE_CMD) exec backend npx prisma migrate reset --force

dev-db-studio: ## Open Prisma Studio
	@echo "$(CYAN)📊 Opening Prisma Studio...$(RESET)"
	npx prisma studio

# =============================================================================
# Testing
# =============================================================================

dev-test: ## Run tests in backend container
	$(COMPOSE_CMD) exec backend npm test

dev-test-watch: ## Run tests in watch mode
	$(COMPOSE_CMD) exec backend npm run test:watch
