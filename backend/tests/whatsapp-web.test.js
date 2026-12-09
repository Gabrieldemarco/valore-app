const { toChatId } = require('../services/whatsapp-web');

describe('toChatId', () => {
  test('preserves international country codes', () => {
    expect(toChatId('+54 9 11 1234-5678')).toBe('5491112345678@c.us');
    expect(toChatId('whatsapp:+351 912 345 678')).toBe('351912345678@c.us');
  });

  test('keeps legacy Uruguay local-number handling', () => {
    expect(toChatId('099 123 456')).toBe('59899123456@c.us');
  });
});
