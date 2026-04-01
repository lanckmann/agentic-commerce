/**
 * Generic LRU (Least Recently Used) Cache implementation
 * Uses a Map to preserve insertion order for efficient LRU eviction.
 * When capacity is reached, the least recently used (oldest) entry is removed.
 * Accessing an entry (get) refreshes its position to most recently used.
 */

export class LRUCache<K, V> {
  private cache: Map<K, V>;
  private readonly maxSize: number;

  constructor(maxSize: number) {
    if (maxSize <= 0) {
      throw new Error("LRU cache maxSize must be greater than 0");
    }
    this.maxSize = maxSize;
    this.cache = new Map();
  }

  /**
   * Get a value from the cache.
   * If found, moves the entry to the end (marks as most recently used).
   */
  get(key: K): V | undefined {
    if (!this.cache.has(key)) {
      return undefined;
    }

    const value = this.cache.get(key)!;
    // Move to end (mark as most recently used)
    this.cache.delete(key);
    this.cache.set(key, value);
    return value;
  }

  /**
   * Set a value in the cache.
   * If the key already exists, updates the value and moves it to the end.
   * If at capacity and adding a new key, evicts the oldest (least recently used) entry.
   */
  set(key: K, value: V): void {
    // If key exists, delete it first (so we can re-add at end)
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxSize) {
      // Evict the least recently used (first) entry
      const firstKey = this.cache.keys().next().value as K;
      this.cache.delete(firstKey);
    }

    // Add the new/updated entry to the end
    this.cache.set(key, value);
  }

  /**
   * Delete a key from the cache.
   */
  delete(key: K): boolean {
    return this.cache.delete(key);
  }

  /**
   * Check if a key exists in the cache.
   * Note: does NOT update the LRU position.
   */
  has(key: K): boolean {
    return this.cache.has(key);
  }

  /**
   * Clear all entries from the cache.
   */
  clear(): void {
    this.cache.clear();
  }

  /**
   * Get the current number of entries in the cache.
   */
  get size(): number {
    return this.cache.size;
  }

  /**
   * Iterate over all keys in the cache (in order from least to most recently used).
   */
  keys(): IterableIterator<K> {
    return this.cache.keys();
  }

  /**
   * Iterate over all values in the cache (in order from least to most recently used).
   */
  values(): IterableIterator<V> {
    return this.cache.values();
  }

  /**
   * Iterate over all entries [key, value] in the cache (in order from least to most recently used).
   */
  entries(): IterableIterator<[K, V]> {
    return this.cache.entries();
  }
}
