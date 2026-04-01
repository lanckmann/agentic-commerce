// @ts-nocheck
/**
 * Unit tests for Scheduled Tasks Service
 * @vitest-environment node
 */

import { vi, describe, it, test, expect, beforeEach, afterEach, beforeAll, afterAll } from "vitest";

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
  calculateNextRun,
  isTaskDue,
  createScheduledTask,
  getScheduledTask,
  listScheduledTasks,
  updateScheduledTask,
  deleteScheduledTask,
  executeTask,
  runDueTasks,
  getSchedulerStats,
  registerTaskHandler,
} = await import('../../src/services/scheduledTasksService.js');

describe('Scheduled Tasks Service', () => {
  beforeEach(() => {
    mockStore = {};
  });

  describe('calculateNextRun', () => {
    it('should calculate daily next run', () => {
      const now = new Date('2026-03-28T10:00:00Z');
      const next = calculateNextRun('daily', now);
      expect(next.getDate()).toBe(29);
    });

    it('should calculate hourly next run', () => {
      const now = new Date('2026-03-28T10:30:00Z');
      const next = calculateNextRun('hourly', now);
      // Next hour from 10:30 UTC → 11:00 UTC
      expect(next.getUTCHours()).toBe(11);
    });

    it('should calculate 5-minute intervals', () => {
      const now = new Date('2026-03-28T10:00:00Z');
      const next = calculateNextRun('every_5_minutes', now);
      expect(next.getMinutes()).toBe(5);
    });

    it('should handle cron-like expressions', () => {
      const now = new Date('2026-03-28T10:00:00Z');
      const next = calculateNextRun('30 9 * * *', now);
      expect(next.getHours()).toBe(9);
      expect(next.getMinutes()).toBe(30);
    });
  });

  describe('isTaskDue', () => {
    it('should return true for task with no nextRunAt', () => {
      expect(isTaskDue({ enabled: true } as any)).toBe(true);
    });

    it('should return false for disabled task', () => {
      expect(isTaskDue({ enabled: false } as any)).toBe(false);
    });

    it('should return true if nextRunAt is in the past', () => {
      const past = new Date(Date.now() - 60000).toISOString();
      expect(isTaskDue({ enabled: true, nextRunAt: past } as any)).toBe(true);
    });

    it('should return false if nextRunAt is in the future', () => {
      const future = new Date(Date.now() + 60000).toISOString();
      expect(isTaskDue({ enabled: true, nextRunAt: future } as any)).toBe(false);
    });
  });

  describe('CRUD operations', () => {
    it('should create a scheduled task', async () => {
      const task = await createScheduledTask('test-task', 'Test', 'A test task', 'daily', 'test_handler');
      expect(task.id).toBe('test-task');
      expect(task.name).toBe('Test');
      expect(task.enabled).toBe(true);
      expect(task.nextRunAt).toBeDefined();
    });

    it('should get a task by ID', async () => {
      await createScheduledTask('task-1', 'Task 1', '', 'hourly', 'handler');
      const task = await getScheduledTask('task-1');
      expect(task).toBeDefined();
      expect(task!.name).toBe('Task 1');
    });

    it('should return null for unknown task', async () => {
      const task = await getScheduledTask('nonexistent');
      expect(task).toBeNull();
    });

    it('should list all tasks', async () => {
      await createScheduledTask('t1', 'Task 1', '', 'daily', 'h1');
      await createScheduledTask('t2', 'Task 2', '', 'hourly', 'h2');

      const tasks = await listScheduledTasks();
      expect(tasks.length).toBe(2);
    });

    it('should update a task', async () => {
      await createScheduledTask('t3', 'Task 3', '', 'daily', 'h3');
      const updated = await updateScheduledTask('t3', { name: 'Updated Task', enabled: false });
      expect(updated!.name).toBe('Updated Task');
      expect(updated!.enabled).toBe(false);
    });

    it('should delete a task', async () => {
      await createScheduledTask('t4', 'Task 4', '', 'daily', 'h4');
      const success = await deleteScheduledTask('t4');
      expect(success).toBe(true);

      const task = await getScheduledTask('t4');
      expect(task).toBeNull();
    });

    it('should return false when deleting nonexistent task', async () => {
      const success = await deleteScheduledTask('nonexistent');
      expect(success).toBe(false);
    });
  });

  describe('executeTask', () => {
    it('should execute a task with registered handler', async () => {
      registerTaskHandler('success_handler', async () => ({ message: 'Done!' }));
      await createScheduledTask('exec-1', 'Exec Test', '', 'daily', 'success_handler');

      const result = await executeTask('exec-1');
      expect(result.status).toBe('success');
      expect(result.message).toBe('Done!');
      expect(result.durationMs).toBeGreaterThanOrEqual(0);
    });

    it('should handle failing handler', async () => {
      registerTaskHandler('fail_handler', async () => { throw new Error('Task failed'); });
      await createScheduledTask('exec-2', 'Fail Test', '', 'daily', 'fail_handler');

      const result = await executeTask('exec-2');
      expect(result.status).toBe('failure');
      expect(result.error).toBe('Task failed');
    });

    it('should fail for task with no registered handler', async () => {
      await createScheduledTask('exec-3', 'No Handler', '', 'daily', 'unknown_handler');
      const result = await executeTask('exec-3');
      expect(result.status).toBe('failure');
      expect(result.error).toContain('No handler registered');
    });

    it('should fail for nonexistent task', async () => {
      const result = await executeTask('nonexistent');
      expect(result.status).toBe('failure');
      expect(result.error).toBe('Task not found');
    });

    it('should increment runCount after execution', async () => {
      registerTaskHandler('counter_handler', async () => ({ message: 'ok' }));
      await createScheduledTask('exec-4', 'Counter', '', 'daily', 'counter_handler');

      await executeTask('exec-4');
      await executeTask('exec-4');

      const task = await getScheduledTask('exec-4');
      expect(task!.runCount).toBe(2);
    });
  });

  describe('getSchedulerStats', () => {
    it('should return stats', async () => {
      const stats = await getSchedulerStats();
      expect(typeof stats.totalTasks).toBe('number');
      expect(typeof stats.enabledTasks).toBe('number');
      expect(typeof stats.totalRuns).toBe('number');
      expect(Array.isArray(stats.recentRuns)).toBe(true);
    });
  });
});
