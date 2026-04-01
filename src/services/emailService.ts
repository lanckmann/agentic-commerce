/**
 * Transactional Email Service
 * ───────────────────────────
 * Sends key lifecycle emails to merchants:
 *  - Welcome email (after onboarding)
 *  - First AI order notification
 *  - Weekly performance report
 *
 * Uses a pluggable transport (Sendgrid, Mailgun, SMTP, or console for dev).
 * Template rendering is handled in-module with simple string interpolation.
 */

import { logger } from "../utils/logger.js";
import { RedisStore } from "../cache/redisClient.js";

// ─── Types ───────────────────────────────────────────────────────────────────

export type EmailTemplate =
  | "welcome"
  | "first_ai_order"
  | "weekly_report"
  | "plan_upgraded"
  | "limit_warning";

export interface EmailPayload {
  to: string;
  subject: string;
  html: string;
  text: string;
  template: EmailTemplate;
  merchantDomain: string;
}

export interface EmailSendResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

export interface WeeklyReportData {
  shopName: string;
  periodStart: string;
  periodEnd: string;
  aiViews: number;
  aiCarts: number;
  aiOrders: number;
  aiRevenue: number;
  currency: string;
  viewToCartRate: number;
  cartToOrderRate: number;
  topProduct?: string;
  topAgent?: string;
}

// ─── Email Send Tracker (deduplication) ──────────────────────────────────────

const emailLogStore = new RedisStore<{ sentAt: string; template: string }>(
  "email:log",
  86400 * 7 // 7-day dedup window
);

async function hasRecentlySent(
  merchantDomain: string,
  template: EmailTemplate,
  dedupeWindowHours: number = 24
): Promise<boolean> {
  try {
    const key = `${merchantDomain}:${template}`;
    const logged = await emailLogStore.get(key);
    if (!logged) return false;

    const sentAt = new Date(logged.sentAt).getTime();
    const windowMs = dedupeWindowHours * 3600000;
    return Date.now() - sentAt < windowMs;
  } catch {
    return false;
  }
}

async function markAsSent(merchantDomain: string, template: EmailTemplate): Promise<void> {
  try {
    const key = `${merchantDomain}:${template}`;
    await emailLogStore.set(key, { sentAt: new Date().toISOString(), template });
  } catch {
    // non-critical
  }
}

// ─── Transport ───────────────────────────────────────────────────────────────

async function sendEmail(payload: EmailPayload): Promise<EmailSendResult> {
  const transport = process.env.EMAIL_TRANSPORT || "console";

  switch (transport) {
    case "sendgrid": {
      return await sendViaSendgrid(payload);
    }
    case "smtp": {
      return await sendViaSMTP(payload);
    }
    case "console":
    default: {
      // Dev mode: log to console
      logger.info(
        {
          to: payload.to,
          subject: payload.subject,
          template: payload.template,
          merchant: payload.merchantDomain,
        },
        "[Email] (console transport) Would send email"
      );
      return { success: true, messageId: `console_${Date.now()}` };
    }
  }
}

async function sendViaSendgrid(payload: EmailPayload): Promise<EmailSendResult> {
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    logger.warn("[Email] SENDGRID_API_KEY not set");
    return { success: false, error: "SendGrid API key not configured" };
  }

  try {
    const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: payload.to }] }],
        from: {
          email: process.env.EMAIL_FROM || "noreply@agentic-commerce.com",
          name: "Agentic Commerce",
        },
        subject: payload.subject,
        content: [
          { type: "text/plain", value: payload.text },
          { type: "text/html", value: payload.html },
        ],
      }),
    });

    if (response.ok || response.status === 202) {
      const messageId = response.headers.get("x-message-id") || `sg_${Date.now()}`;
      return { success: true, messageId };
    }

    const errorText = await response.text();
    return { success: false, error: `SendGrid error (${response.status}): ${errorText}` };
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Unknown error";
    return { success: false, error: msg };
  }
}

async function sendViaSMTP(payload: EmailPayload): Promise<EmailSendResult> {
  // Placeholder for nodemailer integration
  logger.warn("[Email] SMTP transport not yet implemented, falling back to console");
  return sendEmail({ ...payload });
}

// ─── Template Rendering ──────────────────────────────────────────────────────

function baseLayout(content: string): string {
  return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f7f7f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
<div style="max-width:600px;margin:0 auto;background:#fff;border-radius:8px;overflow:hidden;margin-top:20px;margin-bottom:20px;box-shadow:0 2px 8px rgba(0,0,0,0.05);">
  <div style="background:linear-gradient(135deg,#6366f1,#8b5cf6);padding:24px 32px;">
    <h1 style="color:#fff;margin:0;font-size:22px;">Agentic Commerce</h1>
  </div>
  <div style="padding:32px;">
    ${content}
  </div>
  <div style="padding:16px 32px;background:#f9fafb;border-top:1px solid #e5e7eb;text-align:center;color:#9ca3af;font-size:12px;">
    <p style="margin:0;">Agentic Commerce Engine — IA × Shopify</p>
    <p style="margin:4px 0 0;"><a href="{{unsubscribe_url}}" style="color:#9ca3af;">Se désabonner</a></p>
  </div>
</div>
</body></html>`;
}

function renderWelcomeEmail(shopName: string): { subject: string; html: string; text: string } {
  const subject = `Bienvenue sur Agentic Commerce, ${shopName} !`;
  const html = baseLayout(`
    <h2 style="color:#111827;margin-top:0;">Bienvenue, ${shopName} !</h2>
    <p style="color:#4b5563;line-height:1.6;">
      Votre boutique est maintenant connectée à l'écosystème des agents IA.
      ChatGPT, Claude, Gemini et d'autres assistants IA peuvent désormais
      découvrir et recommander vos produits à leurs utilisateurs.
    </p>
    <h3 style="color:#374151;">Prochaines étapes :</h3>
    <ol style="color:#4b5563;line-height:1.8;">
      <li>Vérifiez que l'enrichissement sémantique de vos produits est actif</li>
      <li>Activez l'App Embed "AI Agent Attribution" dans votre thème</li>
      <li>Consultez votre dashboard pour suivre les performances IA</li>
    </ol>
    <div style="text-align:center;margin:24px 0;">
      <a href="{{dashboard_url}}" style="display:inline-block;background:#6366f1;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:600;">
        Accéder au Dashboard
      </a>
    </div>
  `);
  const text = `Bienvenue sur Agentic Commerce, ${shopName} ! Votre boutique est maintenant connectée aux agents IA.`;
  return { subject, html, text };
}

function renderFirstAiOrderEmail(shopName: string, orderId: string, revenue: string): { subject: string; html: string; text: string } {
  const subject = `🎉 Première commande IA pour ${shopName} !`;
  const html = baseLayout(`
    <h2 style="color:#111827;margin-top:0;">Votre première vente IA !</h2>
    <p style="color:#4b5563;line-height:1.6;">
      Félicitations ! Un agent IA vient de générer votre première commande.
    </p>
    <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:16px;margin:16px 0;">
      <p style="margin:0;color:#166534;font-weight:600;">Commande ${orderId}</p>
      <p style="margin:8px 0 0;color:#166534;font-size:24px;font-weight:700;">${revenue}</p>
    </div>
    <p style="color:#4b5563;line-height:1.6;">
      C'est le début d'un nouveau canal de vente. Les agents IA recommandent
      vos produits à des millions d'utilisateurs chaque jour.
    </p>
    <div style="text-align:center;margin:24px 0;">
      <a href="{{dashboard_url}}" style="display:inline-block;background:#6366f1;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:600;">
        Voir les statistiques
      </a>
    </div>
  `);
  const text = `Première commande IA pour ${shopName} ! Commande ${orderId} — ${revenue}. Consultez votre dashboard pour plus de détails.`;
  return { subject, html, text };
}

function renderWeeklyReportEmail(data: WeeklyReportData): { subject: string; html: string; text: string } {
  const subject = `Rapport hebdo IA — ${data.shopName} (${data.periodStart} → ${data.periodEnd})`;
  const revenueStr = new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: data.currency,
  }).format(data.aiRevenue);

  const html = baseLayout(`
    <h2 style="color:#111827;margin-top:0;">Rapport hebdomadaire</h2>
    <p style="color:#6b7280;margin-bottom:24px;">${data.periodStart} — ${data.periodEnd}</p>

    <table style="width:100%;border-collapse:collapse;margin-bottom:24px;">
      <tr>
        <td style="padding:12px;background:#f3f4f6;border-radius:6px 0 0 0;text-align:center;">
          <p style="margin:0;color:#6b7280;font-size:12px;">Vues IA</p>
          <p style="margin:4px 0 0;color:#111827;font-size:24px;font-weight:700;">${data.aiViews}</p>
        </td>
        <td style="padding:12px;background:#f3f4f6;text-align:center;">
          <p style="margin:0;color:#6b7280;font-size:12px;">Paniers IA</p>
          <p style="margin:4px 0 0;color:#111827;font-size:24px;font-weight:700;">${data.aiCarts}</p>
        </td>
        <td style="padding:12px;background:#f3f4f6;border-radius:0 6px 0 0;text-align:center;">
          <p style="margin:0;color:#6b7280;font-size:12px;">Commandes IA</p>
          <p style="margin:4px 0 0;color:#111827;font-size:24px;font-weight:700;">${data.aiOrders}</p>
        </td>
      </tr>
    </table>

    <div style="background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:16px;margin:16px 0;text-align:center;">
      <p style="margin:0;color:#1e40af;font-size:12px;">Revenu IA total</p>
      <p style="margin:4px 0 0;color:#1e40af;font-size:28px;font-weight:700;">${revenueStr}</p>
    </div>

    <h3 style="color:#374151;">Taux de conversion</h3>
    <table style="width:100%;margin-bottom:16px;">
      <tr>
        <td style="color:#6b7280;padding:4px 0;">Vue → Panier</td>
        <td style="color:#111827;font-weight:600;text-align:right;">${data.viewToCartRate}%</td>
      </tr>
      <tr>
        <td style="color:#6b7280;padding:4px 0;">Panier → Commande</td>
        <td style="color:#111827;font-weight:600;text-align:right;">${data.cartToOrderRate}%</td>
      </tr>
    </table>

    ${data.topProduct ? `<p style="color:#6b7280;">Produit le plus vu par les agents : <strong>${data.topProduct}</strong></p>` : ""}
    ${data.topAgent ? `<p style="color:#6b7280;">Agent le plus actif : <strong>${data.topAgent}</strong></p>` : ""}

    <div style="text-align:center;margin:24px 0;">
      <a href="{{dashboard_url}}" style="display:inline-block;background:#6366f1;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;font-weight:600;">
        Dashboard complet
      </a>
    </div>
  `);

  const text = `Rapport hebdo IA — ${data.shopName}\n${data.periodStart} → ${data.periodEnd}\nVues: ${data.aiViews} | Paniers: ${data.aiCarts} | Commandes: ${data.aiOrders}\nRevenu: ${revenueStr}`;
  return { subject, html, text };
}

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * Send welcome email to a new merchant.
 */
export async function sendWelcomeEmail(
  merchantDomain: string,
  merchantEmail: string,
  shopName: string
): Promise<EmailSendResult> {
  if (await hasRecentlySent(merchantDomain, "welcome", 168)) { // 7 day dedup
    return { success: true, messageId: "deduped" };
  }

  const { subject, html, text } = renderWelcomeEmail(shopName);
  const result = await sendEmail({
    to: merchantEmail,
    subject,
    html,
    text,
    template: "welcome",
    merchantDomain,
  });

  if (result.success) await markAsSent(merchantDomain, "welcome");
  return result;
}

/**
 * Send first AI order celebration email.
 */
export async function sendFirstAiOrderEmail(
  merchantDomain: string,
  merchantEmail: string,
  shopName: string,
  orderId: string,
  revenue: string
): Promise<EmailSendResult> {
  if (await hasRecentlySent(merchantDomain, "first_ai_order", 8760)) { // 1 year dedup
    return { success: true, messageId: "deduped" };
  }

  const { subject, html, text } = renderFirstAiOrderEmail(shopName, orderId, revenue);
  const result = await sendEmail({
    to: merchantEmail,
    subject,
    html,
    text,
    template: "first_ai_order",
    merchantDomain,
  });

  if (result.success) await markAsSent(merchantDomain, "first_ai_order");
  return result;
}

/**
 * Send weekly performance report email.
 */
export async function sendWeeklyReportEmail(
  merchantDomain: string,
  merchantEmail: string,
  data: WeeklyReportData
): Promise<EmailSendResult> {
  if (await hasRecentlySent(merchantDomain, "weekly_report", 144)) { // 6 day dedup
    return { success: true, messageId: "deduped" };
  }

  const { subject, html, text } = renderWeeklyReportEmail(data);
  const result = await sendEmail({
    to: merchantEmail,
    subject,
    html,
    text,
    template: "weekly_report",
    merchantDomain,
  });

  if (result.success) await markAsSent(merchantDomain, "weekly_report");
  return result;
}
