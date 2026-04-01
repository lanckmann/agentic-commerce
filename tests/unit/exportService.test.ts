/**
 * Unit tests for Export Service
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

let mockStore: Record<string, unknown> = {};

vi.mock('../../src/cache/redisClient.js', () => ({
  RedisStore: vi.fn().mockImplementation(function(this: any, prefix: string) {
    this.get = vi.fn().mockImplementation(async (key: string) => mockStore[`${prefix}:${key}`] || null) as any;
    this.set = vi.fn().mockImplementation(async (key: string, value: unknown) => { mockStore[`${prefix}:${key}`] = value; }) as any;
    this.delete = vi.fn().mockImplementation(async (key: string) => { delete mockStore[`${prefix}:${key}`]; }) as any;
  }),
  getRedisClient: vi.fn(),
}));

const {
  toCSV,
  createExport,
  getExport,
  listExports,
  processExport,
  getExportStats,
  generateAnalyticsFunnelExport,
  generateApiUsageExport,
  generateAuditLogExport,
} = await import('../../src/services/exportService.js');

const SHOP = 'test-store.myshopify.com';

describe('Export Service', () => {
  beforeEach(() => {
    mockStore = {};
  });

  describe('toCSV', () => {
    it('should convert data to CSV', () => {
      const data = [
        { name: 'Alice', age: 30 },
        { name: 'Bob', age: 25 },
      ];
      const csv = toCSV(data);
      expect(csv).toContain('name,age');
      expect(csv).toContain('Alice,30');
      expect(csv).toContain('Bob,25');
    });

    it('should escape fields with commas', () => {
      const data = [{ name: 'Smith, John', city: 'NYC' }];
      const csv = toCSV(data);
      expect(csv).toContain('"Smith, John"');
    });

    it('should escape fields with quotes', () => {
      const data = [{ desc: 'She said "hello"' }];
      const csv = toCSV(data);
      expect(csv).toContain('"She said ""hello"""');
    });

    it('should return empty string for empty data', () => {
      expect(toCSV([])).toBe('');
    });

    it('should respect custom columns', () => {
      const data = [{ a: 1, b: 2, c: 3 }];
      const csv = toCSV(data, ['a', 'c']);
      expect(csv).toBe('a,c\n1,3');
    });
  });

  describe('createExport', () => {
    it('should create an export request', async () => {
      const exp = await createExport('analytics_funnel', 'csv', SHOP);
      expect(exp.id).toBeDefined();
      expect(exp.id.startsWith('exp_')).toBe(true);
      expect(exp.type).toBe('analytics_funnel');
      expect(exp.format).toBe('csv');
      expect(exp.status).toBe('pending');
      expect(exp.merchantDomain).toBe(SHOP);
    });
  });

  describe('getExport', () => {
    it('should retrieve a created export', async () => {
      const created = await createExport('audit_logs', 'json', SHOP);
      const fetched = await getExport(created.id);
      expect(fetched).toBeDefined();
      expect(fetched!.type).toBe('audit_logs');
    });

    it('should return null for unknown export', async () => {
      const result = await getExport('nonexistent');
      expect(result).toBeNull();
    });
  });

  describe('listExports', () => {
    it('should return empty list for new merchant', async () => {
      const exports = await listExports('unknown-shop.myshopify.com');
      expect(exports).toEqual([]);
    });

    it('should list exports for merchant', async () => {
      await createExport('analytics_funnel', 'csv', SHOP);
      await createExport('audit_logs', 'json', SHOP);

      const exports = await listExports(SHOP);
      expect(exports.length).toBe(2);
    });
  });

  describe('processExport', () => {
    it('should process analytics export as CSV', async () => {
      const exp = await createExport('analytics_funnel', 'csv', SHOP);
      const data = [
        { date: '2026-03-01', ai_views: 100, ai_carts: 20, ai_orders: 5, conversion_rate: 5.0 },
        { date: '2026-03-02', ai_views: 150, ai_carts: 30, ai_orders: 8, conversion_rate: 5.3 },
      ];

      const result = await processExport(exp.id, data);
      expect(result.status).toBe('completed');
      expect(result.rowCount).toBe(2);
      expect(result.data).toContain('date,ai_views');
      expect(result.fileSizeBytes).toBeGreaterThan(0);
    });

    it('should process audit logs export as JSON', async () => {
      const exp = await createExport('audit_logs', 'json', SHOP);
      const data = [
        { id: 'a1', timestamp: '2026-03-01', action: 'auth.login', severity: 'info', actor: 'user1', actorType: 'merchant', resource: '', success: true, errorMessage: '' },
      ];

      const result = await processExport(exp.id, data);
      expect(result.status).toBe('completed');
      expect(result.rowCount).toBe(1);
      const parsed = JSON.parse(result.data!);
      expect(parsed.length).toBe(1);
    });

    it('should handle nonexistent export', async () => {
      await expect(processExport('nonexistent', [])).rejects.toThrow('Export not found');
    });
  });

  describe('generate functions', () => {
    it('generateAnalyticsFunnelExport CSV', () => {
      const data = [{ date: '2026-03-01', ai_views: 100, ai_carts: 20, ai_orders: 5, conversion_rate: 5 }];
      const result = generateAnalyticsFunnelExport(data, 'csv');
      expect(result.rowCount).toBe(1);
      expect(result.data).toContain('date');
    });

    it('generateAnalyticsFunnelExport JSON', () => {
      const data = [{ date: '2026-03-01', ai_views: 100 }];
      const result = generateAnalyticsFunnelExport(data, 'json');
      expect(result.rowCount).toBe(1);
      const parsed = JSON.parse(result.data);
      expect(parsed[0].date).toBe('2026-03-01');
    });

    it('generateApiUsageExport', () => {
      const data = [{ keyId: 'k1', keyName: 'test-key', date: '2026-03-01', requests: 100, errors: 5, avgLatencyMs: 50 }];
      const result = generateApiUsageExport(data, 'csv');
      expect(result.data).toContain('keyId');
      expect(result.data).toContain('test-key');
    });

    it('generateAuditLogExport', () => {
      const data = [{ id: 'a1', timestamp: '2026-03-01', action: 'auth.login', severity: 'info', actor: 'u', actorType: 'merchant', resource: '', success: true, errorMessage: '' }];
      const result = generateAuditLogExport(data, 'csv');
      expect(result.data).toContain('action');
    });
  });

  describe('getExportStats', () => {
    it('should return stats', async () => {
      const stats = await getExportStats(SHOP);
      expect(typeof stats.totalExports).toBe('number');
      expect(stats.byType).toBeDefined();
      expect(stats.byFormat).toBeDefined();
      expect(Array.isArray(stats.recentExports)).toBe(true);
    });
  });
});
