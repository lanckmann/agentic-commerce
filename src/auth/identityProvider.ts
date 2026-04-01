import { Express, Request, Response } from "express";
import express from "express";
import crypto from "crypto";
import rateLimit from "express-rate-limit";
import { oauthCodeStore, accessTokenStore, RedisStore } from "../cache/redisClient.js";
import { logger } from "../utils/logger.js";
import { ValidationError, AuthenticationError } from "../errors/index.js";
import { ShopifyClient } from "../shopifyClient.js";
import { validateOAuthState } from "../lib/security.js";

const authRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  message: { error: "too_many_requests", error_description: "Too many authentication requests, please try again later" },
  standardHeaders: true,
  legacyHeaders: false,
});

export interface PendingAuthSession {
  sessionId: string;
  clientId: string;
  redirectUri: string;
  scope: string;
  state?: string;
  codeChallenge?: string;
  codeChallengeMethod?: string;
  createdAt: number;
}

const pendingAuthSessionStore = new RedisStore<PendingAuthSession>("oauth:pending", 600);

export interface OAuthConfig {
  issuer: string;
  clientId: string;
  clientSecret: string;
  tokenExpiresIn: number;
  allowedClientIds?: string[];
}

export interface MultipassConfig {
  secret: string;
  storeDomain: string;
}

export interface MultipassCustomerData {
  email: string;
  created_at?: string;
  first_name?: string;
  last_name?: string;
  tag_string?: string;
  identifier?: string;
  remote_ip?: string;
  return_to?: string;
  [key: string]: string | undefined;
}

export class ShopifyMultipass {
  private encryptionKey: Buffer;
  private signatureKey: Buffer;

  constructor(secret: string) {
    if (!secret) {
      throw new AuthenticationError("Multipass secret is required");
    }

    const keyMaterial = crypto.createHash("sha256").update(secret).digest();

    this.encryptionKey = keyMaterial.subarray(0, 16);
    this.signatureKey = keyMaterial.subarray(16, 32);
  }

  generateToken(customerData: MultipassCustomerData): string {
    if (!customerData.email) {
      throw new ValidationError("Customer email is required for Multipass", { field: "email" });
    }

    const dataWithTimestamp = {
      ...customerData,
      created_at: customerData.created_at || new Date().toISOString(),
    };

    const json = JSON.stringify(dataWithTimestamp);

    const iv = crypto.randomBytes(16);

    const cipher = crypto.createCipheriv("aes-128-cbc", this.encryptionKey, iv);
    const encrypted = Buffer.concat([
      cipher.update(json, "utf8"),
      cipher.final(),
    ]);

    const ciphertext = Buffer.concat([iv, encrypted]);

    const signature = crypto
      .createHmac("sha256", this.signatureKey)
      .update(ciphertext)
      .digest();

    const token = Buffer.concat([ciphertext, signature]);

    return token
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_");
  }

  generateLoginUrl(customerData: MultipassCustomerData, storeDomain: string): string {
    const token = this.generateToken(customerData);
    return `https://${storeDomain}/account/login/multipass/${token}`;
  }
}

function getApprovedClientIds(): string[] {
  const envClientIds = process.env.OAUTH_APPROVED_CLIENT_IDS;

  if (!envClientIds) {
    return [];
  }

  return envClientIds.split(",").map((id) => id.trim()).filter((id) => id.length > 0);
}

function isClientApproved(clientId: string, config: OAuthConfig): boolean {
  const approvedIds = config.allowedClientIds || getApprovedClientIds();

  if (approvedIds.length === 0) {
    return clientId === config.clientId;
  }

  return approvedIds.includes(clientId);
}

export interface AuthorizationCode {
  code: string;
  clientId: string;
  redirectUri: string;
  scope: string;
  userId: string;
  expiresAt: Date;
  codeChallenge?: string;
  codeChallengeMethod?: string;
}

export interface AccessToken {
  accessToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  scope: string;
  userId: string;
  clientId: string;
  issuedAt: Date;
}

export interface TestUser {
  id: string;
  email: string;
  name: string;
}

const SUPPORTED_SCOPES = [
  "ucp:scopes:checkout_session",
  "ucp:scopes:order_read",
  "ucp:scopes:order_write",
];

// TEST_USER removed for production security
// User identity must be provided via Shopify Customer Account API or Multipass

function generateRandomString(length: number): string {
  return crypto.randomBytes(length).toString("base64url").slice(0, length);
}

function validateClientSecretBasic(
  authHeader: string | undefined,
  config: OAuthConfig
): boolean {
  if (!authHeader || !authHeader.startsWith("Basic ")) {
    return false;
  }

  try {
    const base64Credentials = authHeader.slice(6);
    const credentials = Buffer.from(base64Credentials, "base64").toString("utf8");
    const [clientId, clientSecret] = credentials.split(":");

    return clientId === config.clientId && clientSecret === config.clientSecret;
  } catch {
    return false;
  }
}

function validateScopes(requestedScopes: string): { valid: boolean; scopes: string[]; invalidScopes: string[] } {
  const scopes = requestedScopes.split(" ").filter((s) => s.length > 0);
  const validScopes = scopes.filter((scope) => SUPPORTED_SCOPES.includes(scope));
  const invalidScopes = scopes.filter((scope) => !SUPPORTED_SCOPES.includes(scope));
  return { valid: invalidScopes.length === 0, scopes: validScopes, invalidScopes };
}

function isRedirectUriAllowed(redirectUri: string): boolean {
  const allowedUris = (process.env.OAUTH_ALLOWED_REDIRECT_URIS || "")
    .split(",")
    .map((uri) => uri.trim())
    .filter((uri) => uri.length > 0);
  
  if (allowedUris.length === 0) {
    logger.warn("[OAuth] OAUTH_ALLOWED_REDIRECT_URIS not configured - rejecting all redirect URIs");
    return false;
  }
  
  return allowedUris.includes(redirectUri);
}

export function setupIdentityProvider(app: Express, config: OAuthConfig, shopifyClient?: ShopifyClient): void {
  app.get("/.well-known/oauth-authorization-server", (_req: Request, res: Response) => {
    const metadata = {
      issuer: config.issuer,
      authorization_endpoint: `${config.issuer}/authorize`,
      token_endpoint: `${config.issuer}/token`,
      token_endpoint_auth_methods_supported: ["client_secret_basic"],
      grant_types_supported: ["authorization_code"],
      response_types_supported: ["code"],
      scopes_supported: SUPPORTED_SCOPES,
      code_challenge_methods_supported: ["S256"],
      service_documentation: `${config.issuer}/docs`,
      ui_locales_supported: ["en"],
    };

    res.json(metadata);
  });

  app.get("/authorize", authRateLimiter, async (req: Request, res: Response) => {
    const {
      response_type,
      client_id,
      redirect_uri,
      scope,
      state,
      code_challenge,
      code_challenge_method,
    } = req.query;

    if (response_type !== "code") {
      res.status(400).json({
        error: "unsupported_response_type",
        error_description: "Only 'code' response type is supported",
      });
      return;
    }

    if (!isClientApproved(client_id as string, config)) {
      res.status(400).json({
        error: "invalid_client",
        error_description: "Client not in approved allowlist",
      });
      return;
    }

    if (!redirect_uri || typeof redirect_uri !== "string") {
      res.status(400).json({
        error: "invalid_request",
        error_description: "redirect_uri is required",
      });
      return;
    }

    if (!isRedirectUriAllowed(redirect_uri)) {
      logger.warn({ redirect_uri }, "[OAuth] Blocked unauthorized redirect_uri");
      res.status(400).json({
        error: "invalid_request",
        error_description: "redirect_uri is not in the allowed list",
      });
      return;
    }

    const requestedScope = (scope as string) || "";
    const scopeValidation = validateScopes(requestedScope);

    if (!scopeValidation.valid) {
      logger.warn({ invalidScopes: scopeValidation.invalidScopes }, "[OAuth] Invalid scopes requested");
      res.status(400).json({
        error: "invalid_scope",
        error_description: `Unsupported scopes: ${scopeValidation.invalidScopes.join(", ")}`,
      });
      return;
    }

    // H-3 FIX: Reject the deprecated "plain" PKCE method explicitly.
    // Only S256 is accepted. If a code_challenge is provided, the method
    // must be S256 (or omitted, in which case we default to S256 above).
    if (code_challenge_method && code_challenge_method !== "S256") {
      res.status(400).json({
        error: "invalid_request",
        error_description: "Only S256 code_challenge_method is supported. The 'plain' method has been removed for security.",
      });
      return;
    }

    /**
     * SECURITY: OAuth Authorization Flow with Real User Authentication
     * 
     * Instead of auto-generating an authorization code with TEST_USER,
     * we store the pending authorization request in Redis and redirect
     * to a login page where the user must authenticate.
     * 
     * TODO: Frontend Integration with Shopify Customer Account API
     * 
     * 1. The frontend login page (/login) should:
     *    - Display a login form or "Sign in with Shopify" button
     *    - Use Shopify Customer Account API for authentication:
     *      https://shopify.dev/docs/api/customer
     *    - After successful Shopify authentication, call POST /oauth/complete-auth
     *      with the auth_session ID and the authenticated customer ID
     * 
     * 2. POST /oauth/complete-auth endpoint should:
     *    - Verify the customer is authenticated via Shopify
     *    - Retrieve the pending auth session from Redis
     *    - Generate the AuthorizationCode with the real customer ID
     *    - Redirect to the original redirect_uri with the code
     * 
     * 3. For Shopify Multipass integration:
     *    - Use ShopifyMultipass class to generate login URLs
     *    - Verify customer identity via Multipass token validation
     */
    const sessionId = generateRandomString(32);
    
    const pendingSession: PendingAuthSession = {
      sessionId,
      clientId: client_id as string,
      redirectUri: redirect_uri,
      scope: scopeValidation.scopes.join(" ") || "ucp:scopes:checkout_session",
      state: state as string | undefined,
      codeChallenge: code_challenge as string | undefined,
      codeChallengeMethod: code_challenge ? "S256" : undefined,
      createdAt: Date.now(),
    };

    await pendingAuthSessionStore.set(sessionId, pendingSession);

    const loginUrl = process.env.OAUTH_LOGIN_URL || "/login";
    res.redirect(302, `${loginUrl}?auth_session=${sessionId}`);
  });

  app.post("/oauth/complete-auth", authRateLimiter, express.json({ limit: "1mb" }), express.urlencoded({ extended: true }), async (req: Request, res: Response) => {
    const { auth_session, customer_id, customer_token, state } = req.body;

    if (!auth_session) {
      res.status(400).json({
        error: "invalid_request",
        error_description: "auth_session is required",
      });
      return;
    }

    // SECURITY: In production, require a verified customer_token (Shopify session or Multipass).
    // A plain customer_id is only accepted in development/test for local testing.
    let verifiedCustomerId: string | null = null;

    if (customer_token && shopifyClient) {
      // Verify the customer token by fetching customer data from Shopify
      try {
        const customerData = await shopifyClient.getCustomerById(customer_token);
        if (customerData) {
          verifiedCustomerId = customerData.id;
        } else {
          logger.warn({ customer_token }, "[OAuth] Customer token verification failed - customer not found");
        }
      } catch (error) {
        logger.error({ error }, "[OAuth] Customer token verification error");
      }
    }

    if (!verifiedCustomerId) {
      if (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test") {
        // Allow plain customer_id only in dev/test
        if (customer_id) {
          verifiedCustomerId = customer_id;
          logger.warn("[OAuth] Accepting unverified customer_id - DEVELOPMENT MODE ONLY");
        }
      }
    }

    if (!verifiedCustomerId) {
      res.status(401).json({
        error: "unauthorized",
        error_description: "A valid customer_token verified via Shopify is required. Plain customer_id is not accepted in production.",
      });
      return;
    }

    const pendingSession = await pendingAuthSessionStore.get(auth_session);

    if (!pendingSession) {
      res.status(400).json({
        error: "invalid_grant",
        error_description: "Authorization session not found or expired",
      });
      return;
    }

    // SECURITY FIX: Timing-safe OAuth state comparison to prevent CSRF
    if (pendingSession.state) {
      if (!state || !validateOAuthState(String(state), pendingSession.state)) {
        logger.warn({ expected: pendingSession.state, received: state }, "[OAuth] CSRF state mismatch - timing-safe comparison failed");
        await pendingAuthSessionStore.delete(auth_session);
        res.status(400).json({
          error: "invalid_request",
          error_description: "State parameter mismatch - possible CSRF attack",
        });
        return;
      }
    }

    await pendingAuthSessionStore.delete(auth_session);

    const authCode: AuthorizationCode = {
      code: generateRandomString(32),
      clientId: pendingSession.clientId,
      redirectUri: pendingSession.redirectUri,
      scope: pendingSession.scope,
      userId: verifiedCustomerId,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      codeChallenge: pendingSession.codeChallenge,
      codeChallengeMethod: pendingSession.codeChallengeMethod || "S256",
    };

    await oauthCodeStore.set(authCode.code, {
      ...authCode,
      expiresAt: authCode.expiresAt.toISOString(),
    });

    const redirectUrl = new URL(pendingSession.redirectUri);
    redirectUrl.searchParams.set("code", authCode.code);
    if (pendingSession.state) {
      redirectUrl.searchParams.set("state", pendingSession.state);
    }

    res.json({
      redirect_url: redirectUrl.toString(),
      code: authCode.code,
    });
  });

  app.post("/token", authRateLimiter, express.json({ limit: "1mb" }), express.urlencoded({ extended: true }), async (req: Request, res: Response) => {
    const isValidClient = validateClientSecretBasic(
      req.headers.authorization,
      config
    );

    if (!isValidClient) {
      res.status(401).json({
        error: "invalid_client",
        error_description: "Client authentication failed",
      });
      return;
    }

    const { grant_type, code, redirect_uri, code_verifier } = req.body;

    if (grant_type !== "authorization_code") {
      res.status(400).json({
        error: "unsupported_grant_type",
        error_description: "Only 'authorization_code' grant type is supported",
      });
      return;
    }

    if (!code || typeof code !== "string") {
      res.status(400).json({
        error: "invalid_request",
        error_description: "Authorization code is required",
      });
      return;
    }

    const storedCode = await oauthCodeStore.get(code);
    const authCode = storedCode ? {
      ...storedCode,
      expiresAt: new Date(storedCode.expiresAt),
    } : null;

    if (!authCode) {
      res.status(400).json({
        error: "invalid_grant",
        error_description: "Invalid or expired authorization code",
      });
      return;
    }

    if (authCode.expiresAt < new Date()) {
      await oauthCodeStore.delete(code);
      res.status(400).json({
        error: "invalid_grant",
        error_description: "Authorization code has expired",
      });
      return;
    }

    if (authCode.redirectUri !== redirect_uri) {
      res.status(400).json({
        error: "invalid_grant",
        error_description: "redirect_uri mismatch",
      });
      return;
    }

    // Enforce PKCE: if auth code was issued with a code_challenge, code_verifier is REQUIRED
    if (authCode.codeChallenge && !code_verifier) {
      res.status(400).json({
        error: "invalid_grant",
        error_description: "code_verifier is required for PKCE-protected authorization codes",
      });
      return;
    }

    if (authCode.codeChallenge && code_verifier) {
      // H-3 FIX: Only S256 is supported. Plain method has been removed.
      const computedChallenge = crypto
        .createHash("sha256")
        .update(code_verifier)
        .digest("base64url");

      if (computedChallenge !== authCode.codeChallenge) {
        res.status(400).json({
          error: "invalid_grant",
          error_description: "Code verifier validation failed",
        });
        return;
      }
    }

    // CRITICAL: Delete auth code BEFORE generating token to prevent TOCTOU replay attacks.
    // If token generation fails after deletion, the client must re-authorize (fail-safe).
    await oauthCodeStore.delete(code);

    const accessToken: AccessToken = {
      accessToken: generateRandomString(64),
      tokenType: "Bearer",
      expiresIn: config.tokenExpiresIn,
      scope: authCode.scope,
      userId: authCode.userId,
      clientId: authCode.clientId,
      issuedAt: new Date(),
    };

    await accessTokenStore.set(accessToken.accessToken, {
      ...accessToken,
      issuedAt: accessToken.issuedAt.toISOString(),
    });

    res.json({
      access_token: accessToken.accessToken,
      token_type: accessToken.tokenType,
      expires_in: accessToken.expiresIn,
      scope: accessToken.scope,
    });
  });

  app.get("/userinfo", async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({
        error: "invalid_token",
        error_description: "Missing or invalid access token",
      });
      return;
    }

    const tokenValue = authHeader.slice(7);
    const storedToken = await accessTokenStore.get(tokenValue);
    const token = storedToken ? {
      ...storedToken,
      issuedAt: new Date(storedToken.issuedAt),
    } as AccessToken : null;

    if (!token) {
      res.status(401).json({
        error: "invalid_token",
        error_description: "Access token not found",
      });
      return;
    }

    const tokenAge = (Date.now() - token.issuedAt.getTime()) / 1000;
    if (tokenAge > token.expiresIn) {
      await accessTokenStore.delete(tokenValue);
      res.status(401).json({
        error: "invalid_token",
        error_description: "Access token has expired",
      });
      return;
    }

    // Fetch customer data from Shopify if client is available
    if (shopifyClient && token.userId) {
      try {
        const customerData = await shopifyClient.getCustomerById(token.userId);
        if (customerData) {
          res.json({
            sub: token.userId,
            email: customerData.email,
            given_name: customerData.firstName,
            family_name: customerData.lastName,
            name: `${customerData.firstName || ""} ${customerData.lastName || ""}`.trim() || undefined,
          });
          return;
        }
      } catch (_error) {
        logger.warn({ userId: token.userId }, "[Identity] Failed to fetch customer data from Shopify");
      }
    }

    // Fallback: return only the user ID if Shopify data unavailable
    res.json({
      sub: token.userId,
    });
  });

  logger.info({
    endpoints: {
      discovery: `${config.issuer}/.well-known/oauth-authorization-server`,
      authorize: `${config.issuer}/authorize`,
      token: `${config.issuer}/token`,
    },
  }, "[Identity] OAuth 2.0 endpoints registered");
}

export async function validateAccessToken(tokenValue: string): Promise<AccessToken | null> {
  const storedToken = await accessTokenStore.get(tokenValue);

  if (!storedToken) {
    return null;
  }

  const token: AccessToken = {
    ...storedToken,
    tokenType: "Bearer",
    issuedAt: new Date(storedToken.issuedAt),
  };

  const tokenAge = (Date.now() - token.issuedAt.getTime()) / 1000;
  if (tokenAge > token.expiresIn) {
    await accessTokenStore.delete(tokenValue);
    return null;
  }

  return token;
}

export function hasScope(token: AccessToken, requiredScope: string): boolean {
  const scopes = token.scope.split(" ");
  return scopes.includes(requiredScope);
}
