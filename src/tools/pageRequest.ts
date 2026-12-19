/** A request a page was about to make itself, such as a form being sent */
export interface PageRequest {
  url: string;
  /** Set for a form sent by POST */
  fields?: [string, string][];
  multipart?: boolean;
}

export function toRequestInit({ fields, multipart }: PageRequest): RequestInit | undefined {
  if (!fields) return undefined;
  if (!multipart) return { method: 'POST', body: new URLSearchParams(fields) };
  const body = new FormData();
  fields.forEach(([name, value]) => body.append(name, value));
  return { method: 'POST', body };
}
