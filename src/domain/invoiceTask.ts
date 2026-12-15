export function invoiceTaskLabel(workType: unknown, description: unknown): string {
  const type = String(workType ?? "").trim();
  const text = String(description ?? "").trim();
  if (type && text) return `${type} - ${text}`;
  return type || text;
}
