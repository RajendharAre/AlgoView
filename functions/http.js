const HTML_ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

/** Makes user-supplied text safe to place inside an email's HTML. */
export const escapeHtml = value =>
  String(value ?? '').replace(/[&<>"']/g, char => HTML_ENTITIES[char])

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const isValidEmail = value =>
  typeof value === 'string' && value.length <= 254 && EMAIL_PATTERN.test(value)
