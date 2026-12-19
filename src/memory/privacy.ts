const SECRET_PATTERNS: Array<{ regex: RegExp; replacement: string }> = [
  {
    regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    replacement: '[REDACTED_PRIVATE_KEY]',
  },
  { regex: /\bsk-ant-[A-Za-z0-9_-]{12,}\b/g, replacement: '[REDACTED_ANTHROPIC_KEY]' },
  { regex: /\bsk-or-[A-Za-z0-9_-]{12,}\b/g, replacement: '[REDACTED_OPENROUTER_KEY]' },
  { regex: /\bsk-[A-Za-z0-9_-]{16,}\b/g, replacement: '[REDACTED_API_KEY]' },
  { regex: /\bxai-[A-Za-z0-9_-]{12,}\b/g, replacement: '[REDACTED_XAI_KEY]' },
  { regex: /\bAIza[0-9A-Za-z_-]{20,}\b/g, replacement: '[REDACTED_GOOGLE_KEY]' },
  { regex: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, replacement: '[REDACTED_GITHUB_TOKEN]' },
  {
    regex: /\b((?:API_KEY|SECRET_KEY|ACCESS_TOKEN|AUTH_TOKEN|PRIVATE_KEY|PASSPHRASE)\s*[:=]\s*["']?)[^\s"']{8,}/gi,
    replacement: '$1[REDACTED]',
  },
];

export function sanitizeMemoryText(input: string): string {
  let output = input;
  for (const { regex, replacement } of SECRET_PATTERNS) {
    output = output.replace(regex, replacement);
  }
  return output;
}

export function truncateForPrompt(text: string, maxChars: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) {
    return trimmed;
  }
  return `${trimmed.slice(0, maxChars)}\n... [dipotong untuk efisiensi token]`;
}
