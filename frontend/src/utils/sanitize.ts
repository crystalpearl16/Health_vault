/**
 * Client-Side Input Sanitization & Security Utilities
 * Protects against Cross-Site Scripting (XSS) and injection in text forms.
 */

const HTML_ENTITY_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#x27;',
  '/': '&#x2F;',
};

/**
 * Escapes potentially dangerous HTML characters.
 */
export function escapeHtml(str: string): string {
  if (!str) return '';
  return str.replace(/[&<>"'/]/g, (char) => HTML_ENTITY_MAP[char] || char);
}

/**
 * Strips script tags, iframe tags, and javascript: links, returning clean plain text.
 */
export function sanitizeInput(input: string, maxLength: number = 2000): string {
  if (!input) return '';
  
  // Truncate to reasonable max length
  let sanitized = input.slice(0, maxLength);

  // Strip null bytes and non-printable control characters
  sanitized = sanitized.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '');

  // Strip dangerous html tags
  sanitized = sanitized.replace(/<\s*script[^>]*>[\s\S]*?<\s*\/script\s*>/gi, '');
  sanitized = sanitized.replace(/<\s*iframe[^>]*>[\s\S]*?<\s*\/iframe\s*>/gi, '');
  sanitized = sanitized.replace(/javascript\s*:/gi, '');
  sanitized = sanitized.replace(/data\s*:\s*text\/html/gi, '');
  sanitized = sanitized.replace(/on\w+\s*=/gi, '');

  return sanitized.trim();
}

/**
 * Validates whether a provided URL belongs to safe HTTP/HTTPS protocols.
 */
export function isValidMedicalUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
