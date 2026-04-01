/**
 * OAuth Repository Interface
 * 
 * Abstracts OAuth authorization codes, access tokens, and pending sessions.
 * Implementations can target Redis, PostgreSQL, or other data stores.
 */

export interface StoredAuthorizationCode {
  code: string;
  clientId: string;
  redirectUri: string;
  scope: string;
  userId: string;
  expiresAt: string;
  codeChallenge?: string;
  codeChallengeMethod?: string;
}

export interface StoredAccessToken {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  scope: string;
  userId: string;
  clientId: string;
  issuedAt: string;
}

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

export interface IOAuthRepository {
  // Authorization codes
  saveAuthCode(code: string, data: StoredAuthorizationCode): Promise<void>;
  getAuthCode(code: string): Promise<StoredAuthorizationCode | null>;
  deleteAuthCode(code: string): Promise<void>;
  
  // Access tokens
  saveAccessToken(token: string, data: StoredAccessToken): Promise<void>;
  getAccessToken(token: string): Promise<StoredAccessToken | null>;
  deleteAccessToken(token: string): Promise<void>;
  
  // Pending auth sessions
  savePendingSession(sessionId: string, session: PendingAuthSession): Promise<void>;
  getPendingSession(sessionId: string): Promise<PendingAuthSession | null>;
  deletePendingSession(sessionId: string): Promise<void>;
}
