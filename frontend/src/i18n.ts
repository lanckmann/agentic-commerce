/**
 * Multi-language support (i18n)
 * Supports French (default) and English.
 * Uses React context for reactive language switching.
 */

import { createContext, useContext } from "react";

export type Locale = "fr" | "en";

export interface Translations {
  // Dashboard
  dashboard_title: string;
  refresh: string;
  ai_performance: string;
  ai_attributed_revenue: string;
  ai_orders: string;
  order_limit_reached: string;
  period_label: string;
  current_plan: string;
  plan: string;
  subscription: string;
  free: string;
  per_month: string;
  incremental_revenue: string;
  max_products: string;
  upgrade_plan: string;
  instructions_title: string;
  instructions_embed: string;
  instructions_detail: string;
  retry: string;

  // Onboarding
  onboarding_title: string;
  onboarding_step_connect: string;
  onboarding_step_connect_desc: string;
  onboarding_step_sync: string;
  onboarding_step_sync_desc: string;
  onboarding_step_enrich: string;
  onboarding_step_enrich_desc: string;
  onboarding_start: string;
  onboarding_resume: string;
  onboarding_complete: string;
  onboarding_ready: string;
  onboarding_steps: string;
  onboarding_done: string;

  // Notifications
  notifications: string;
  mark_all_read: string;
  no_notifications: string;

  // Analytics
  analytics_title: string;
  ai_views: string;
  ai_carts: string;
  ai_funnel: string;
  total_revenue: string;
  view_to_cart: string;
  cart_to_order: string;
  view_to_order: string;

  // A2A
  a2a_inbox: string;
  a2a_messages: string;
  a2a_no_messages: string;

  // Language
  language: string;
  switch_language: string;

  // Loyalty
  loyalty_program: string;
  loyalty_members: string;
  loyalty_points: string;
  loyalty_tier: string;
  loyalty_rewards: string;
  loyalty_earn: string;
  loyalty_redeem: string;

  // Developer API
  developer_api: string;
  api_keys: string;
  create_api_key: string;
  revoke_key: string;
  api_scopes: string;
  api_usage: string;

  // Templates Marketplace
  templates_marketplace: string;
  browse_templates: string;
  installed_templates: string;
  install_template: string;
  submit_template: string;
  template_category: string;

  // Health & Monitoring
  system_health: string;
  health_status: string;
  healthy: string;
  degraded: string;
  unhealthy: string;
  uptime: string;
  memory_usage: string;

  // Rate Limiting
  rate_limiting: string;
  rate_limit_stats: string;
  requests_blocked: string;
  block_rate: string;

  // Webhook Queue
  webhook_queue: string;
  webhook_pending: string;
  webhook_completed: string;
  dead_letter_queue: string;
  retry_job: string;
  purge_dlq: string;

  // Scheduled Tasks
  scheduled_tasks: string;
  task_name: string;
  task_schedule: string;
  task_last_run: string;
  task_next_run: string;
  run_now: string;

  // Audit Logs
  audit_logs: string;
  audit_action: string;
  audit_severity: string;
  audit_actor: string;
  audit_timestamp: string;

  // Data Export
  data_export: string;
  export_format: string;
  export_type: string;
  download_export: string;
  create_export: string;

  // Billing
  billing: string;
  billing_history: string;
  no_billing_history: string;
  plan_name: string;
  price: string;
  upgrade_downgrade: string;
  orders_processed: string;
  emails_sent: string;

  // Page-level keys
  active: string;
  active_members: string;
  all_categories: string;
  analytics_funnel: string;
  analytics_revenue: string;
  browse: string;
  cancel: string;
  category: string;
  configuration: string;
  configure: string;
  configure_loyalty: string;
  confirm_revoke_key: string;
  confirm_uninstall_template: string;
  copy: string;
  create: string;
  created: string;
  current_blocked: string;
  customer: string;
  customer_data: string;
  dismiss: string;
  download: string;
  email_templates: string;
  entries: string;
  error_creating_export: string;
  error_creating_key: string;
  error_downloading_export: string;
  error_installing_template: string;
  error_loading_data: string;
  error_revoking_key: string;
  error_saving_data: string;
  error_uninstalling_template: string;
  exports: string;
  failed: string;
  format: string;
  from_agent: string;
  id: string;
  install: string;
  installed: string;
  installs: string;
  intent: string;
  key: string;
  key_created_successfully: string;
  key_name: string;
  last_activity: string;
  loyalty_templates: string;
  max_requests: string;
  message: string;
  messages: string;
  name: string;
  no_exports: string;
  no_installed_templates: string;
  order_history: string;
  points: string;
  points_per_dollar: string;
  production_api_key: string;
  read_analytics: string;
  read_loyalty: string;
  recent_activity: string;
  recent_message: string;
  redemption_value: string;
  save: string;
  save_key_warning: string;
  discard: string;
  unsaved_changes: string;
  unsaved_changes_message: string;
  uninstall_template_title: string;
  scopes: string;
  search: string;
  search_templates: string;
  select_export_type: string;
  select_scopes: string;
  sms_templates: string;
  status: string;
  templates: string;
  tier: string;
  timestamp: string;
  total_exports: string;
  total_members: string;
  total_messages: string;
  total_points: string;
  type: string;
  uninstall: string;
  usage: string;
  window: string;
  write_analytics: string;
  write_loyalty: string;

  // Plan features
  plan_free_f1: string;
  plan_free_f2: string;
  plan_free_f3: string;
  plan_free_f4: string;
  plan_starter_f1: string;
  plan_starter_f2: string;
  plan_starter_f3: string;
  plan_starter_f4: string;
  plan_starter_f5: string;
  plan_growth_f1: string;
  plan_growth_f2: string;
  plan_growth_f3: string;
  plan_growth_f4: string;
  plan_growth_f5: string;
  plan_growth_f6: string;
  plan_enterprise_f1: string;
  plan_enterprise_f2: string;
  plan_enterprise_f3: string;
  plan_enterprise_f4: string;
  plan_enterprise_f5: string;
  plan_enterprise_f6: string;
  unlimited: string;
  unknown_error: string;

  // PlanSelector
  choose_plan: string;
  popular: string;
  ai_orders_per_month: string;
  products: string;
  upgrade_to_plan: string;
  downgrade: string;
  confirm_plan_change: string;
  confirm_upgrade: string;
  confirm_downgrade: string;
  plan_change_from: string;
  plan_change_to: string;
  plan_change_effective: string;
  plan_change_prorated: string;
  downgrade_blocked_title: string;
  downgrade_blocked_orders: string;
  downgrade_blocked_products: string;
  downgrade_blocked_instructions: string;
  understood: string;

  // Onboarding errors
  connection_error: string;
  cannot_connect_store: string;
  sync_failed: string;
  enrichment_failed: string;
  enrichment_stats: string;

  // Common
  loading: string;
  error: string;
  completed: string;
  pending: string;

  // Error messages (actionable)
  error_server_title: string;
  error_server_description: string;
  error_session_expired_title: string;
  error_session_expired_description: string;
  error_reconnect: string;
  error_rate_limit_title: string;
  error_rate_limit_description: string;
  error_retry_in: string;
  error_not_found_title: string;
  error_not_found_description: string;
  error_network_title: string;
  error_network_description: string;
  error_generic_description: string;
  error_field_required: string;
  error_contact_support: string;
  error_code_label: string;

  // NotificationBell degraded state
  notif_unavailable_badge: string;
  notif_unavailable_tooltip: string;

  // Help system
  help_documentation: string;
  help_contact_support: string;
  help_report_bug: string;
  help_learn_more: string;
  help_footer_text: string;
  help_keyboard_shortcut: string;
  help_section_ai_performance: string;
  help_section_funnel: string;
  help_section_plan: string;
  help_video_tutorial: string;
  help_in_progress: string;

  // Onboarding complete summary
  onboarding_config_complete_banner: string;
  onboarding_products_synced: string;

  // Timestamps
  last_updated: string;
  last_updated_just_now: string;
  last_updated_minutes: string;
  last_updated_hours: string;
  last_updated_stale: string;

  // Tooltips
  tooltip_roi: string;
  tooltip_ai_revenue: string;
  tooltip_ai_orders: string;
  tooltip_view_to_cart: string;
  tooltip_cart_to_order: string;
  tooltip_view_to_order: string;

  // Onboarding skip
  skip_for_now: string;
  skip_onboarding_reminder: string;
  finish_setup: string;
  onboarding_complete_title: string;
  resync_catalog: string;

  // NotificationBell
  notif_just_now: string;
  notif_minutes_ago: string;
  notif_hours_ago: string;
  notif_days_ago: string;

  // HealthPage
  latency: string;
  recent_status_history: string;

  // WebhooksPage
  topic: string;
  attempts: string;
  actions: string;
  purge: string;
  process_queue: string;

  // SchedulerPage
  never: string;
  pause: string;
  enable: string;
  run_due_tasks: string;

  // RateLimitPage
  flush: string;
  flush_stats: string;

  // AuditLogsPage
  all_actions: string;
  all_severities: string;
  details: string;

  // ExportsPage
  processing: string;
  select_format: string;

  // NotFoundPage
  page_not_found: string;
  page_not_found_desc: string;
  back_to_dashboard: string;

  // Empty States - Page-level
  empty_dashboard_title: string;
  empty_dashboard_description: string;
  empty_dashboard_cta: string;
  empty_dashboard_step1_title: string;
  empty_dashboard_step1_desc: string;
  empty_dashboard_step2_title: string;
  empty_dashboard_step2_desc: string;
  empty_dashboard_step3_title: string;
  empty_dashboard_step3_desc: string;
  
  empty_analytics_title: string;
  empty_analytics_description: string;
  empty_analytics_cta: string;
  empty_analytics_secondary_cta: string;

  empty_billing_title: string;
  empty_billing_description: string;
  empty_billing_cta: string;

  empty_loyalty_title: string;
  empty_loyalty_description: string;
  empty_loyalty_cta: string;

  empty_api_keys_title: string;
  empty_api_keys_description: string;
  empty_api_keys_cta: string;
  empty_api_keys_secondary_cta: string;

  empty_audit_logs_title: string;
  empty_audit_logs_description: string;
  empty_audit_logs_cta: string;

  empty_a2a_title: string;
  empty_a2a_description: string;
  empty_a2a_cta: string;
  empty_a2a_footer: string;

  empty_exports_title: string;
  empty_exports_description: string;
  empty_exports_cta: string;

  empty_health_title: string;
  empty_health_description: string;
  empty_health_cta: string;
  empty_health_footer: string;

  empty_rate_limit_title: string;
  empty_rate_limit_description: string;
  empty_rate_limit_cta: string;

  empty_scheduler_title: string;
  empty_scheduler_description: string;
  empty_scheduler_cta: string;

  empty_templates_title: string;
  empty_templates_description: string;
  empty_templates_cta: string;

  empty_webhooks_title: string;
  empty_webhooks_description: string;
  empty_webhooks_cta: string;
  empty_webhooks_footer: string;
  
  empty_products_title: string;
  empty_products_description: string;
  empty_products_cta: string;
  
  empty_orders_title: string;
  empty_orders_description: string;
  empty_orders_cta: string;
  
  // Settings empty state
  settings_default_title: string;
  settings_default_description: string;
  settings_mcp_endpoint: string;
  settings_mcp_default: string;
  settings_sync_interval: string;
  settings_sync_default: string;
  settings_ai_enrichment: string;
  settings_enrichment_default: string;
  settings_attribution_window: string;
  settings_attribution_default: string;
  configured: string;

  // Legacy empty states (keep for backwards compatibility)
  empty_notifications: string;
  empty_webhooks: string;
  empty_audit_logs: string;
  empty_a2a_inbox: string;
  empty_scheduler: string;
  empty_exports: string;
  empty_templates: string;
  empty_loyalty_members: string;
  empty_api_keys: string;
  empty_rate_limits: string;

  // Consent banner
  consent_title: string;
  consent_message: string;
  consent_accept: string;
  consent_decline: string;

  // Toast messages
  toast_key_copied: string;
  toast_dlq_purged: string;
  toast_rate_limits_flushed: string;
  toast_export_created: string;
  toast_template_installed: string;
  toast_template_uninstalled: string;
  toast_config_saved: string;
  toast_task_executed: string;
  toast_queue_processed: string;

  // Dashboard Tabs
  tab_overview: string;
  tab_analytics: string;
  tab_plans: string;
  tab_configuration: string;

  // PlanSelector table view
  view_cards: string;
  view_table: string;
  feature_support: string;
  feature_analytics: string;
  feature_api_access: string;
  included: string;
  not_included: string;
  select_plan: string;

  // AnalyticsFunnel export
  export_data: string;
  export_csv: string;
  export_pdf: string;
  export_clipboard: string;
  toast_exported_csv: string;
  toast_copied_clipboard: string;

  // Embed Guide
  embed_guide_title: string;
  embed_step1_title: string;
  embed_step1_desc: string;
  embed_step2_title: string;
  embed_step2_desc: string;
  embed_step3_title: string;
  embed_step3_desc: string;
  embed_code_snippet: string;
  embed_installed: string;
  embed_view_docs: string;
  toast_code_copied: string;

  // Support FAB
  support_title: string;
  support_email: string;
  support_description: string;
  support_category: string;
  support_category_bug: string;
  support_category_question: string;
  support_category_suggestion: string;
  support_send: string;
  support_sent: string;
  support_help_center: string;

  // Keyboard Shortcuts
  shortcuts_modal_title: string;
  shortcuts_key: string;
  shortcuts_action: string;
  shortcut_refresh: string;
  shortcut_notifications: string;
  shortcut_plans: string;
  shortcut_help: string;
  shortcut_close: string;
  shortcuts_footer_label: string;

  // Dashboard Customization
  customize: string;
  customize_done: string;
  customize_reset: string;
  widget_performance: string;
  widget_roi: string;
  widget_funnel: string;
  widget_ttv: string;
  widget_onboarding: string;

  // Compact View
  compact_view: string;
  normal_view: string;

  // Funnel Labels (natural language)
  funnel_add_to_cart_rate: string;
  funnel_add_to_cart_sub: string;
  funnel_completion_rate: string;
  funnel_completion_sub: string;
  funnel_views_label: string;
  funnel_carts_label: string;
  funnel_orders_label: string;

  // Activity Log
  activity_log_title: string;
  activity_log_empty: string;
  activity_log_view_all: string;
  activity_type_sync: string;
  activity_type_enrichment: string;
  activity_type_plan_change: string;
  activity_type_error_resolved: string;
  activity_type_config_update: string;
  activity_ago_just_now: string;
  activity_ago_minutes: string;
  activity_ago_hours: string;
  activity_ago_days: string;

  // ROI dedup - replacement metric
  first_ai_sale: string;
  first_ai_sale_none: string;

  // Login Page
  login_title: string;
  login_subtitle: string;
  login_shop_domain: string;
  login_domain_help: string;
  login_continue: string;
  login_connecting: string;
  login_security_notice: string;
  login_no_session: string;
  login_network_error: string;
  login_rate_limit: string;
  login_invalid_domain: string;
  login_validation_error: string;
  login_session_expired: string;
  login_session_expired_title: string;
  login_session_expired_message: string;
  login_go_home: string;
  login_generic_error: string;
}

const FR: Translations = {
  dashboard_title: "Agentic Commerce Dashboard",
  refresh: "Actualiser",
  ai_performance: "Performance IA",
  ai_attributed_revenue: "Revenu AI-attribué",
  ai_orders: "Commandes IA",
  order_limit_reached: "Vous avez atteint la limite de commandes IA de votre plan. Passez au plan supérieur pour continuer.",
  period_label: "Période",
  current_plan: "Plan actuel",
  plan: "Plan",
  subscription: "Abonnement",
  free: "Gratuit",
  per_month: "/mois",
  incremental_revenue: "Revenu incrémental",
  max_products: "Produits max",
  upgrade_plan: "Passer au plan supérieur",
  instructions_title: "Instructions",
  instructions_embed: 'Assurez-vous d\'avoir activé l\'App Embed "AI Agent Attribution" dans votre éditeur de thème pour que le suivi des ventes IA fonctionne.',
  instructions_detail: 'Rendez-vous dans Boutique en ligne → Thèmes → Personnaliser → App Embeds et activez le bloc "AI Agent Attribution".',
  retry: "Réessayer",

  onboarding_title: "Configuration initiale",
  onboarding_step_connect: "Étape 1 : Connexion",
  onboarding_step_connect_desc: "Vérifier la connexion à votre boutique Shopify et les permissions API.",
  onboarding_step_sync: "Étape 2 : Synchronisation",
  onboarding_step_sync_desc: "Synchroniser votre catalogue produits et configurer les webhooks.",
  onboarding_step_enrich: "Étape 3 : Enrichissement IA",
  onboarding_step_enrich_desc: "Enrichir vos premiers produits avec le moteur sémantique IA.",
  onboarding_start: "Commencer la configuration",
  onboarding_resume: "Reprendre",
  onboarding_complete: "Terminé",
  onboarding_ready: "Votre boutique est prête ! Les agents IA peuvent maintenant découvrir et recommander vos produits.",
  onboarding_steps: "étapes",
  onboarding_done: "Terminé",

  notifications: "Notifications",
  mark_all_read: "Tout marquer comme lu",
  no_notifications: "Aucune notification pour le moment.",

  analytics_title: "Funnel IA avancé",
  ai_views: "Vues IA",
  ai_carts: "Paniers IA",
  ai_funnel: "Entonnoir IA",
  total_revenue: "Revenu total IA",
  view_to_cart: "Vue → Panier",
  cart_to_order: "Panier → Commande",
  view_to_order: "Vue → Commande",

  a2a_inbox: "Boîte A2A",
  a2a_messages: "Messages agent-à-agent",
  a2a_no_messages: "Aucun message A2A pour le moment.",

  language: "Langue",
  switch_language: "Switch to English",

  loyalty_program: "Programme de fidélité",
  loyalty_members: "Membres",
  loyalty_points: "Points",
  loyalty_tier: "Niveau",
  loyalty_rewards: "Récompenses",
  loyalty_earn: "Gagner des points",
  loyalty_redeem: "Utiliser des points",

  developer_api: "API Développeurs",
  api_keys: "Clés API",
  create_api_key: "Créer une clé API",
  revoke_key: "Révoquer",
  api_scopes: "Permissions",
  api_usage: "Utilisation",

  templates_marketplace: "Marketplace de templates",
  browse_templates: "Parcourir les templates",
  installed_templates: "Templates installés",
  install_template: "Installer",
  submit_template: "Soumettre un template",
  template_category: "Catégorie",

  system_health: "Santé du système",
  health_status: "État de santé",
  healthy: "Sain",
  degraded: "Dégradé",
  unhealthy: "En panne",
  uptime: "Temps de fonctionnement",
  memory_usage: "Utilisation mémoire",

  rate_limiting: "Limitation de débit",
  rate_limit_stats: "Statistiques de limitation",
  requests_blocked: "Requêtes bloquées",
  block_rate: "Taux de blocage",

  webhook_queue: "File de webhooks",
  webhook_pending: "Webhooks en attente",
  webhook_completed: "Webhooks traités",
  dead_letter_queue: "File des échecs",
  retry_job: "Réessayer",
  purge_dlq: "Purger la file des échecs",

  scheduled_tasks: "Tâches planifiées",
  task_name: "Nom de la tâche",
  task_schedule: "Planification",
  task_last_run: "Dernière exécution",
  task_next_run: "Prochaine exécution",
  run_now: "Exécuter maintenant",

  audit_logs: "Journal d'audit",
  audit_action: "Action",
  audit_severity: "Sévérité",
  audit_actor: "Acteur",
  audit_timestamp: "Horodatage",

  data_export: "Export de données",
  export_format: "Format d'export",
  export_type: "Type d'export",
  download_export: "Télécharger l'export",
  create_export: "Créer un export",

  billing: "Facturation",
  billing_history: "Historique de facturation",
  no_billing_history: "Aucun historique de facturation.",
  plan_name: "Nom du plan",
  price: "Prix",
  upgrade_downgrade: "Changer de plan",
  orders_processed: "Commandes traitées",
  emails_sent: "Emails envoyés",

  active: "Actif",
  active_members: "Membres actifs",
  all_categories: "Toutes les catégories",
  analytics_funnel: "Funnel analytique",
  analytics_revenue: "Revenu analytique",
  browse: "Parcourir",
  cancel: "Annuler",
  category: "Catégorie",
  configuration: "Configuration",
  configure: "Configurer",
  configure_loyalty: "Configurer la fidélité",
  confirm_revoke_key: "Êtes-vous sûr de vouloir révoquer cette clé API ?",
  confirm_uninstall_template: "Êtes-vous sûr de vouloir désinstaller ce template ?",
  copy: "Copier",
  create: "Créer",
  created: "Créé",
  current_blocked: "Bloquées actuellement",
  customer: "Client",
  customer_data: "Données client",
  dismiss: "Fermer",
  download: "Télécharger",
  email_templates: "Templates email",
  entries: "Entrées",
  error_creating_export: "Erreur lors de la création de l'export",
  error_creating_key: "Erreur lors de la création de la clé",
  error_downloading_export: "Erreur lors du téléchargement",
  error_installing_template: "Erreur lors de l'installation",
  error_loading_data: "Erreur lors du chargement des données",
  error_revoking_key: "Erreur lors de la révocation",
  error_saving_data: "Erreur lors de la sauvegarde",
  error_uninstalling_template: "Erreur lors de la désinstallation",
  exports: "Exports",
  failed: "Échoué",
  format: "Format",
  from_agent: "De l'agent",
  id: "ID",
  install: "Installer",
  installed: "Installé",
  installs: "Installations",
  intent: "Intention",
  key: "Clé",
  key_created_successfully: "Clé API créée avec succès !",
  key_name: "Nom de la clé",
  last_activity: "Dernière activité",
  loyalty_templates: "Templates fidélité",
  max_requests: "Max requêtes",
  message: "Message",
  messages: "Messages",
  name: "Nom",
  no_exports: "Aucun export pour le moment.",
  no_installed_templates: "Aucun template installé.",
  order_history: "Historique des commandes",
  points: "Points",
  points_per_dollar: "Points par dollar",
  production_api_key: "Clé API de production",
  read_analytics: "Lecture analytiques",
  read_loyalty: "Lecture fidélité",
  recent_activity: "Activité récente",
  recent_message: "Message récent",
  redemption_value: "Valeur de rachat",
  save: "Sauvegarder",
  save_key_warning: "Sauvegardez cette clé maintenant — elle ne sera plus affichée.",
  discard: "Annuler les modifications",
  unsaved_changes: "Modifications non sauvegardées",
  unsaved_changes_message: "Vous avez des modifications non sauvegardées. Voulez-vous les ignorer ?",
  uninstall_template_title: "Désinstaller le template",
  scopes: "Permissions",
  search: "Rechercher",
  search_templates: "Rechercher des templates",
  select_export_type: "Sélectionner le type d'export",
  select_scopes: "Sélectionner les permissions",
  sms_templates: "Templates SMS",
  status: "Statut",
  templates: "Templates",
  tier: "Niveau",
  timestamp: "Horodatage",
  total_exports: "Total exports",
  total_members: "Total membres",
  total_messages: "Total messages",
  total_points: "Total points",
  type: "Type",
  uninstall: "Désinstaller",
  usage: "Utilisation",
  window: "Fenêtre",
  write_analytics: "Écriture analytiques",
  write_loyalty: "Écriture fidélité",

  plan_free_f1: "Catalogue IA basique",
  plan_free_f2: "10 commandes IA/mois",
  plan_free_f3: "25 produits enrichis",
  plan_free_f4: "MCP Server",
  plan_starter_f1: "Tout du plan Free",
  plan_starter_f2: "100 commandes IA/mois",
  plan_starter_f3: "200 produits enrichis",
  plan_starter_f4: "Semantic Engine complet",
  plan_starter_f5: "Feeds OpenAI + llms.txt",
  plan_growth_f1: "Tout du plan Starter",
  plan_growth_f2: "500 commandes IA/mois",
  plan_growth_f3: "1 000 produits enrichis",
  plan_growth_f4: "A2A Messaging",
  plan_growth_f5: "Analytics avancés",
  plan_growth_f6: "OAuth 2.0 + PKCE",
  plan_enterprise_f1: "Tout du plan Growth",
  plan_enterprise_f2: "Commandes IA illimitées",
  plan_enterprise_f3: "10 000 produits enrichis",
  plan_enterprise_f4: "Support prioritaire",
  plan_enterprise_f5: "SLA garanti",
  plan_enterprise_f6: "Configuration personnalisée",
  unlimited: "Illimité",
  unknown_error: "Erreur inconnue",

  choose_plan: "Choisir votre plan",
  popular: "Populaire",
  ai_orders_per_month: "commandes IA/mois",
  products: "produits",
  upgrade_to_plan: "Passer à ce plan",
  downgrade: "Rétrograder",
  confirm_plan_change: "Confirmation de changement de plan",
  confirm_upgrade: "Confirmer l'upgrade",
  confirm_downgrade: "Confirmer le downgrade",
  plan_change_from: "Vous passez de",
  plan_change_to: "à",
  plan_change_effective: "Ce changement sera effectif immédiatement.",
  plan_change_prorated: "Vous serez facturé au prorata.",
  downgrade_blocked_title: "Downgrade impossible",
  downgrade_blocked_orders: "{current} commandes IA (limite {plan} : {limit})",
  downgrade_blocked_products: "{current} produits (limite {plan} : {limit})",
  downgrade_blocked_instructions: "Pour passer à ce plan, vous devez d'abord réduire votre utilisation.",
  understood: "Compris",

  connection_error: "Erreur de connexion",
  cannot_connect_store: "Impossible de se connecter à la boutique",
  sync_failed: "Échec de la synchronisation",
  enrichment_failed: "Échec de l'enrichissement",
  enrichment_stats: "{enriched} produit(s) enrichi(s) sur {total} au total.",

  loading: "Chargement…",
  error: "Erreur",
  completed: "Terminé",
  pending: "En attente",

  // Error messages (actionable)
  error_server_title: "Problème temporaire de serveur",
  error_server_description: "Notre serveur rencontre un problème temporaire. Attendez quelques secondes et réessayez.",
  error_session_expired_title: "Session expirée",
  error_session_expired_description: "Votre session a expiré. Veuillez vous reconnecter.",
  error_reconnect: "Se reconnecter",
  error_rate_limit_title: "Trop de requêtes",
  error_rate_limit_description: "Veuillez patienter {seconds} secondes avant de réessayer.",
  error_retry_in: "Réessayer dans {seconds}s",
  error_not_found_title: "Données introuvables",
  error_not_found_description: "Les données demandées n'ont pas été trouvées.",
  error_network_title: "Problème de connexion",
  error_network_description: "Vérifiez votre connexion internet et réessayez.",
  error_generic_description: "Une erreur inattendue est survenue. Si le problème persiste, contactez le support.",
  error_field_required: "Ce champ est requis",
  error_contact_support: "Contacter le support",
  error_code_label: "Code erreur",

  // NotificationBell degraded state
  notif_unavailable_badge: "!",
  notif_unavailable_tooltip: "Les notifications ne sont pas disponibles actuellement. Réessayez plus tard.",

  // Help system
  help_documentation: "Documentation",
  help_contact_support: "Contacter le support",
  help_report_bug: "Signaler un bug",
  help_learn_more: "En savoir plus",
  help_footer_text: "Besoin d'aide ? Consultez notre {documentation} ou {contact_support}.",
  help_keyboard_shortcut: "Appuyez sur ? pour afficher l'aide",
  help_section_ai_performance: "Cette section montre les revenus et commandes générés grâce aux recommandations IA. Optimisez votre catalogue pour améliorer ces métriques.",
  help_section_funnel: "Le funnel IA mesure le parcours des visiteurs depuis la recommandation jusqu'à l'achat. Identifiez les étapes à optimiser.",
  help_section_plan: "Gérez votre abonnement et suivez votre ROI. Passez à un plan supérieur pour débloquer plus de fonctionnalités.",
  help_video_tutorial: "Voir le tutoriel vidéo",
  help_in_progress: "En cours...",

  // Onboarding complete summary
  onboarding_config_complete_banner: "Configuration complète",
  onboarding_products_synced: "{count} produits synchronisés",

  // Timestamps
  last_updated: "Dernière mise à jour",
  last_updated_just_now: "à l'instant",
  last_updated_minutes: "il y a {n} min",
  last_updated_hours: "il y a {n}h",
  last_updated_stale: "Données potentiellement obsolètes",

  // Tooltips
  tooltip_roi: "Retour sur investissement = (Revenus IA − Coût abonnement) / Coût abonnement × 100. Votre IA génère {amount}€ pour chaque 1€ investi.",
  tooltip_ai_revenue: "Total des revenus générés par les recommandations de l'IA sur la période sélectionnée.",
  tooltip_ai_orders: "Nombre de commandes où l'IA a contribué à la vente, par rapport à la limite de votre plan.",
  tooltip_view_to_cart: "Pourcentage de visiteurs ayant ajouté un produit au panier après une recommandation IA.",
  tooltip_cart_to_order: "Pourcentage de paniers contenant des produits recommandés qui ont été finalisés.",
  tooltip_view_to_order: "Pourcentage de vues de recommandations IA ayant abouti à une commande.",

  // Onboarding skip
  skip_for_now: "Passer →",
  skip_onboarding_reminder: "Vous pourrez relancer la configuration plus tard depuis les paramètres.",
  finish_setup: "Terminer la configuration",
  onboarding_complete_title: "Configuration terminée !",
  resync_catalog: "Resynchroniser le catalogue",

  notif_just_now: "à l'instant",
  notif_minutes_ago: "il y a {n} min",
  notif_hours_ago: "il y a {n}h",
  notif_days_ago: "il y a {n}j",

  latency: "Latence",
  recent_status_history: "Historique récent",

  topic: "Sujet",
  attempts: "Tentatives",
  actions: "Actions",
  purge: "Purger",
  process_queue: "Traiter la file",

  never: "Jamais",
  pause: "Pause",
  enable: "Activer",
  run_due_tasks: "Exécuter les tâches dues",

  flush: "Vider",
  flush_stats: "Vider les statistiques",

  all_actions: "Toutes les actions",
  all_severities: "Toutes les sévérités",
  details: "Détails",

  processing: "En traitement",
  select_format: "Sélectionner le format",

  page_not_found: "Page introuvable",
  page_not_found_desc: "La page que vous recherchez n'existe pas ou a été déplacée.",
  back_to_dashboard: "Retour au tableau de bord",

  // Empty States - Page-level
  empty_dashboard_title: "Bienvenue dans Agentic Commerce",
  empty_dashboard_description: "Votre boutique n'a pas encore de données IA. Complétez ces 3 étapes pour permettre aux agents IA de découvrir et vendre vos produits.",
  empty_dashboard_cta: "Commencer la configuration",
  empty_dashboard_step1_title: "1. Installer l'app embed",
  empty_dashboard_step1_desc: "Activez le bloc 'AI Agent Attribution' dans votre éditeur de thème pour tracker les ventes IA.",
  empty_dashboard_step2_title: "2. Configurer le catalogue",
  empty_dashboard_step2_desc: "Synchronisez et enrichissez vos produits avec notre moteur sémantique IA.",
  empty_dashboard_step3_title: "3. Connecter un agent IA",
  empty_dashboard_step3_desc: "Partagez votre endpoint MCP avec ChatGPT, Claude ou tout autre agent compatible.",

  empty_analytics_title: "Pas encore de données analytiques",
  empty_analytics_description: "Les analyses apparaîtront dès que les agents IA commenceront à interagir avec vos produits.",
  empty_analytics_cta: "Voir le tableau de bord",
  empty_analytics_secondary_cta: "En savoir plus sur l'attribution IA",

  empty_billing_title: "Aucun abonnement actif",
  empty_billing_description: "Choisissez un plan pour débloquer plus de commandes IA et de fonctionnalités.",
  empty_billing_cta: "Voir les plans disponibles",

  empty_loyalty_title: "Programme de fidélité non configuré",
  empty_loyalty_description: "Configurez votre programme de fidélité pour récompenser les clients récurrents des agents IA.",
  empty_loyalty_cta: "Configurer la fidélité",

  empty_api_keys_title: "Aucune clé API créée",
  empty_api_keys_description: "Créez une clé API pour connecter des agents IA externes à votre boutique.",
  empty_api_keys_cta: "Créer une clé API",
  empty_api_keys_secondary_cta: "Lire la documentation API",

  empty_audit_logs_title: "Aucune activité enregistrée",
  empty_audit_logs_description: "Les journaux d'audit apparaîtront au fur et à mesure des événements dans votre boutique.",
  empty_audit_logs_cta: "Aller au tableau de bord",

  empty_a2a_title: "Aucun message d'agent",
  empty_a2a_description: "Les messages apparaîtront lorsque des agents IA collaboreront sur les demandes clients.",
  empty_a2a_cta: "En savoir plus sur A2A",
  empty_a2a_footer: "Disponible sur les plans Growth et supérieurs.",

  empty_exports_title: "Aucun export",
  empty_exports_description: "Exportez vos données analytiques, produits ou commandes en CSV ou JSON.",
  empty_exports_cta: "Créer un export",

  empty_health_title: "Chargement des données de santé",
  empty_health_description: "Les métriques de santé système se rafraîchissent toutes les 30 secondes.",
  empty_health_cta: "Actualiser le statut",
  empty_health_footer: "L'actualisation automatique est active.",

  empty_rate_limit_title: "Aucune donnée de limitation",
  empty_rate_limit_description: "Les statistiques de limitation apparaîtront dès le début du trafic API.",
  empty_rate_limit_cta: "Voir les clés API",

  empty_scheduler_title: "Aucune tâche planifiée",
  empty_scheduler_description: "Planifiez la réindexation du catalogue et l'enrichissement sémantique.",
  empty_scheduler_cta: "Créer une tâche",

  empty_templates_title: "Aucun template installé",
  empty_templates_description: "Parcourez les templates prêts à l'emploi pour recommandations, chatbots et checkout.",
  empty_templates_cta: "Parcourir les templates",

  empty_webhooks_title: "File de webhooks vide",
  empty_webhooks_description: "Les événements apparaîtront ici lorsque Shopify enverra des webhooks.",
  empty_webhooks_cta: "Configurer les webhooks",
  empty_webhooks_footer: "C'est normal si votre boutique n'a pas d'activité récente.",

  empty_products_title: "Aucun produit disponible",
  empty_products_description: "Connectez votre boutique Shopify pour voir votre catalogue.",
  empty_products_cta: "Connecter la boutique",

  empty_orders_title: "Aucune commande IA",
  empty_orders_description: "Les commandes pilotées par l'IA apparaîtront ici dès que les agents commenceront à vendre.",
  empty_orders_cta: "Activer MCP",

  // Settings empty state
  settings_default_title: "Paramètres par défaut",
  settings_default_description: "Votre configuration est pré-remplie avec les paramètres recommandés. Vous pouvez les personnaliser selon vos besoins.",
  settings_mcp_endpoint: "Endpoint MCP",
  settings_mcp_default: "https://mcp.agenticcommerce.com/v1",
  settings_sync_interval: "Intervalle de synchronisation",
  settings_sync_default: "Toutes les 6 heures",
  settings_ai_enrichment: "Enrichissement IA",
  settings_enrichment_default: "Activé (mode automatique)",
  settings_attribution_window: "Fenêtre d'attribution",
  settings_attribution_default: "30 jours",
  configured: "Configuré",

  // Legacy empty states (keep for backwards compatibility)
  empty_notifications: "Pas de notifications — les alertes apparaîtront ici quand vos agents IA interagiront avec votre catalogue.",
  empty_webhooks: "File d'attente vide — les webhooks en attente apparaîtront ici quand des événements seront reçus.",
  empty_audit_logs: "Aucun log d'audit — les événements de sécurité et les actions seront tracés ici automatiquement.",
  empty_a2a_inbox: "Aucun message agent-à-agent — les communications entre agents IA apparaîtront ici.",
  empty_scheduler: "Aucune tâche planifiée — créez des tâches automatisées pour la synchronisation et l'enrichissement.",
  empty_exports: "Aucun export — créez un export pour télécharger vos données analytiques, clients ou commandes.",
  empty_templates: "Aucun template disponible — les templates de configuration apparaîtront bientôt.",
  empty_loyalty_members: "Aucun membre fidélité — les membres seront enregistrés dès qu'un agent IA traitera une commande.",
  empty_api_keys: "Aucune clé API — créez une clé pour permettre aux applications tierces d'accéder à vos données.",
  empty_rate_limits: "Aucune statistique de limitation — les données apparaîtront après les premières requêtes API.",

  // Consent banner
  consent_title: "Cookies & Analytiques",
  consent_message: "Nous utilisons des analytiques pour améliorer votre expérience. Vos données restent anonymes et ne sont jamais vendues.",
  consent_accept: "Accepter",
  consent_decline: "Refuser",

  // Toast messages
  toast_key_copied: "Clé API copiée dans le presse-papiers",
  toast_dlq_purged: "File des échecs purgée avec succès",
  toast_rate_limits_flushed: "Statistiques de limitation vidées",
  toast_export_created: "Export créé avec succès",
  toast_template_installed: "Template installé avec succès",
  toast_template_uninstalled: "Template désinstallé",
  toast_config_saved: "Configuration sauvegardée",
  toast_task_executed: "Tâche exécutée avec succès",
  toast_queue_processed: "File d'attente traitée",

  // Dashboard Tabs
  tab_overview: "Vue d'ensemble",
  tab_analytics: "Analytics",
  tab_plans: "Plans",
  tab_configuration: "Configuration",

  // PlanSelector table view
  view_cards: "Vue cartes",
  view_table: "Vue tableau",
  feature_support: "Support",
  feature_analytics: "Analytics",
  feature_api_access: "Accès API",
  included: "Inclus",
  not_included: "Non inclus",
  select_plan: "Choisir",

  // AnalyticsFunnel export
  export_data: "Exporter",
  export_csv: "Exporter en CSV",
  export_pdf: "Exporter en PDF",
  export_clipboard: "Copier dans le presse-papier",
  toast_exported_csv: "Données exportées en CSV",
  toast_copied_clipboard: "Données copiées dans le presse-papier",

  // Embed Guide
  embed_guide_title: "Intégrer le widget IA dans votre boutique",
  embed_step1_title: "Accédez à l'éditeur de thème",
  embed_step1_desc: "Allez dans Boutique en ligne → Thèmes → Personnaliser.",
  embed_step2_title: "Activez l'App Embed",
  embed_step2_desc: "Dans la section App Embeds, recherchez et activez le bloc suivant :",
  embed_step3_title: "Vérifiez l'installation",
  embed_step3_desc: "Sauvegardez et visitez votre boutique. Le suivi IA est maintenant actif.",
  embed_code_snippet: "AI Agent Attribution",
  embed_installed: "Widget installé",
  embed_view_docs: "Voir la documentation complète",
  toast_code_copied: "Copié !",

  // Support FAB
  support_title: "Besoin d'aide ?",
  support_email: "Email",
  support_description: "Décrivez votre problème",
  support_category: "Catégorie",
  support_category_bug: "Bug",
  support_category_question: "Question",
  support_category_suggestion: "Suggestion",
  support_send: "Envoyer",
  support_sent: "Ticket envoyé avec succès !",
  support_help_center: "Centre d'aide",

  // Keyboard Shortcuts
  shortcuts_modal_title: "Raccourcis clavier",
  shortcuts_key: "Touche",
  shortcuts_action: "Action",
  shortcut_refresh: "Rafraîchir le dashboard",
  shortcut_notifications: "Ouvrir/fermer les notifications",
  shortcut_plans: "Aller à l'onglet Plans",
  shortcut_help: "Afficher l'aide des raccourcis",
  shortcut_close: "Fermer la modale / popover",
  shortcuts_footer_label: "Raccourcis : ?",

  // Dashboard Customization
  customize: "Personnaliser",
  customize_done: "Terminé",
  customize_reset: "Réinitialiser",
  widget_performance: "Performance IA",
  widget_roi: "ROI & Plan",
  widget_funnel: "Entonnoir IA",
  widget_ttv: "Time-to-Value",
  widget_onboarding: "Onboarding",

  // Compact View
  compact_view: "Vue compacte",
  normal_view: "Vue normale",

  // Funnel Labels (natural language)
  funnel_add_to_cart_rate: "Taux d'ajout au panier",
  funnel_add_to_cart_sub: "{rate}% des vues",
  funnel_completion_rate: "Taux de finalisation",
  funnel_completion_sub: "{rate}% des paniers",
  funnel_views_label: "Vues",
  funnel_carts_label: "Paniers",
  funnel_orders_label: "Commandes",

  // Activity Log
  activity_log_title: "Journal d'activité",
  activity_log_empty: "Aucune activité récente.",
  activity_log_view_all: "Voir tout l'historique",
  activity_type_sync: "Synchronisation catalogue",
  activity_type_enrichment: "Enrichissement IA",
  activity_type_plan_change: "Changement de plan",
  activity_type_error_resolved: "Erreur résolue",
  activity_type_config_update: "Mise à jour configuration",
  activity_ago_just_now: "à l'instant",
  activity_ago_minutes: "il y a {n} min",
  activity_ago_hours: "il y a {n}h",
  activity_ago_days: "il y a {n}j",

  // ROI dedup - replacement metric
  first_ai_sale: "Première vente IA",
  first_ai_sale_none: "Pas encore de vente IA",

  // Login Page
  login_title: "Connecter votre boutique",
  login_subtitle: "Entrez le domaine de votre boutique Shopify pour continuer",
  login_shop_domain: "Domaine de la boutique",
  login_domain_help: "Entrez votre domaine myshopify.com",
  login_continue: "Continuer avec Shopify",
  login_connecting: "Connexion...",
  login_security_notice: "Authentification sécurisée via Shopify OAuth 2.0",
  login_no_session: "Aucune session d'authentification fournie. Veuillez démarrer le processus de connexion depuis votre application.",
  login_network_error: "Impossible de se connecter au serveur. Vérifiez votre connexion et réessayez.",
  login_rate_limit: "Trop de tentatives. Veuillez patienter et réessayer.",
  login_invalid_domain: "Domaine de boutique invalide",
  login_validation_error: "Échec de la validation du domaine",
  login_session_expired: "Votre session a expiré. Veuillez recommencer.",
  login_session_expired_title: "Session expirée",
  login_session_expired_message: "Votre session d'authentification a expiré. Veuillez retourner à votre application et recommencer le processus de connexion.",
  login_go_home: "Retour à l'accueil",
  login_generic_error: "Une erreur est survenue",
};

const EN: Translations = {
  dashboard_title: "Agentic Commerce Dashboard",
  refresh: "Refresh",
  ai_performance: "AI Performance",
  ai_attributed_revenue: "AI-Attributed Revenue",
  ai_orders: "AI Orders",
  order_limit_reached: "You've reached the AI order limit for your plan. Upgrade to continue.",
  period_label: "Period",
  current_plan: "Current Plan",
  plan: "Plan",
  subscription: "Subscription",
  free: "Free",
  per_month: "/month",
  incremental_revenue: "Incremental Revenue",
  max_products: "Max Products",
  upgrade_plan: "Upgrade Plan",
  instructions_title: "Instructions",
  instructions_embed: 'Make sure the "AI Agent Attribution" App Embed is enabled in your theme editor for AI sales tracking to work.',
  instructions_detail: 'Go to Online Store → Themes → Customize → App Embeds and enable the "AI Agent Attribution" block.',
  retry: "Retry",

  onboarding_title: "Initial Setup",
  onboarding_step_connect: "Step 1: Connection",
  onboarding_step_connect_desc: "Verify connection to your Shopify store and API permissions.",
  onboarding_step_sync: "Step 2: Sync",
  onboarding_step_sync_desc: "Sync your product catalog and configure webhooks.",
  onboarding_step_enrich: "Step 3: AI Enrichment",
  onboarding_step_enrich_desc: "Enrich your first products with the AI semantic engine.",
  onboarding_start: "Start Setup",
  onboarding_resume: "Resume",
  onboarding_complete: "Complete",
  onboarding_ready: "Your store is ready! AI agents can now discover and recommend your products.",
  onboarding_steps: "steps",
  onboarding_done: "Done",

  notifications: "Notifications",
  mark_all_read: "Mark all as read",
  no_notifications: "No notifications yet.",

  analytics_title: "Advanced AI Funnel",
  ai_views: "AI Views",
  ai_carts: "AI Carts",
  ai_funnel: "AI Funnel",
  total_revenue: "Total AI Revenue",
  view_to_cart: "View → Cart",
  cart_to_order: "Cart → Order",
  view_to_order: "View → Order",

  a2a_inbox: "A2A Inbox",
  a2a_messages: "Agent-to-Agent Messages",
  a2a_no_messages: "No A2A messages yet.",

  language: "Language",
  switch_language: "Passer en français",

  loyalty_program: "Loyalty Program",
  loyalty_members: "Members",
  loyalty_points: "Points",
  loyalty_tier: "Tier",
  loyalty_rewards: "Rewards",
  loyalty_earn: "Earn Points",
  loyalty_redeem: "Redeem Points",

  developer_api: "Developer API",
  api_keys: "API Keys",
  create_api_key: "Create API Key",
  revoke_key: "Revoke",
  api_scopes: "Scopes",
  api_usage: "Usage",

  templates_marketplace: "Templates Marketplace",
  browse_templates: "Browse Templates",
  installed_templates: "Installed Templates",
  install_template: "Install",
  submit_template: "Submit Template",
  template_category: "Category",

  system_health: "System Health",
  health_status: "Health Status",
  healthy: "Healthy",
  degraded: "Degraded",
  unhealthy: "Unhealthy",
  uptime: "Uptime",
  memory_usage: "Memory Usage",

  rate_limiting: "Rate Limiting",
  rate_limit_stats: "Rate Limit Statistics",
  requests_blocked: "Requests Blocked",
  block_rate: "Block Rate",

  webhook_queue: "Webhook Queue",
  webhook_pending: "Pending Webhooks",
  webhook_completed: "Completed Webhooks",
  dead_letter_queue: "Dead Letter Queue",
  retry_job: "Retry",
  purge_dlq: "Purge Dead Letter Queue",

  scheduled_tasks: "Scheduled Tasks",
  task_name: "Task Name",
  task_schedule: "Schedule",
  task_last_run: "Last Run",
  task_next_run: "Next Run",
  run_now: "Run Now",

  audit_logs: "Audit Logs",
  audit_action: "Action",
  audit_severity: "Severity",
  audit_actor: "Actor",
  audit_timestamp: "Timestamp",

  data_export: "Data Export",
  export_format: "Export Format",
  export_type: "Export Type",
  download_export: "Download Export",
  create_export: "Create Export",

  billing: "Billing",
  billing_history: "Billing History",
  no_billing_history: "No billing history yet.",
  plan_name: "Plan Name",
  price: "Price",
  upgrade_downgrade: "Change Plan",
  orders_processed: "Orders Processed",
  emails_sent: "Emails Sent",

  active: "Active",
  active_members: "Active Members",
  all_categories: "All Categories",
  analytics_funnel: "Analytics Funnel",
  analytics_revenue: "Analytics Revenue",
  browse: "Browse",
  cancel: "Cancel",
  category: "Category",
  configuration: "Configuration",
  configure: "Configure",
  configure_loyalty: "Configure Loyalty",
  confirm_revoke_key: "Are you sure you want to revoke this API key?",
  confirm_uninstall_template: "Are you sure you want to uninstall this template?",
  copy: "Copy",
  create: "Create",
  created: "Created",
  current_blocked: "Currently Blocked",
  customer: "Customer",
  customer_data: "Customer Data",
  dismiss: "Dismiss",
  download: "Download",
  email_templates: "Email Templates",
  entries: "Entries",
  error_creating_export: "Error creating export",
  error_creating_key: "Error creating key",
  error_downloading_export: "Error downloading export",
  error_installing_template: "Error installing template",
  error_loading_data: "Error loading data",
  error_revoking_key: "Error revoking key",
  error_saving_data: "Error saving data",
  error_uninstalling_template: "Error uninstalling template",
  exports: "Exports",
  failed: "Failed",
  format: "Format",
  from_agent: "From Agent",
  id: "ID",
  install: "Install",
  installed: "Installed",
  installs: "Installs",
  intent: "Intent",
  key: "Key",
  key_created_successfully: "API key created successfully!",
  key_name: "Key Name",
  last_activity: "Last Activity",
  loyalty_templates: "Loyalty Templates",
  max_requests: "Max Requests",
  message: "Message",
  messages: "Messages",
  name: "Name",
  no_exports: "No exports yet.",
  no_installed_templates: "No installed templates.",
  order_history: "Order History",
  points: "Points",
  points_per_dollar: "Points per Dollar",
  production_api_key: "Production API Key",
  read_analytics: "Read Analytics",
  read_loyalty: "Read Loyalty",
  recent_activity: "Recent Activity",
  recent_message: "Recent Message",
  redemption_value: "Redemption Value",
  save: "Save",
  save_key_warning: "Save this key now — it won't be shown again.",
  discard: "Discard",
  unsaved_changes: "Unsaved changes",
  unsaved_changes_message: "You have unsaved changes. Do you want to discard them?",
  uninstall_template_title: "Uninstall template",
  scopes: "Scopes",
  search: "Search",
  search_templates: "Search templates",
  select_export_type: "Select export type",
  select_scopes: "Select scopes",
  sms_templates: "SMS Templates",
  status: "Status",
  templates: "Templates",
  tier: "Tier",
  timestamp: "Timestamp",
  total_exports: "Total Exports",
  total_members: "Total Members",
  total_messages: "Total Messages",
  total_points: "Total Points",
  type: "Type",
  uninstall: "Uninstall",
  usage: "Usage",
  window: "Window",
  write_analytics: "Write Analytics",
  write_loyalty: "Write Loyalty",

  plan_free_f1: "Basic AI Catalog",
  plan_free_f2: "10 AI orders/month",
  plan_free_f3: "25 enriched products",
  plan_free_f4: "MCP Server",
  plan_starter_f1: "Everything in Free",
  plan_starter_f2: "100 AI orders/month",
  plan_starter_f3: "200 enriched products",
  plan_starter_f4: "Full Semantic Engine",
  plan_starter_f5: "OpenAI Feeds + llms.txt",
  plan_growth_f1: "Everything in Starter",
  plan_growth_f2: "500 AI orders/month",
  plan_growth_f3: "1,000 enriched products",
  plan_growth_f4: "A2A Messaging",
  plan_growth_f5: "Advanced Analytics",
  plan_growth_f6: "OAuth 2.0 + PKCE",
  plan_enterprise_f1: "Everything in Growth",
  plan_enterprise_f2: "Unlimited AI orders",
  plan_enterprise_f3: "10,000 enriched products",
  plan_enterprise_f4: "Priority Support",
  plan_enterprise_f5: "Guaranteed SLA",
  plan_enterprise_f6: "Custom Configuration",
  unlimited: "Unlimited",
  unknown_error: "Unknown error",

  choose_plan: "Choose Your Plan",
  popular: "Popular",
  ai_orders_per_month: "AI orders/month",
  products: "products",
  upgrade_to_plan: "Upgrade to this plan",
  downgrade: "Downgrade",
  confirm_plan_change: "Confirm plan change",
  confirm_upgrade: "Confirm upgrade",
  confirm_downgrade: "Confirm downgrade",
  plan_change_from: "You are switching from",
  plan_change_to: "to",
  plan_change_effective: "This change will take effect immediately.",
  plan_change_prorated: "You will be charged on a pro-rata basis.",
  downgrade_blocked_title: "Downgrade not possible",
  downgrade_blocked_orders: "{current} AI orders (limit on {plan}: {limit})",
  downgrade_blocked_products: "{current} products (limit on {plan}: {limit})",
  downgrade_blocked_instructions: "To switch to this plan, you must first reduce your usage.",
  understood: "Understood",

  connection_error: "Connection error",
  cannot_connect_store: "Unable to connect to the store",
  sync_failed: "Sync failed",
  enrichment_failed: "Enrichment failed",
  enrichment_stats: "{enriched} product(s) enriched out of {total} total.",

  loading: "Loading…",
  error: "Error",
  completed: "Completed",
  pending: "Pending",

  // Error messages (actionable)
  error_server_title: "Temporary server issue",
  error_server_description: "Our server is experiencing a temporary issue. Please wait a few seconds and try again.",
  error_session_expired_title: "Session expired",
  error_session_expired_description: "Your session has expired. Please reconnect.",
  error_reconnect: "Reconnect",
  error_rate_limit_title: "Too many requests",
  error_rate_limit_description: "Please wait {seconds} seconds before trying again.",
  error_retry_in: "Retry in {seconds}s",
  error_not_found_title: "Data not found",
  error_not_found_description: "The requested data was not found.",
  error_network_title: "Connection issue",
  error_network_description: "Check your internet connection and try again.",
  error_generic_description: "An unexpected error occurred. If the problem persists, contact support.",
  error_field_required: "This field is required",
  error_contact_support: "Contact support",
  error_code_label: "Error code",

  // NotificationBell degraded state
  notif_unavailable_badge: "!",
  notif_unavailable_tooltip: "Notifications are currently unavailable. Please try again later.",

  // Help system
  help_documentation: "Documentation",
  help_contact_support: "Contact support",
  help_report_bug: "Report a bug",
  help_learn_more: "Learn more",
  help_footer_text: "Need help? Check our {documentation} or {contact_support}.",
  help_keyboard_shortcut: "Press ? to display help",
  help_section_ai_performance: "This section shows revenue and orders generated through AI recommendations. Optimize your catalog to improve these metrics.",
  help_section_funnel: "The AI funnel measures the visitor journey from recommendation to purchase. Identify which steps to optimize.",
  help_section_plan: "Manage your subscription and track your ROI. Upgrade to a higher plan to unlock more features.",
  help_video_tutorial: "Watch video tutorial",
  help_in_progress: "In progress...",

  // Onboarding complete summary
  onboarding_config_complete_banner: "Setup complete",
  onboarding_products_synced: "{count} products synced",

  // Timestamps
  last_updated: "Last updated",
  last_updated_just_now: "just now",
  last_updated_minutes: "{n} min ago",
  last_updated_hours: "{n}h ago",
  last_updated_stale: "Data may be stale",

  // Tooltips
  tooltip_roi: "Return on investment = (AI Revenue − Subscription cost) / Subscription cost × 100. Your AI generates ${amount} for every $1 invested.",
  tooltip_ai_revenue: "Total revenue generated by AI recommendations over the selected period.",
  tooltip_ai_orders: "Number of orders where AI contributed to the sale, relative to your plan limit.",
  tooltip_view_to_cart: "Percentage of visitors who added a product to cart after an AI recommendation.",
  tooltip_cart_to_order: "Percentage of carts containing recommended products that were completed.",
  tooltip_view_to_order: "Percentage of AI recommendation views that resulted in an order.",

  // Onboarding skip
  skip_for_now: "Skip →",
  skip_onboarding_reminder: "You can restart the setup later from settings.",
  finish_setup: "Finish setup",
  onboarding_complete_title: "Setup complete!",
  resync_catalog: "Resync catalog",

  notif_just_now: "Just now",
  notif_minutes_ago: "{n} min ago",
  notif_hours_ago: "{n}h ago",
  notif_days_ago: "{n}d ago",

  latency: "Latency",
  recent_status_history: "Recent Status History",

  topic: "Topic",
  attempts: "Attempts",
  actions: "Actions",
  purge: "Purge",
  process_queue: "Process Queue",

  never: "Never",
  pause: "Pause",
  enable: "Enable",
  run_due_tasks: "Run Due Tasks",

  flush: "Flush",
  flush_stats: "Flush Statistics",

  all_actions: "All Actions",
  all_severities: "All Severities",
  details: "Details",

  processing: "Processing",
  select_format: "Select Format",

  page_not_found: "Page Not Found",
  page_not_found_desc: "The page you're looking for doesn't exist or has been moved.",
  back_to_dashboard: "Back to Dashboard",

  // Empty States - Page-level
  empty_dashboard_title: "Welcome to Agentic Commerce",
  empty_dashboard_description: "Your store doesn't have any AI data yet. Complete these 3 steps to enable AI agents to discover and sell your products.",
  empty_dashboard_cta: "Start Setup",
  empty_dashboard_step1_title: "1. Install the app embed",
  empty_dashboard_step1_desc: "Enable the 'AI Agent Attribution' block in your theme editor to track AI sales.",
  empty_dashboard_step2_title: "2. Configure your catalog",
  empty_dashboard_step2_desc: "Sync and enrich your products with our AI semantic engine.",
  empty_dashboard_step3_title: "3. Connect an AI agent",
  empty_dashboard_step3_desc: "Share your MCP endpoint with ChatGPT, Claude, or any compatible AI agent.",

  empty_analytics_title: "No analytics data yet",
  empty_analytics_description: "Analytics will appear once AI agents start interacting with your products.",
  empty_analytics_cta: "View Dashboard",
  empty_analytics_secondary_cta: "Learn about AI attribution",

  empty_billing_title: "No active subscription",
  empty_billing_description: "Choose a plan to unlock more AI orders and features.",
  empty_billing_cta: "View Plans",

  empty_loyalty_title: "Loyalty program not configured",
  empty_loyalty_description: "Set up your loyalty program to reward returning AI customers.",
  empty_loyalty_cta: "Configure Loyalty",

  empty_api_keys_title: "No API keys created",
  empty_api_keys_description: "Create an API key to connect external AI agents to your store.",
  empty_api_keys_cta: "Create API Key",
  empty_api_keys_secondary_cta: "Read API documentation",

  empty_audit_logs_title: "No activity recorded",
  empty_audit_logs_description: "Audit logs will appear as events occur in your store.",
  empty_audit_logs_cta: "Go to Dashboard",

  empty_a2a_title: "No agent messages yet",
  empty_a2a_description: "Messages will appear when AI agents collaborate on customer requests.",
  empty_a2a_cta: "Learn about A2A",
  empty_a2a_footer: "Available on Growth plans and above.",

  empty_exports_title: "No exports yet",
  empty_exports_description: "Export your analytics, products, or order data in CSV or JSON.",
  empty_exports_cta: "Create Export",

  empty_health_title: "Health data loading",
  empty_health_description: "System health metrics refresh every 30 seconds.",
  empty_health_cta: "Refresh status",
  empty_health_footer: "Auto-refresh is active.",

  empty_rate_limit_title: "No rate limit data",
  empty_rate_limit_description: "Rate limit stats will appear once API traffic begins.",
  empty_rate_limit_cta: "View API Keys",

  empty_scheduler_title: "No scheduled tasks",
  empty_scheduler_description: "Schedule catalog reindexing and semantic enrichment.",
  empty_scheduler_cta: "Create Task",

  empty_templates_title: "No templates installed",
  empty_templates_description: "Browse pre-built templates for recommendations, chatbots, and checkout flows.",
  empty_templates_cta: "Browse Templates",

  empty_webhooks_title: "Webhook queue is empty",
  empty_webhooks_description: "Events will appear here as Shopify sends webhooks.",
  empty_webhooks_cta: "Configure webhooks",
  empty_webhooks_footer: "This is normal if your store has no recent activity.",

  empty_products_title: "No products available",
  empty_products_description: "Connect your Shopify store to see your catalog.",
  empty_products_cta: "Connect Store",

  empty_orders_title: "No AI-driven orders yet",
  empty_orders_description: "AI-driven orders will appear here once agents start selling.",
  empty_orders_cta: "Enable MCP",

  // Settings empty state
  settings_default_title: "Default Settings",
  settings_default_description: "Your configuration is pre-filled with recommended settings. You can customize them according to your needs.",
  settings_mcp_endpoint: "MCP Endpoint",
  settings_mcp_default: "https://mcp.agenticcommerce.com/v1",
  settings_sync_interval: "Sync Interval",
  settings_sync_default: "Every 6 hours",
  settings_ai_enrichment: "AI Enrichment",
  settings_enrichment_default: "Enabled (auto mode)",
  settings_attribution_window: "Attribution Window",
  settings_attribution_default: "30 days",
  configured: "Configured",

  // Legacy empty states (keep for backwards compatibility)
  empty_notifications: "No notifications yet — alerts will appear here when AI agents interact with your catalog.",
  empty_webhooks: "Queue is empty — pending webhooks will appear here when events are received.",
  empty_audit_logs: "No audit logs yet — security events and actions will be tracked here automatically.",
  empty_a2a_inbox: "No agent-to-agent messages yet — communications between AI agents will appear here.",
  empty_scheduler: "No scheduled tasks yet — create automated tasks for syncing and enrichment.",
  empty_exports: "No exports yet — create an export to download your analytics, customer, or order data.",
  empty_templates: "No templates available yet — configuration templates will appear soon.",
  empty_loyalty_members: "No loyalty members yet — members will be registered as AI agents process orders.",
  empty_api_keys: "No API keys yet — create a key to allow third-party apps to access your data.",
  empty_rate_limits: "No rate limit stats yet — data will appear after the first API requests.",

  // Consent banner
  consent_title: "Cookies & Analytics",
  consent_message: "We use analytics to improve your experience. Your data stays anonymous and is never sold.",
  consent_accept: "Accept",
  consent_decline: "Decline",

  // Toast messages
  toast_key_copied: "API key copied to clipboard",
  toast_dlq_purged: "Dead letter queue purged successfully",
  toast_rate_limits_flushed: "Rate limit statistics flushed",
  toast_export_created: "Export created successfully",
  toast_template_installed: "Template installed successfully",
  toast_template_uninstalled: "Template uninstalled",
  toast_config_saved: "Configuration saved",
  toast_task_executed: "Task executed successfully",
  toast_queue_processed: "Queue processed successfully",

  // Dashboard Tabs
  tab_overview: "Overview",
  tab_analytics: "Analytics",
  tab_plans: "Plans",
  tab_configuration: "Configuration",

  // PlanSelector table view
  view_cards: "Card view",
  view_table: "Table view",
  feature_support: "Support",
  feature_analytics: "Analytics",
  feature_api_access: "API Access",
  included: "Included",
  not_included: "Not included",
  select_plan: "Select",

  // AnalyticsFunnel export
  export_data: "Export",
  export_csv: "Export as CSV",
  export_pdf: "Export as PDF",
  export_clipboard: "Copy to clipboard",
  toast_exported_csv: "Data exported as CSV",
  toast_copied_clipboard: "Data copied to clipboard",

  // Embed Guide
  embed_guide_title: "Integrate the AI widget into your store",
  embed_step1_title: "Open the theme editor",
  embed_step1_desc: "Go to Online Store \u2192 Themes \u2192 Customize.",
  embed_step2_title: "Enable the App Embed",
  embed_step2_desc: "In the App Embeds section, find and enable the following block:",
  embed_step3_title: "Verify the installation",
  embed_step3_desc: "Save and visit your store. AI tracking is now active.",
  embed_code_snippet: "AI Agent Attribution",
  embed_installed: "Widget installed",
  embed_view_docs: "View full documentation",
  toast_code_copied: "Copied!",

  // Support FAB
  support_title: "Need help?",
  support_email: "Email",
  support_description: "Describe your issue",
  support_category: "Category",
  support_category_bug: "Bug",
  support_category_question: "Question",
  support_category_suggestion: "Suggestion",
  support_send: "Send",
  support_sent: "Ticket sent successfully!",
  support_help_center: "Help Center",

  // Keyboard Shortcuts
  shortcuts_modal_title: "Keyboard Shortcuts",
  shortcuts_key: "Key",
  shortcuts_action: "Action",
  shortcut_refresh: "Refresh dashboard",
  shortcut_notifications: "Toggle notifications",
  shortcut_plans: "Go to Plans tab",
  shortcut_help: "Show keyboard shortcuts",
  shortcut_close: "Close modal / popover",
  shortcuts_footer_label: "Shortcuts: ?",

  // Dashboard Customization
  customize: "Customize",
  customize_done: "Done",
  customize_reset: "Reset",
  widget_performance: "AI Performance",
  widget_roi: "ROI & Plan",
  widget_funnel: "AI Funnel",
  widget_ttv: "Time-to-Value",
  widget_onboarding: "Onboarding",

  // Compact View
  compact_view: "Compact view",
  normal_view: "Normal view",

  // Funnel Labels (natural language)
  funnel_add_to_cart_rate: "Add to cart rate",
  funnel_add_to_cart_sub: "{rate}% of views",
  funnel_completion_rate: "Completion rate",
  funnel_completion_sub: "{rate}% of carts",
  funnel_views_label: "Views",
  funnel_carts_label: "Carts",
  funnel_orders_label: "Orders",

  // Activity Log
  activity_log_title: "Activity Log",
  activity_log_empty: "No recent activity.",
  activity_log_view_all: "View full history",
  activity_type_sync: "Catalog sync",
  activity_type_enrichment: "AI enrichment",
  activity_type_plan_change: "Plan change",
  activity_type_error_resolved: "Error resolved",
  activity_type_config_update: "Configuration update",
  activity_ago_just_now: "Just now",
  activity_ago_minutes: "{n} min ago",
  activity_ago_hours: "{n}h ago",
  activity_ago_days: "{n}d ago",

  // ROI dedup - replacement metric
  first_ai_sale: "First AI sale",
  first_ai_sale_none: "No AI sale yet",

  // Login Page
  login_title: "Connect Your Store",
  login_subtitle: "Enter your Shopify store domain to continue",
  login_shop_domain: "Shop Domain",
  login_domain_help: "Enter your myshopify.com domain",
  login_continue: "Continue with Shopify",
  login_connecting: "Connecting...",
  login_security_notice: "Secure authentication powered by Shopify OAuth 2.0",
  login_no_session: "No authentication session provided. Please start the login flow from your application.",
  login_network_error: "Unable to connect to the server. Please check your connection and try again.",
  login_rate_limit: "Too many attempts. Please wait and try again.",
  login_invalid_domain: "Invalid shop domain",
  login_validation_error: "Failed to validate domain",
  login_session_expired: "Your session has expired. Please start over.",
  login_session_expired_title: "Session Expired",
  login_session_expired_message: "Your authentication session has expired. Please return to your application and start the login process again.",
  login_go_home: "Go to Home",
  login_generic_error: "An error occurred",
};

export const TRANSLATIONS: Record<Locale, Translations> = { fr: FR, en: EN };

export function getTranslations(locale: Locale): Translations {
  return TRANSLATIONS[locale] || FR;
}

// ─── React Context ───────────────────────────────────────────────────────────

export interface I18nContextValue {
  locale: Locale;
  t: Translations;
  setLocale: (locale: Locale) => void;
}

export const I18nContext = createContext<I18nContextValue>({
  locale: "fr",
  t: FR,
  setLocale: () => {},
});

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
