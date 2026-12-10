type LogSeverity = 'INFO' | 'WARNING' | 'ERROR';

const SENSITIVE_KEYS = new Set([
  'authorization',
  'token',
  'idtoken',
  'apikey',
  'gemini_api_key',
  'password',
  'privatedetails',
  'serialormarkings',
  'email',
]);

function redactValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(redactValue);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactValue(v);
      }
    }
    return out;
  }
  return value;
}

export function logEvent(
  severity: LogSeverity,
  message: string,
  metadata: Record<string, unknown> = {}
) {
  const entry = {
    severity,
    message,
    service: 'trace-api',
    timestamp: new Date().toISOString(),
    ...(redactValue(metadata) as Record<string, unknown>),
  };
  const line = JSON.stringify(entry);
  if (severity === 'ERROR') {
    console.error(line);
  } else {
    console.log(line);
  }
}
