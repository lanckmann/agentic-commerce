import { test, expect } from '@playwright/test';

test.describe('Health Check', () => {
  test('backend should be healthy', async ({ request }) => {
    const response = await request.get('/health');
    
    expect(response.ok()).toBeTruthy();
    
    const data = await response.json();
    expect(data.status).toBe('healthy');
  });
});

test.describe('Discovery Endpoints', () => {
  test('OAuth discovery should return metadata', async ({ request }) => {
    const response = await request.get('/.well-known/oauth-authorization-server');
    
    expect(response.ok()).toBeTruthy();
    
    const data = await response.json();
    expect(data.issuer).toBeDefined();
    expect(data.authorization_endpoint).toBeDefined();
    expect(data.token_endpoint).toBeDefined();
  });

  test('UCP discovery should return capabilities', async ({ request }) => {
    const response = await request.get('/.well-known/ucp');
    
    expect(response.ok()).toBeTruthy();
    
    const data = await response.json();
    expect(data.version).toBeDefined();
    expect(data.capabilities).toBeDefined();
  });
});
