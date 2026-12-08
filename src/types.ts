export const methods = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] as const;
export type Method = (typeof methods)[number];
export type BodyMode = "none" | "json" | "text";

export interface QueryRow {
  name: string;
  value: string;
  enabled: boolean;
}

export interface HeaderRow extends QueryRow {
  sessionOnly: boolean;
}

export interface RequestDraft {
  method: Method;
  url: string;
  query: QueryRow[];
  headers: HeaderRow[];
  bodyMode: BodyMode;
  body: string;
}

export interface Summary {
  id: number;
  name: string;
  method: Method;
}

export interface Template {
  id: number;
  name: string;
  request: RequestDraft;
}

export interface HttpResponse {
  status: number;
  reason: string;
  durationMs: number;
  previewBytes: number;
  headers: { name: string; value: string; redacted: boolean }[];
  bodyKind: "empty" | "text" | "unsupported";
  body: string;
  truncated: boolean;
}

export interface AppError {
  code: string;
  message: string;
  field?: string;
}

const sensitiveNames = ["authorization", "proxy-authorization", "cookie", "set-cookie", "x-api-key"];

export function isSensitiveHeader(name: string) {
  return sensitiveNames.includes(name.trim().toLowerCase());
}

export function allowsBody(method: Method) {
  return method !== "GET" && method !== "HEAD";
}
