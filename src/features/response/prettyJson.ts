const MAX_FORMATTED_LENGTH = 2 * 1024 * 1024;

export function prettyJson(input: string): string | null {
  try {
    JSON.parse(input);
  } catch {
    return null;
  }

  // Format the original tokens so large numbers, duplicate keys, and escapes survive.
  const tokens = input.matchAll(/"(?:\\[\s\S]|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:"]+/g);
  const pieces: string[] = [];
  let previous = "";
  let depth = 0;
  let length = 0;

  for (const [token] of tokens) {
    let prefix = "";
    if (token === "}" || token === "]") {
      depth--;
      if (previous !== "{" && previous !== "[") prefix = `\n${"  ".repeat(depth)}`;
    } else if (previous === "{" || previous === "[" || previous === ",") {
      prefix = `\n${"  ".repeat(depth)}`;
    } else if (previous === ":") {
      prefix = " ";
    }
    if (token === "{" || token === "[") depth++;
    length += prefix.length + token.length;
    if (depth > 32 || length > MAX_FORMATTED_LENGTH) return null;
    pieces.push(prefix, token);
    previous = token;
  }
  return pieces.join("");
}
