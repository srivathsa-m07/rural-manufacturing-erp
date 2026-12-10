const SECRET_PATTERNS: readonly RegExp[] = [
  /\bAQ\.Ab[A-Za-z0-9_-]{10,}\b/g,
  /\bAIza[0-9A-Za-z_-]{20,}\b/g,
  /\bBearer\s+[A-Za-z0-9._-]{16,}\b/gi,
  /\bscrypt:[a-f0-9]+:[a-f0-9]+\b/gi,
  /\bpostgres(?:ql)?:\/\/[^\s"']+/gi,
  /\b(GEMINI_API_KEY|JWT_ACCESS_SECRET|DATABASE_URL)\s*=\s*[^\s]+/gi,
];

export function redactSensitiveText(text: string): string {
  let sanitized = text;
  for (const pattern of SECRET_PATTERNS) {
    sanitized = sanitized.replace(pattern, '[REDACTED]');
  }
  return sanitized;
}

export function sanitizeAiAnswer(answer: string, fallbackText: string): string {
  const cleaned = redactSensitiveText(answer).trim();
  if (!cleaned) {
    return redactSensitiveText(fallbackText).trim();
  }
  return cleaned;
}
