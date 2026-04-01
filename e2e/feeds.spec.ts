import { test, expect } from '@playwright/test';

test.describe('AI Feeds', () => {
  test('llms.txt should be accessible and valid', async ({ request }) => {
    const response = await request.get('/feeds/llms.txt');
    
    expect(response.ok()).toBeTruthy();
    expect(response.headers()['content-type']).toContain('text/plain');
    
    const text = await response.text();
    expect(text).toContain('#');
  });

  test('OpenAI products feed should return valid JSON', async ({ request }) => {
    const response = await request.get('/feeds/openai-products.json');
    
    expect(response.ok()).toBeTruthy();
    expect(response.headers()['content-type']).toContain('application/json');
    
    const data = await response.json();
    expect(data).toBeDefined();
  });
});
