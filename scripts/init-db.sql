-- PostgreSQL initialization script for Agentic Commerce Engine
-- This runs on first container startup

-- Enable useful extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";  -- For text search

-- Create application user with limited privileges (optional hardening)
-- DO $$
-- BEGIN
--   IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'agentic_app') THEN
--     CREATE ROLE agentic_app WITH LOGIN PASSWORD 'app_secret';
--   END IF;
-- END
-- $$;

-- Grant permissions
-- GRANT CONNECT ON DATABASE agentic_commerce TO agentic_app;
-- GRANT USAGE ON SCHEMA public TO agentic_app;

-- Note: Actual schema is managed by Prisma migrations
-- Run: npx prisma migrate deploy
