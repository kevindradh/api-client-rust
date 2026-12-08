import { expect, it } from "vitest";
import { newDraft } from "../../workspace";
import { maxQueryRows, moveUrlQuery, responseTargetUrl } from "./queryParams";

it("moves URL query pairs ahead of existing rows without losing repeats or empty values", () => {
  const existing = { name: "limit", value: "10", enabled: false };
  const request = {
    ...newDraft().request,
    url: "https://api.example.com/items?limit=25&tag=red+blue&tag=%2B&empty=",
    query: [existing],
  };
  const next = moveUrlQuery(request);
  expect(next.url).toBe("https://api.example.com/items");
  expect(next.query).toEqual([
    { name: "limit", value: "25", enabled: true },
    { name: "tag", value: "red blue", enabled: true },
    { name: "tag", value: "+", enabled: true },
    { name: "empty", value: "", enabled: true },
    existing,
  ]);
  expect(moveUrlQuery(next)).toBe(next);
  expect(responseTargetUrl(next)).toBe(request.url);
});

it.each([
  "https://api.example.com/items?token=abc%20def",
  "https://api.example.com/items?flag",
  "https://api.example.com/items?=25",
  "https://api.example.com/items?limit=25#fragment",
  "https://:99999/items?limit=25",
])("leaves queries that cannot be moved without changing the URL alone: %s", (url) => {
  const request = { ...newDraft().request, url };
  expect(moveUrlQuery(request)).toBe(request);
});

it("keeps the original query when importing would exceed the row limit", () => {
  const request = {
    ...newDraft().request,
    url: "https://api.example.com/items?limit=25",
    query: Array.from({ length: maxQueryRows }, () => ({ name: "tag", value: "blue", enabled: true })),
  };
  expect(moveUrlQuery(request)).toBe(request);
});
