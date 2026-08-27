import { isSafeWebhookUrl } from './is-safe-webhook-url';

describe('isSafeWebhookUrl', () => {
  // Explicit allowHttp avoids depending on NODE_ENV in the assertions.
  describe('protocol rules', () => {
    it('accepts a public https URL', () => {
      expect(isSafeWebhookUrl('https://n8n.example.com/webhook/abc', { allowHttp: false })).toBe(true);
    });

    it('accepts www public URLs', () => {
      expect(isSafeWebhookUrl('https://www.google.com', { allowHttp: false })).toBe(true);
    });

    it('rejects http URLs in production', () => {
      expect(isSafeWebhookUrl('http://n8n.example.com/webhook/abc', { allowHttp: false })).toBe(false);
    });

    it('accepts http URLs outside production', () => {
      expect(isSafeWebhookUrl('http://n8n.example.com/webhook/abc', { allowHttp: true })).toBe(true);
    });

    it('rejects unsupported protocols', () => {
      expect(isSafeWebhookUrl('ftp://n8n.example.com/webhook', { allowHttp: true })).toBe(false);
      expect(isSafeWebhookUrl('file:///etc/passwd', { allowHttp: true })).toBe(false);
    });

    it('rejects malformed URLs', () => {
      expect(isSafeWebhookUrl('not-a-url', { allowHttp: true })).toBe(false);
      expect(isSafeWebhookUrl('', { allowHttp: true })).toBe(false);
    });
  });

  describe('host rules', () => {
    it('rejects localhost', () => {
      expect(isSafeWebhookUrl('https://localhost:8080/webhook', { allowHttp: false })).toBe(false);
    });

    it('rejects subdomains of localhost', () => {
      expect(isSafeWebhookUrl('https://api.localhost/webhook', { allowHttp: false })).toBe(false);
    });

    it('rejects IPv4 loopback', () => {
      expect(isSafeWebhookUrl('https://127.0.0.1/webhook', { allowHttp: false })).toBe(false);
    });

    it('rejects IPv6 loopback', () => {
      expect(isSafeWebhookUrl('https://[::1]/webhook', { allowHttp: false })).toBe(false);
    });

    it('rejects the unspecified address 0.0.0.0', () => {
      expect(isSafeWebhookUrl('https://0.0.0.0/webhook', { allowHttp: false })).toBe(false);
    });

    it('rejects RFC1918 private ranges', () => {
      expect(isSafeWebhookUrl('https://10.0.0.1/webhook', { allowHttp: false })).toBe(false);
      expect(isSafeWebhookUrl('https://172.16.0.1/webhook', { allowHttp: false })).toBe(false);
      expect(isSafeWebhookUrl('https://172.31.255.255/webhook', { allowHttp: false })).toBe(false);
      expect(isSafeWebhookUrl('https://192.168.1.1/webhook', { allowHttp: false })).toBe(false);
    });

    it('rejects link-local addresses', () => {
      expect(isSafeWebhookUrl('https://169.254.169.254/webhook', { allowHttp: false })).toBe(false);
      expect(isSafeWebhookUrl('https://[fe80::1]/webhook', { allowHttp: false })).toBe(false);
    });

    it('accepts public IP addresses', () => {
      expect(isSafeWebhookUrl('https://93.184.216.34/webhook', { allowHttp: false })).toBe(true);
    });
  });
});