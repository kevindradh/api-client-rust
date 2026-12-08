import type { RequestDraft } from "../../types";

export const maxQueryRows = 128;
const maxQueryBytes = 16 * 1024;
const utf8 = new TextEncoder();

export function moveUrlQuery(request: RequestDraft): RequestDraft {
  const url = request.url.trim();
  const separator = url.indexOf("?");
  if (separator === -1 || /[#\\\r\n\t]/.test(url) || !/^https?:\/\/[^/?#]+/i.test(url)) return request;
  try {
    const parsed = new URL(url);
    if (parsed.username || parsed.password) return request;
  } catch {
    return request;
  }

  const rawQuery = url.slice(separator + 1);
  const params = new URLSearchParams(rawQuery);
  // Keep byte-sensitive queries in the URL if converting to rows would change their encoding.
  if (!rawQuery || rawQuery !== params.toString()) return request;

  const imported = Array.from(params, ([name, value]) => ({ name, value, enabled: true }));
  if (imported.some(({ name }) => !name)) return request;

  // URL query pairs were sent before existing Params rows; preserve that order.
  const query = [...imported, ...request.query];
  if (query.length > maxQueryRows || query.reduce((size, { name, value }) => (
    size + utf8.encode(name).length + utf8.encode(value).length
  ), 0) > maxQueryBytes) return request;

  return { ...request, url: url.slice(0, separator), query };
}

export function responseTargetUrl(request: RequestDraft): string {
  const url = request.url.trim();
  const params = new URLSearchParams();
  for (const { name, value, enabled } of request.query) {
    if (enabled) params.append(name, value);
  }
  const query = params.toString();
  if (!url || url.includes("#") || !query) return url;
  const queryStart = url.indexOf("?");
  const separator = queryStart === -1 ? "?" : queryStart === url.length - 1 ? "" : "&";
  return `${url}${separator}${query}`;
}
