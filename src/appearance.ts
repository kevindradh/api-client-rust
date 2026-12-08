export const themes = ["light", "dark", "system"] as const;
export type Theme = (typeof themes)[number];
export const editorFontSizes = [12, 13, 14, 15, 16] as const;

const themeKey = "api-client.theme";
const fontSizeKey = "api-client.editor-font-size";
const defaultTheme: Theme = "system";
const defaultFontSize = 13;

export function isTheme(value: unknown): value is Theme {
  return typeof value === "string" && (themes as readonly string[]).includes(value);
}

export function isEditorFontSize(value: unknown): value is number {
  return typeof value === "number" && (editorFontSizes as readonly number[]).includes(value);
}

function read(key: string) {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, value);
  } catch {
    // Appearance preferences are optional; keep working without storage.
  }
}

export function readTheme(): Theme {
  const value = read(themeKey);
  return isTheme(value) ? value : defaultTheme;
}

export function readFontSize(): number {
  const value = Number(read(fontSizeKey));
  return isEditorFontSize(value) ? value : defaultFontSize;
}

export function applyTheme(theme: Theme) {
  if (typeof document === "undefined") return;
  const dark = theme === "dark"
    || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

export function applyFontSize(size: number) {
  if (typeof document === "undefined") return;
  document.documentElement.style.setProperty("--editor-font-size", `${size}px`);
}

export function saveTheme(theme: Theme) {
  write(themeKey, theme);
}

export function saveFontSize(size: number) {
  write(fontSizeKey, String(size));
}
