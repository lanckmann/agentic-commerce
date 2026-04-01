/**
 * Tests unitaires pour SemanticEngine
 * 
 * Note: Ces tests vérifient la création et configuration du moteur.
 * Les tests d'intégration avec Anthropic nécessitent une vraie clé API.
 * @vitest-environment node
 */

import { createSemanticEngine } from '../../src/semanticEngine.js';

describe('SemanticEngine', () => {
  describe('createSemanticEngine', () => {
    it('should create engine with valid config', () => {
      const engine = createSemanticEngine({
        anthropicApiKey: 'test_api_key',
      });

      expect(engine).toBeDefined();
      expect(engine.processProduct).toBeDefined();
    });

    it('should accept custom model', () => {
      const engine = createSemanticEngine({
        anthropicApiKey: 'test_api_key',
        model: 'claude-3-haiku-20240307',
      });

      expect(engine).toBeDefined();
    });

    it('should accept custom maxTokens', () => {
      const engine = createSemanticEngine({
        anthropicApiKey: 'test_api_key',
        maxTokens: 2000,
      });

      expect(engine).toBeDefined();
    });
  });

  describe('processProduct (requires real API key)', () => {
    it.skip('should process product and return semantic output', async () => {
      // Skip: requires real Anthropic API key
      const engine = createSemanticEngine({
        anthropicApiKey: process.env.ANTHROPIC_API_KEY || 'test',
      });

      const result = await engine.processProduct({
        title: 'Test Cotton T-Shirt',
        description: 'A comfortable cotton t-shirt for everyday wear.',
        price: '29.99',
      });

      expect(result).toBeDefined();
    });
  });
});
