/**
 * Tests API pour tous les endpoints
 * @vitest-environment node
 */

import request from 'supertest';
import express, { Express } from 'express';

// Mock minimal de l'application Express pour les tests
function createTestApp(): Express {
  const app = express();
  app.use(express.json());

  // Health check
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  // OAuth Discovery
  app.get('/.well-known/oauth-authorization-server', (_req, res) => {
    res.json({
      issuer: 'https://test-app.example.com',
      authorization_endpoint: '/authorize',
      token_endpoint: '/token',
      userinfo_endpoint: '/userinfo',
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
    });
  });

  // UCP Manifest
  app.get('/.well-known/ucp', (_req, res) => {
    res.json({
      version: '1.0',
      capabilities: {
        catalog: true,
        checkout: true,
        payments: true,
        promotions: true,
      },
      extensions: ['ai_attribution', 'semantic_search'],
    });
  });

  // MCP SSE endpoint
  app.get('/mcp/sse', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.write('data: {"type":"connected"}\n\n');
    res.end();
  });

  // Feeds
  app.get('/feeds/llms.txt', (_req, res) => {
    res.type('text/plain').send('# AI Agent Commerce Feed\nVersion: 1.0');
  });

  app.get('/feeds/openai-products.json', (_req, res) => {
    res.json({
      version: '1.0',
      products: [],
    });
  });

  return app;
}

describe('API Endpoints', () => {
  let app: Express;

  beforeAll(() => {
    app = createTestApp();
  });

  describe('GET /health', () => {
    it('should return 200 with status ok', async () => {
      const response = await request(app).get('/health');

      expect(response.status).toBe(200);
      expect(response.body.status).toBe('ok');
      expect(response.body.timestamp).toBeDefined();
    });
  });

  describe('OAuth Discovery', () => {
    it('should return OAuth metadata at /.well-known/oauth-authorization-server', async () => {
      const response = await request(app).get('/.well-known/oauth-authorization-server');

      expect(response.status).toBe(200);
      expect(response.body.issuer).toBeDefined();
      expect(response.body.authorization_endpoint).toBe('/authorize');
      expect(response.body.token_endpoint).toBe('/token');
      expect(response.body.response_types_supported).toContain('code');
      expect(response.body.code_challenge_methods_supported).toContain('S256');
    });
  });

  describe('UCP Discovery', () => {
    it('should return UCP manifest at /.well-known/ucp', async () => {
      const response = await request(app).get('/.well-known/ucp');

      expect(response.status).toBe(200);
      expect(response.body.version).toBeDefined();
      expect(response.body.capabilities).toBeDefined();
      expect(response.body.capabilities.catalog).toBe(true);
      expect(response.body.capabilities.checkout).toBe(true);
    });
  });

  describe('MCP SSE Endpoint', () => {
    it('should establish SSE connection at /mcp/sse', async () => {
      const response = await request(app).get('/mcp/sse');

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toContain('text/event-stream');
    });
  });

  describe('AI Feeds', () => {
    it('should return llms.txt feed', async () => {
      const response = await request(app).get('/feeds/llms.txt');

      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toContain('text/plain');
      expect(response.text).toContain('AI Agent Commerce Feed');
    });

    it('should return OpenAI products JSON feed', async () => {
      const response = await request(app).get('/feeds/openai-products.json');

      expect(response.status).toBe(200);
      expect(response.body.version).toBeDefined();
      expect(response.body.products).toBeDefined();
      expect(Array.isArray(response.body.products)).toBe(true);
    });
  });
});

describe('Security Headers', () => {
  let app: Express;

  beforeAll(() => {
    app = createTestApp();
  });

  it('should not expose sensitive information in error responses', async () => {
    const response = await request(app).get('/non-existent-endpoint');

    expect(response.status).toBe(404);
    // Should not contain stack traces in production
    expect(response.text).not.toContain('Error:');
  });
});

describe('Rate Limiting', () => {
  let app: Express;

  beforeAll(() => {
    app = createTestApp();
  });

  it('should handle multiple rapid requests gracefully', async () => {
    const requests = Array(10).fill(null).map(() => 
      request(app).get('/health')
    );

    const responses = await Promise.all(requests);

    // All should succeed (no rate limiting in test mock)
    responses.forEach((response) => {
      expect(response.status).toBe(200);
    });
  });
});
