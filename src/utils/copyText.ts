/**
 * The text to put on the clipboard for a note. The title is included only
 * when the body does not already start with it, which is the usual shape of a
 * quick capture.
 */
export function copyableText(title: string, content: string): string {
  const t = (title || "").trim();
  const c = (content || "").trim();
  if (!c) return t;
  if (!t) return c;
  const firstLine = c.split("\n", 1)[0].trim();
  if (firstLine === t || c.startsWith(t)) return c;
  return `${t}\n\n${c}`;
}

/**
 * A note's Markdown as the plain lines a card preview shows: markers removed,
 * heading-only lines dropped when there is anything else to show.
 */
export function previewText(content: string): string {
  const lines = (content || "")
    .replace(/```[\s\S]*?```/g, "")
    .split("\n")
    .map((line) => {
      const heading = /^\s{0,3}#{1,6}\s+/.test(line);
      const text = line
        .replace(/^\s{0,3}(#{1,6}\s+|>\s?|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+)/, "")
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/(\*\*|__|~~|`)(.+?)\1/g, "$2")
        .replace(/\*(\S(?:.*?\S)?)\*/g, "$1")
        .trim();
      return { heading, text };
    })
    .filter((l) => l.text);
  const body = lines.filter((l) => !l.heading);
  return (body.length ? body : lines).map((l) => l.text).join("\n");
}

/** The first line of a note, short enough to serve as its title. */
export function titleFrom(content: string): string {
  const line = previewText(content.split("\n").find((l) => l.trim()) ?? "");
  return line.length > 80 ? `${line.slice(0, 79).trimEnd()}…` : line;
}

/** The preview under a card's title, without repeating the title itself. */
export function cardPreview(title: string, content: string): string {
  const bare = (s: string) => s.trim().replace(/^\$/, "").toLowerCase();
  const lines = previewText(content).split("\n");
  if (bare(lines[0]) === bare(previewText(title))) lines.shift();
  return lines.join("\n");
}
