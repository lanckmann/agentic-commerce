/**
 * Unit tests for LRU Cache implementation
 * @vitest-environment node
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { LRUCache } from '../../src/cache/lruCache.js';

describe('LRUCache Unit Tests', () => {
  let cache: LRUCache<string, number>;

  beforeEach(() => {
    cache = new LRUCache<string, number>(5); // Small cache for testing
  });

  describe('Basic Operations', () => {
    it('should store and retrieve values', () => {
      cache.set('a', 1);
      cache.set('b', 2);

      expect(cache.get('a')).toBe(1);
      expect(cache.get('b')).toBe(2);
      expect(cache.size).toBe(2);
    });

    it('should return undefined for missing keys', () => {
      expect(cache.get('nonexistent')).toBeUndefined();
    });

    it('should update existing values', () => {
      cache.set('a', 1);
      cache.set('a', 10);

      expect(cache.get('a')).toBe(10);
      expect(cache.size).toBe(1);
    });

    it('should handle empty cache', () => {
      expect(cache.size).toBe(0);
      expect(cache.get('a')).toBeUndefined();
    });
  });

  describe('LRU Eviction', () => {
    it('should evict the least recently used entry when capacity is reached', () => {
      // Fill cache to capacity
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3);
      cache.set('d', 4);
      cache.set('e', 5);

      expect(cache.size).toBe(5);

      // Add one more entry, 'a' (oldest) should be evicted
      cache.set('f', 6);

      expect(cache.size).toBe(5);
      expect(cache.get('a')).toBeUndefined();
      expect(cache.get('b')).toBe(2);
      expect(cache.get('f')).toBe(6);
    });

    it('should evict multiple entries as they age', () => {
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3);
      cache.set('d', 4);
      cache.set('e', 5);

      // Add multiple new entries
      cache.set('f', 6);
      cache.set('g', 7);
      cache.set('h', 8);

      // a, b, c should be evicted; d, e, f, g, h should remain
      expect(cache.get('a')).toBeUndefined();
      expect(cache.get('b')).toBeUndefined();
      expect(cache.get('c')).toBeUndefined();
      expect(cache.get('d')).toBe(4);
      expect(cache.get('h')).toBe(8);
      expect(cache.size).toBe(5);
    });
  });

  describe('LRU Refresh on Access', () => {
    it('should refresh an entry when accessed via get()', () => {
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3);
      cache.set('d', 4);
      cache.set('e', 5);

      // Access 'a', making it most recently used
      cache.get('a');

      // Add new entry, 'b' (next oldest) should be evicted, not 'a'
      cache.set('f', 6);

      expect(cache.get('a')).toBe(1);
      expect(cache.get('b')).toBeUndefined();
      expect(cache.get('f')).toBe(6);
      expect(cache.size).toBe(5);
    });

    it('should refresh multiple accessed entries', () => {
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3);
      cache.set('d', 4);
      cache.set('e', 5);

      // Access a and c in order
      cache.get('a');
      cache.get('c');

      // Add new entries
      cache.set('f', 6);
      cache.set('g', 7);

      // b, d should be evicted (oldest after the accessed ones)
      expect(cache.get('a')).toBe(1);
      expect(cache.get('b')).toBeUndefined();
      expect(cache.get('c')).toBe(3);
      expect(cache.get('d')).toBeUndefined();
      expect(cache.get('e')).toBe(5);
      expect(cache.get('g')).toBe(7);
    });
  });

  describe('Delete and Clear', () => {
    it('should delete a specific key', () => {
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3);

      const deleted = cache.delete('b');

      expect(deleted).toBe(true);
      expect(cache.size).toBe(2);
      expect(cache.get('b')).toBeUndefined();
      expect(cache.get('a')).toBe(1);
      expect(cache.get('c')).toBe(3);
    });

    it('should return false when deleting non-existent key', () => {
      const deleted = cache.delete('nonexistent');
      expect(deleted).toBe(false);
    });

    it('should clear all entries', () => {
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3);

      cache.clear();

      expect(cache.size).toBe(0);
      expect(cache.get('a')).toBeUndefined();
      expect(cache.get('b')).toBeUndefined();
      expect(cache.get('c')).toBeUndefined();
    });
  });

  describe('Size and Capacity', () => {
    it('should report correct size', () => {
      expect(cache.size).toBe(0);

      cache.set('a', 1);
      expect(cache.size).toBe(1);

      cache.set('b', 2);
      expect(cache.size).toBe(2);

      cache.delete('a');
      expect(cache.size).toBe(1);

      cache.clear();
      expect(cache.size).toBe(0);
    });

    it('should not exceed max capacity', () => {
      for (let i = 0; i < 10; i++) {
        cache.set(`key${i}`, i);
      }

      expect(cache.size).toBeLessThanOrEqual(5);
      expect(cache.size).toBe(5);
    });
  });

  describe('has() method', () => {
    it('should check if key exists without updating LRU', () => {
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3);
      cache.set('d', 4);
      cache.set('e', 5);

      // Check for 'a' without using get()
      expect(cache.has('a')).toBe(true);

      // Add new entry - if has() doesn't update LRU, 'a' should still be oldest
      cache.set('f', 6);

      // 'a' should be evicted since has() didn't refresh it
      expect(cache.get('a')).toBeUndefined();
      expect(cache.has('a')).toBe(false);
    });

    it('should return false for non-existent keys', () => {
      expect(cache.has('nonexistent')).toBe(false);
    });
  });

  describe('Iterators', () => {
    it('should iterate keys in LRU order', () => {
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3);

      const keys = Array.from(cache.keys());
      expect(keys).toEqual(['a', 'b', 'c']);
    });

    it('should iterate values in LRU order', () => {
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3);

      const values = Array.from(cache.values());
      expect(values).toEqual([1, 2, 3]);
    });

    it('should iterate entries in LRU order', () => {
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3);

      const entries = Array.from(cache.entries());
      expect(entries).toEqual([
        ['a', 1],
        ['b', 2],
        ['c', 3],
      ]);
    });

    it('should update iteration order after get()', () => {
      cache.set('a', 1);
      cache.set('b', 2);
      cache.set('c', 3);

      cache.get('a'); // Move 'a' to end

      const keys = Array.from(cache.keys());
      expect(keys).toEqual(['b', 'c', 'a']);
    });
  });

  describe('Edge Cases', () => {
    it('should throw error if maxSize is invalid', () => {
      expect(() => new LRUCache<string, number>(0)).toThrow();
      expect(() => new LRUCache<string, number>(-1)).toThrow();
    });

    it('should work with maxSize of 1', () => {
      const smallCache = new LRUCache<string, number>(1);

      smallCache.set('a', 1);
      expect(smallCache.get('a')).toBe(1);

      smallCache.set('b', 2);
      expect(smallCache.get('a')).toBeUndefined();
      expect(smallCache.get('b')).toBe(2);
      expect(smallCache.size).toBe(1);
    });

    it('should handle null and undefined values', () => {
      const nullCache = new LRUCache<string, any>(5);

      nullCache.set('a', null);
      nullCache.set('b', undefined);

      expect(nullCache.get('a')).toBeNull();
      expect(nullCache.get('b')).toBeUndefined();
      expect(nullCache.size).toBe(2);
    });

    it('should handle object keys and values', () => {
      const objCache = new LRUCache<{ id: string }, { data: string }>(5);
      const key1 = { id: 'key1' };
      const value1 = { data: 'value1' };

      objCache.set(key1, value1);

      expect(objCache.get(key1)).toBe(value1);
      expect(objCache.size).toBe(1);
    });
  });

  describe('Practical Scenario: ShopifyClient Pool Simulation', () => {
    it('should simulate a client pool with frequent access patterns', () => {
      const clientCache = new LRUCache<string, string>(1000);

      // Simulate registering 100 merchants
      for (let i = 0; i < 100; i++) {
        clientCache.set(`merchant-${i}`, `client-${i}`);
      }

      expect(clientCache.size).toBe(100);

      // Simulate repeated access to first merchant (hot)
      for (let i = 0; i < 10; i++) {
        clientCache.get('merchant-0');
      }

      // Add 950 more merchants (total would be 1050, causing 50 evictions)
      for (let i = 100; i < 1050; i++) {
        clientCache.set(`merchant-${i}`, `client-${i}`);
      }

      // Cache should be at max capacity
      expect(clientCache.size).toBe(1000);

      // merchant-0 should still be there (kept alive by recent access)
      expect(clientCache.get('merchant-0')).toBe('client-0');

      // Merchants 1-49 should have been evicted
      for (let i = 1; i < 50; i++) {
        expect(clientCache.get(`merchant-${i}`)).toBeUndefined();
      }

      // Most recent merchants should be there
      expect(clientCache.get('merchant-100')).toBe('client-100');
      expect(clientCache.get('merchant-1049')).toBe('client-1049');
    });
  });
});
