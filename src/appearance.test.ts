import { describe, expect, it } from "vitest";
import {
  editorFontSizes, isEditorFontSize, isTheme, readFontSize, readTheme,
} from "./appearance";

describe("appearance preferences", () => {
  it("accepts only supported themes", () => {
    expect(isTheme("light")).toBe(true);
    expect(isTheme("dark")).toBe(true);
    expect(isTheme("system")).toBe(true);
    expect(isTheme("sepia")).toBe(false);
    expect(isTheme(null)).toBe(false);
  });

  it("accepts only supported editor font sizes", () => {
    for (const size of editorFontSizes) expect(isEditorFontSize(size)).toBe(true);
    expect(isEditorFontSize(11)).toBe(false);
    expect(isEditorFontSize(17)).toBe(false);
    expect(isEditorFontSize("13")).toBe(false);
  });

  it("falls back to system and 13 px without stored values", () => {
    expect(readTheme()).toBe("system");
    expect(readFontSize()).toBe(13);
  });
});
