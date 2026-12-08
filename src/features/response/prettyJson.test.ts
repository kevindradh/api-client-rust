import { describe, expect, it } from "vitest";
import { prettyJson } from "./prettyJson";

describe("prettyJson", () => {
  it("preserves wide numbers, duplicate keys, and string escapes", () => {
    const source = String.raw`{"id":9007199254740993,"id":-1.5e+5,"values":[{},["a\"b",true,null]]}`;
    const formatted = prettyJson(source);
    expect(formatted).toContain('  "id": 9007199254740993,');
    expect(formatted).toContain('  "id": -1.5e+5,');
    expect(formatted).toContain(String.raw`"a\"b"`);
    expect(JSON.parse(formatted!)).toEqual(JSON.parse(source));
  });

  it("treats invalid or deeply nested input as raw data", () => {
    expect(prettyJson('{"open":')).toBeNull();
    expect(prettyJson("[".repeat(40) + "0" + "]".repeat(40))).toBeNull();
  });
});
