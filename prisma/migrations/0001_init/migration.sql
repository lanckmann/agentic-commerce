-- CreateTable
CREATE TABLE "merchants" (
    "id" TEXT NOT NULL,
    "store_domain" TEXT NOT NULL,
    "encrypted_access_token" TEXT NOT NULL,
    "encrypted_storefront_token" TEXT,
    "api_version" TEXT,
    "authorized_agent_ids" TEXT[],
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "billing_plan" TEXT NOT NULL DEFAULT 'free',
    "billing_status" TEXT NOT NULL DEFAULT 'active',
    "registered_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "actor_type" TEXT NOT NULL,
    "resource" TEXT,
    "resource_id" TEXT,
    "details" JSONB,
    "ip" TEXT,
    "user_agent" TEXT,
    "success" BOOLEAN NOT NULL,
    "error_message" TEXT,
    "integrity_hash" TEXT,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analytics_events" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "agent_id" TEXT,
    "product_id" TEXT,
    "session_id" TEXT,
    "revenue" DECIMAL(12,2),
    "currency" VARCHAR(3),
    "query" TEXT,
    "details" JSONB,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "date_key" TEXT NOT NULL,

    CONSTRAINT "analytics_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "analytics_daily_summaries" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "date_key" TEXT NOT NULL,
    "ai_views" INTEGER NOT NULL DEFAULT 0,
    "ai_carts" INTEGER NOT NULL DEFAULT 0,
    "ai_orders" INTEGER NOT NULL DEFAULT 0,
    "revenue" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "reco_shown" INTEGER NOT NULL DEFAULT 0,
    "reco_carted" INTEGER NOT NULL DEFAULT 0,
    "reco_converted" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "analytics_daily_summaries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "merchant_lifecycles" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "installed_at" TIMESTAMP(3) NOT NULL,
    "first_ai_order_at" TIMESTAMP(3),
    "time_to_first_value_hours" DOUBLE PRECISION,
    "first_product_enriched_at" TIMESTAMP(3),
    "first_agent_connected_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_lifecycles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "api_keys" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "key_prefix" TEXT NOT NULL,
    "key_hash" TEXT NOT NULL,
    "lookup_hash" TEXT NOT NULL,
    "scopes" TEXT[],
    "rate_limit_per_minute" INTEGER NOT NULL DEFAULT 60,
    "revoked" BOOLEAN NOT NULL DEFAULT false,
    "revoked_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3),
    "total_requests" INTEGER NOT NULL DEFAULT 0,
    "last_used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "api_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "api_key_usage_logs" (
    "id" TEXT NOT NULL,
    "api_key_id" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "api_key_usage_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "oauth_sessions" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "shop" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "is_online" BOOLEAN NOT NULL,
    "scope" TEXT,
    "encrypted_access_token" TEXT,
    "online_access_info" JSONB,
    "expires_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "oauth_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing_records" (
    "id" TEXT NOT NULL,
    "merchant_id" TEXT NOT NULL,
    "record_type" TEXT NOT NULL,
    "plan_slug" TEXT NOT NULL,
    "plan_name" TEXT NOT NULL,
    "period_start" TIMESTAMP(3) NOT NULL,
    "period_end" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "ai_order_count" INTEGER,
    "attributed_revenue" DECIMAL(12,2),
    "shopify_charge_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "billing_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "merchants_store_domain_key" ON "merchants"("store_domain");

-- CreateIndex
CREATE INDEX "merchants_store_domain_idx" ON "merchants"("store_domain");

-- CreateIndex
CREATE INDEX "merchants_billing_plan_idx" ON "merchants"("billing_plan");

-- CreateIndex
CREATE INDEX "merchants_enabled_idx" ON "merchants"("enabled");

-- CreateIndex
CREATE INDEX "audit_logs_merchant_id_timestamp_idx" ON "audit_logs"("merchant_id", "timestamp" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_action_timestamp_idx" ON "audit_logs"("action", "timestamp" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_severity_timestamp_idx" ON "audit_logs"("severity", "timestamp" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_actor_timestamp_idx" ON "audit_logs"("actor", "timestamp" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_timestamp_idx" ON "audit_logs"("timestamp" DESC);

-- CreateIndex
CREATE INDEX "analytics_events_merchant_id_event_type_date_key_idx" ON "analytics_events"("merchant_id", "event_type", "date_key");

-- CreateIndex
CREATE INDEX "analytics_events_merchant_id_date_key_idx" ON "analytics_events"("merchant_id", "date_key");

-- CreateIndex
CREATE INDEX "analytics_events_event_type_date_key_idx" ON "analytics_events"("event_type", "date_key");

-- CreateIndex
CREATE INDEX "analytics_events_product_id_date_key_idx" ON "analytics_events"("product_id", "date_key");

-- CreateIndex
CREATE INDEX "analytics_events_agent_id_date_key_idx" ON "analytics_events"("agent_id", "date_key");

-- CreateIndex
CREATE INDEX "analytics_events_timestamp_idx" ON "analytics_events"("timestamp" DESC);

-- CreateIndex
CREATE INDEX "analytics_daily_summaries_merchant_id_date_key_idx" ON "analytics_daily_summaries"("merchant_id", "date_key" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "analytics_daily_summaries_merchant_id_date_key_key" ON "analytics_daily_summaries"("merchant_id", "date_key");

-- CreateIndex
CREATE UNIQUE INDEX "merchant_lifecycles_merchant_id_key" ON "merchant_lifecycles"("merchant_id");

-- CreateIndex
CREATE INDEX "merchant_lifecycles_installed_at_idx" ON "merchant_lifecycles"("installed_at" DESC);

-- CreateIndex
CREATE INDEX "merchant_lifecycles_first_ai_order_at_idx" ON "merchant_lifecycles"("first_ai_order_at");

-- CreateIndex
CREATE UNIQUE INDEX "api_keys_lookup_hash_key" ON "api_keys"("lookup_hash");

-- CreateIndex
CREATE INDEX "api_keys_merchant_id_idx" ON "api_keys"("merchant_id");

-- CreateIndex
CREATE INDEX "api_keys_lookup_hash_idx" ON "api_keys"("lookup_hash");

-- CreateIndex
CREATE INDEX "api_keys_revoked_expires_at_idx" ON "api_keys"("revoked", "expires_at");

-- CreateIndex
CREATE INDEX "api_key_usage_logs_api_key_id_timestamp_idx" ON "api_key_usage_logs"("api_key_id", "timestamp" DESC);

-- CreateIndex
CREATE INDEX "oauth_sessions_merchant_id_idx" ON "oauth_sessions"("merchant_id");

-- CreateIndex
CREATE INDEX "oauth_sessions_shop_idx" ON "oauth_sessions"("shop");

-- CreateIndex
CREATE INDEX "oauth_sessions_expires_at_idx" ON "oauth_sessions"("expires_at");

-- CreateIndex
CREATE INDEX "billing_records_merchant_id_period_start_idx" ON "billing_records"("merchant_id", "period_start" DESC);

-- CreateIndex
CREATE INDEX "billing_records_record_type_created_at_idx" ON "billing_records"("record_type", "created_at" DESC);

-- CreateIndex
CREATE INDEX "billing_records_status_idx" ON "billing_records"("status");

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "analytics_events" ADD CONSTRAINT "analytics_events_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "merchant_lifecycles" ADD CONSTRAINT "merchant_lifecycles_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_key_usage_logs" ADD CONSTRAINT "api_key_usage_logs_api_key_id_fkey" FOREIGN KEY ("api_key_id") REFERENCES "api_keys"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauth_sessions" ADD CONSTRAINT "oauth_sessions_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing_records" ADD CONSTRAINT "billing_records_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

