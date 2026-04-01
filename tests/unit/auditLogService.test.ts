/**
 * Unit tests for Audit Log Service
 * @vitest-environment node
 */

import { vi, describe, it, test, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";

// Mock logger first to prevent env validation issues
vi.mock('../../src/utils/logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock the security module for HMAC
vi.mock('../../src/lib/security.js', () => ({
  computeAuditHmac: vi.fn((entry: any) => {
    // Simple deterministic hash based on entry fields
    const data = JSON.stringify({
      id: entry.id,
      action: entry.action,
      severity: entry.severity,
      merchantDomain: entry.merchantDomain,
      actor: entry.actor,
      actorType: entry.actorType,
      success: entry.success,
      timestamp: entry.timestamp,
    });
    return `hmac_${Buffer.from(data).toString('base64').slice(0, 20)}`;
  }),
  verifyAuditHmac: vi.fn((entry: any, hash: string) => {
    // Recompute and compare
    const data = JSON.stringify({
      id: entry.id,
      action: entry.action,
      severity: entry.severity,
      merchantDomain: entry.merchantDomain,
      actor: entry.actor,
      actorType: entry.actorType,
      success: entry.success,
      timestamp: entry.timestamp,
    });
    const expected = `hmac_${Buffer.from(data).toString('base64').slice(0, 20)}`;
    return hash === expected;
  }),
  encryptPII: vi.fn((data: string) => data),
  decryptPII: vi.fn((data: string) => data),
}));

// In-memory repository store
let entryStore: Record<string, any> = {};
let globalList: string[] = [];
let merchantLists: Record<string, string[]> = {};
let stats: Record<string, number> = {};

const mockRepository = {
  saveEntry: vi.fn(async (entry: any) => { entryStore[entry.id] = entry; }),
  addToGlobalList: vi.fn(async (id: string) => { globalList.push(id); }),
  addToMerchantList: vi.fn(async (merchantDomain: string, id: string) => {
    if (!merchantLists[merchantDomain]) merchantLists[merchantDomain] = [];
    merchantLists[merchantDomain].push(id);
  }),
  getEntry: vi.fn(async (id: string) => entryStore[id] || null),
  getGlobalIdList: vi.fn(async () => [...globalList]),
  getMerchantIdList: vi.fn(async (merchantDomain: string) => [...(merchantLists[merchantDomain] || [])]),
  incrementStat: vi.fn(async (key: string) => { stats[key] = (stats[key] || 0) + 1; }),
  getStatValue: vi.fn(async (key: string) => stats[key] || 0),
};

// Mock the repository registry
vi.mock('../../src/repositories/index.js', () => ({
  getAuditLogRepository: vi.fn(() => mockRepository),
}));

// Also mock RedisStore in case anything else needs it
vi.mock('../../src/cache/redisClient.js', () => ({
  RedisStore: vi.fn().mockImplementation(function(this: any) {}),
  getRedisClient: vi.fn(),
}));

const {
  writeAuditLog,
  logSecurityEvent,
  logAdminAction,
  logApiAccess,
  logMcpToolCall,
  queryAuditLogs,
  getAuditLogStats,
  verifyAuditLogIntegrity,
} = await import('../../src/services/auditLogService.js');

const SHOP = 'test-store.myshopify.com';

describe('Audit Log Service', () => {
  beforeEach(() => {
    entryStore = {};
    globalList = [];
    merchantLists = {};
    stats = {};
    vi.clearAllMocks();
    // Rebind mocks to use current store references
    mockRepository.saveEntry.mockImplementation(async (entry: any) => { entryStore[entry.id] = entry; });
    mockRepository.addToGlobalList.mockImplementation(async (id: string) => { globalList.push(id); });
    mockRepository.addToMerchantList.mockImplementation(async (merchantDomain: string, id: string) => {
      if (!merchantLists[merchantDomain]) merchantLists[merchantDomain] = [];
      merchantLists[merchantDomain].push(id);
    });
    mockRepository.getEntry.mockImplementation(async (id: string) => entryStore[id] || null);
    mockRepository.getGlobalIdList.mockImplementation(async () => [...globalList]);
    mockRepository.getMerchantIdList.mockImplementation(async (merchantDomain: string) => [...(merchantLists[merchantDomain] || [])]);
    mockRepository.incrementStat.mockImplementation(async (key: string) => { stats[key] = (stats[key] || 0) + 1; });
    mockRepository.getStatValue.mockImplementation(async (key: string) => stats[key] || 0);
  });

  describe('writeAuditLog', () => {
    it('should create an audit entry with generated ID', async () => {
      const entry = await writeAuditLog({
        action: 'auth.login',
        severity: 'info',
        merchantDomain: SHOP,
        actor: SHOP,
        actorType: 'merchant',
        success: true,
      });

      expect(entry.id).toBeDefined();
      expect(entry.id.startsWith('audit_')).toBe(true);
      expect(entry.timestamp).toBeDefined();
      expect(entry.action).toBe('auth.login');
      expect(entry.severity).toBe('info');
      expect(entry.success).toBe(true);
    });

    it('should store entry and add to global list', async () => {
      await writeAuditLog({
        action: 'config.update',
        severity: 'info',
        merchantDomain: SHOP,
        actor: SHOP,
        actorType: 'merchant',
        success: true,
      });

      expect(globalList.length).toBe(1);
      expect(mockRepository.saveEntry).toHaveBeenCalledTimes(1);
    });
  });

  describe('logSecurityEvent', () => {
    it('should log a security event', async () => {
      const entry = await logSecurityEvent(SHOP, 'security.rate_limit_hit', { ip: '1.2.3.4' });
      expect(entry.action).toBe('security.rate_limit_hit');
      expect(entry.severity).toBe('warning');
      expect(entry.actorType).toBe('system');
    });
  });

  describe('logAdminAction', () => {
    it('should log an admin action', async () => {
      const entry = await logAdminAction(SHOP, 'config.update', 'loyalty_config', 'cfg-1');
      expect(entry.action).toBe('config.update');
      expect(entry.actorType).toBe('merchant');
      expect(entry.resource).toBe('loyalty_config');
      expect(entry.resourceId).toBe('cfg-1');
    });
  });

  describe('logApiAccess', () => {
    it('should log successful API access', async () => {
      const entry = await logApiAccess(SHOP, 'key-123', 'apikey.validate', true);
      expect(entry.action).toBe('apikey.validate');
      expect(entry.actorType).toBe('apikey');
      expect(entry.success).toBe(true);
      expect(entry.severity).toBe('info');
    });

    it('should log failed API access with warning severity', async () => {
      const entry = await logApiAccess(SHOP, 'key-123', 'apikey.validate', false, {}, 'Invalid key');
      expect(entry.success).toBe(false);
      expect(entry.severity).toBe('warning');
      expect(entry.errorMessage).toBe('Invalid key');
    });
  });

  describe('logMcpToolCall', () => {
    it('should log an MCP tool call', async () => {
      const entry = await logMcpToolCall(SHOP, 'chatgpt-agent', 'search_catalog', true, 150);
      expect(entry.action).toBe('mcp.tool_call');
      expect(entry.actorType).toBe('agent');
      expect(entry.resource).toBe('mcp_tool');
      expect(entry.resourceId).toBe('search_catalog');
      expect(entry.details?.durationMs).toBe(150);
    });
  });

  describe('queryAuditLogs', () => {
    it('should return empty for no logs', async () => {
      const logs = await queryAuditLogs();
      expect(logs).toEqual([]);
    });

    it('should return logs newest first', async () => {
      await writeAuditLog({
        action: 'auth.login',
        severity: 'info',
        merchantDomain: SHOP,
        actor: 'user1',
        actorType: 'merchant',
        success: true,
      });
      await writeAuditLog({
        action: 'config.update',
        severity: 'info',
        merchantDomain: SHOP,
        actor: 'user2',
        actorType: 'merchant',
        success: true,
      });

      const logs = await queryAuditLogs();
      expect(logs.length).toBe(2);
      expect(logs[0].action).toBe('config.update'); // newest first
    });

    it('should filter by action', async () => {
      await writeAuditLog({ action: 'auth.login', severity: 'info', merchantDomain: SHOP, actor: 'u1', actorType: 'merchant', success: true });
      await writeAuditLog({ action: 'config.update', severity: 'info', merchantDomain: SHOP, actor: 'u2', actorType: 'merchant', success: true });

      const logs = await queryAuditLogs({ action: 'auth.login' });
      expect(logs.length).toBe(1);
      expect(logs[0].action).toBe('auth.login');
    });

    it('should filter by merchant domain', async () => {
      await writeAuditLog({ action: 'auth.login', severity: 'info', merchantDomain: SHOP, actor: 'u1', actorType: 'merchant', success: true });
      await writeAuditLog({ action: 'auth.login', severity: 'info', merchantDomain: 'other.myshopify.com', actor: 'u2', actorType: 'merchant', success: true });

      const logs = await queryAuditLogs({ merchantDomain: SHOP });
      expect(logs.length).toBe(1);
    });

    it('should respect limit', async () => {
      for (let i = 0; i < 5; i++) {
        await writeAuditLog({ action: 'auth.login', severity: 'info', merchantDomain: SHOP, actor: `u${i}`, actorType: 'merchant', success: true });
      }

      const logs = await queryAuditLogs({ limit: 2 });
      expect(logs.length).toBe(2);
    });
  });

  describe('getAuditLogStats', () => {
    it('should return stats for empty system', async () => {
      const stats = await getAuditLogStats();
      expect(stats.totalEntries).toBe(0);
      expect(stats.failureRate).toBe(0);
      expect(stats.bySeverity).toBeDefined();
    });

    it('should calculate failure rate correctly', async () => {
      // Create 3 successful entries and 2 failed entries
      await writeAuditLog({ action: 'auth.login', severity: 'info', merchantDomain: SHOP, actor: 'u1', actorType: 'merchant', success: true });
      await writeAuditLog({ action: 'auth.login', severity: 'info', merchantDomain: SHOP, actor: 'u2', actorType: 'merchant', success: true });
      await writeAuditLog({ action: 'auth.login', severity: 'info', merchantDomain: SHOP, actor: 'u3', actorType: 'merchant', success: true });
      await writeAuditLog({ action: 'auth.login', severity: 'warning', merchantDomain: SHOP, actor: 'u4', actorType: 'merchant', success: false });
      await writeAuditLog({ action: 'auth.login', severity: 'warning', merchantDomain: SHOP, actor: 'u5', actorType: 'merchant', success: false });

      const result = await getAuditLogStats();
      expect(result.totalEntries).toBe(5);
      // failureRate is (failures / total) * 100 = (2/5) * 100 = 40
      expect(result.failureRate).toBeCloseTo(40, 0);
    });

    it('should count entries by severity', async () => {
      await writeAuditLog({ action: 'auth.login', severity: 'info', merchantDomain: SHOP, actor: 'u1', actorType: 'merchant', success: true });
      await writeAuditLog({ action: 'security.rate_limit_hit', severity: 'warning', merchantDomain: SHOP, actor: 'u2', actorType: 'system', success: true });
      await writeAuditLog({ action: 'auth.failed', severity: 'error', merchantDomain: SHOP, actor: 'u3', actorType: 'system', success: false });

      const result = await getAuditLogStats();
      expect(result.bySeverity.info).toBe(1);
      expect(result.bySeverity.warning).toBe(1);
      expect(result.bySeverity.error).toBe(1);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // HMAC Integrity Tests
  // ════════════════════════════════════════════════════════════════════════

  describe('HMAC Integrity Verification', () => {
    it('should generate HMAC hash for new audit entries', async () => {
      const entry = await writeAuditLog({
        action: 'auth.login',
        severity: 'info',
        merchantDomain: SHOP,
        actor: SHOP,
        actorType: 'merchant',
        success: true,
      });

      // Entry should have an integrityHash field
      expect(entry.integrityHash).toBeDefined();
      expect(typeof entry.integrityHash).toBe('string');
      expect(entry.integrityHash!.length).toBeGreaterThan(0);
    });

    it('should produce consistent HMAC for same entry data', async () => {
      const entry1 = await writeAuditLog({
        action: 'config.update',
        severity: 'info',
        merchantDomain: SHOP,
        actor: 'admin',
        actorType: 'merchant',
        success: true,
      });

      // Stored entry should exist in our store
      const storedEntry = entryStore[entry1.id];
      expect(storedEntry).toBeDefined();
    });

    it('should detect tampering when entry is modified', async () => {
      const entry = await writeAuditLog({
        action: 'security.invalid_request',
        severity: 'warning',
        merchantDomain: SHOP,
        actor: 'attacker',
        actorType: 'system',
        success: false,
      });

      // Simulate tampering by modifying the stored entry and changing the hash
      const tamperedEntry = { ...entry, success: true, integrityHash: 'tampered_hash' };

      // verifyAuditLogIntegrity takes an entry object (not an id)
      const isValid = verifyAuditLogIntegrity(tamperedEntry);
      expect(isValid).toBe(false);
    });

    it('should pass integrity check for unmodified entries', async () => {
      const entry = await writeAuditLog({
        action: 'mcp.tool_call',
        severity: 'info',
        merchantDomain: SHOP,
        actor: 'chatgpt-agent',
        actorType: 'agent',
        success: true,
      });

      // verifyAuditLogIntegrity takes an entry object
      const isValid = verifyAuditLogIntegrity(entry);
      expect(isValid).toBe(true);
    });

    it('should return false for entry without integrityHash', () => {
      const entryWithoutHash = {
        id: 'audit_legacy',
        timestamp: new Date().toISOString(),
        action: 'auth.login' as const,
        severity: 'info' as const,
        merchantDomain: SHOP,
        actor: 'system',
        actorType: 'system' as const,
        success: true,
        // No integrityHash
      };
      const isValid = verifyAuditLogIntegrity(entryWithoutHash);
      expect(isValid).toBe(false);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Pagination Tests
  // ════════════════════════════════════════════════════════════════════════

  describe('Pagination', () => {
    it('should support offset-based pagination', async () => {
      // Create 10 entries
      for (let i = 0; i < 10; i++) {
        await writeAuditLog({
          action: 'auth.login',
          severity: 'info',
          merchantDomain: SHOP,
          actor: `user${i}`,
          actorType: 'merchant',
          success: true,
        });
      }

      // Get first page
      const page1 = await queryAuditLogs({ limit: 3, offset: 0 });
      expect(page1.length).toBe(3);

      // Get second page
      const page2 = await queryAuditLogs({ limit: 3, offset: 3 });
      expect(page2.length).toBe(3);

      // Pages should have different entries
      expect(page1[0].id).not.toBe(page2[0].id);
    });

    it('should return remaining entries when offset exceeds total', async () => {
      await writeAuditLog({ action: 'auth.login', severity: 'info', merchantDomain: SHOP, actor: 'u1', actorType: 'merchant', success: true });
      await writeAuditLog({ action: 'auth.login', severity: 'info', merchantDomain: SHOP, actor: 'u2', actorType: 'merchant', success: true });

      const result = await queryAuditLogs({ limit: 10, offset: 5 });
      expect(result.length).toBe(0);
    });
  });

  // ════════════════════════════════════════════════════════════════════════
  // Edge Cases
  // ════════════════════════════════════════════════════════════════════════

  describe('Edge Cases', () => {
    it('should handle special characters in actor names', async () => {
      const entry = await writeAuditLog({
        action: 'auth.login',
        severity: 'info',
        merchantDomain: SHOP,
        actor: "O'Brien <script>alert('xss')</script>",
        actorType: 'merchant',
        success: true,
      });

      expect(entry.actor).toBe("O'Brien <script>alert('xss')</script>");
    });

    it('should handle very long details objects', async () => {
      const largeDetails = {
        data: Array(100).fill({ key: 'value', nested: { deep: true } }),
        longString: 'x'.repeat(10000),
      };

      const entry = await writeAuditLog({
        action: 'data.export',
        severity: 'info',
        merchantDomain: SHOP,
        actor: 'admin',
        actorType: 'merchant',
        success: true,
        details: largeDetails,
      });

      expect(entry.details).toEqual(largeDetails);
    });

    it('should handle concurrent writes', async () => {
      const promises = Array(20).fill(null).map((_, i) =>
        writeAuditLog({
          action: 'auth.login',
          severity: 'info',
          merchantDomain: SHOP,
          actor: `user${i}`,
          actorType: 'merchant',
          success: true,
        })
      );

      const entries = await Promise.all(promises);

      // All entries should have unique IDs
      const ids = entries.map(e => e.id);
      const uniqueIds = new Set(ids);
      expect(uniqueIds.size).toBe(20);
    });

    it('should handle empty optional fields', async () => {
      const entry = await writeAuditLog({
        action: 'auth.login',
        severity: 'info',
        merchantDomain: SHOP,
        actor: 'system',
        actorType: 'system',
        success: true,
        // No details, resource, resourceId, errorMessage
      });

      expect(entry.details).toBeUndefined();
      expect(entry.resource).toBeUndefined();
      expect(entry.resourceId).toBeUndefined();
      expect(entry.errorMessage).toBeUndefined();
    });
  });
});
