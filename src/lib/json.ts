/**
 * Postgres jsonb values sometimes arrive as a JSON string.
 * postgres.js JSON-encodes bound parameters, so a pre-stringified value is stored
 * as a jsonb string. PGlite stores the same bind as an object. Parse either form.
 */
export function asJsonValue(raw: unknown): unknown {
  let value = raw;
  for (let i = 0; i < 2 && typeof value === "string"; i++) {
    const text = value.trim();
    if (!text) return {};
    try {
      value = JSON.parse(text) as unknown;
    } catch {
      return {};
    }
  }
  return value;
}

export function asJsonObject(raw: unknown): Record<string, unknown> {
  const value = asJsonValue(raw);
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
