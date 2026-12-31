import { safeHref } from "./safeUrl";
import { extractTickers } from "./tickerDetector";
import React from "react";

/**
 * A small Markdown renderer for notes: headings, emphasis, code, bulleted and
 * numbered lists, task boxes, rules, links and $TICKER symbols.
 *
 * `onToggleTask` receives the line number of a task box that was clicked.
 */
export function renderMarkdown(
  content: string,
  onToggleTask?: (line: number) => void,
): React.ReactNode[] {
  if (!content) return [];

  const elements: React.ReactNode[] = [];
  let codeLines: string[] | null = null;

  const pushCode = (key: string) => {
    elements.push(
      <pre
        key={key}
        className="p-3 my-2 rounded-lg bg-vault-bg border border-vault-border text-[0.8125rem] leading-relaxed font-mono text-vault-primary overflow-x-auto"
      >
        <code>{codeLines?.join("\n")}</code>
      </pre>,
    );
    codeLines = null;
  };

  content.split(/\r?\n/).forEach((line, index) => {
    // Fenced code blocks
    if (line.trim().startsWith("```")) {
      if (codeLines) pushCode(`code-${index}`);
      else codeLines = [];
      return;
    }
    if (codeLines) {
      codeLines.push(line);
      return;
    }

    const heading = line.match(/^(#{1,6})\s+(.*)/);
    if (heading) {
      const level = heading[1].length;
      elements.push(
        React.createElement(
          `h${level}`,
          {
            key: `h-${index}`,
            className:
              level === 1
                ? "text-xl font-semibold text-vault-primary mt-4 mb-1.5 tracking-[-0.015em]"
                : level === 2
                  ? "text-lg font-semibold text-vault-primary mt-3.5 mb-1 tracking-[-0.012em]"
                  : "text-[0.9375rem] font-semibold text-vault-primary mt-3 mb-1",
          },
          parseInline(heading[2]),
        ),
      );
      return;
    }

    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      elements.push(<hr key={`hr-${index}`} className="my-4 border-vault-border" />);
      return;
    }

    const quote = line.match(/^>\s?(.*)/);
    if (quote) {
      elements.push(
        <blockquote
          key={`quote-${index}`}
          className="pl-3 py-0.5 border-l-2 border-vault-border-active text-sm leading-relaxed text-vault-secondary"
        >
          {parseInline(quote[1])}
        </blockquote>,
      );
      return;
    }

    // Lists: "- [ ] task", "- bullet", "1. numbered", nested by indentation.
    const list = line.match(/^(\s*)(?:([-*+])|(\d+)[.)])\s+(?:\[([ xX])\]\s+)?(.*)/);
    if (list) {
      const [, indent, , number, box, text] = list;
      const depth = Math.min(Math.floor(indent.replace(/\t/g, "  ").length / 2), 6);
      const isDone = box?.toLowerCase() === "x";
      elements.push(
        <div
          key={`li-${index}`}
          className="flex items-start gap-2 my-1 text-sm leading-relaxed text-vault-secondary"
          style={{ paddingLeft: `${depth * 1.25}rem` }}
        >
          {box !== undefined ? (
            <input
              type="checkbox"
              checked={isDone}
              readOnly={!onToggleTask}
              onChange={() => onToggleTask?.(index)}
              aria-label={text}
              className="mt-[0.3rem] shrink-0 accent-vault-accent cursor-pointer"
            />
          ) : (
            <span className="shrink-0 min-w-3 text-vault-muted" aria-hidden="true">
              {number ? `${number}.` : "•"}
            </span>
          )}
          <span className={isDone ? "line-through text-vault-muted" : undefined}>
            {parseInline(text)}
          </span>
        </div>,
      );
      return;
    }

    if (!line.trim()) {
      elements.push(<div key={`blank-${index}`} className="h-2" />);
      return;
    }

    elements.push(
      <p key={`p-${index}`} className="text-sm text-vault-secondary leading-relaxed my-1">
        {parseInline(line)}
      </p>,
    );
  });

  // A fence still being typed has no closing line yet; its text must not vanish.
  if (codeLines) pushCode("code-open");

  return elements;
}

/** Parses inline elements: bold, italic, strikethrough, code, links and $TICKER tags. */
function parseInline(text: string): React.ReactNode {
  // $TICKERS, [title](url), **bold**, `code`, *italic*, ~~struck~~, bare URLs
  const tokenRegex =
    /(\$[A-Z][A-Z0-9]{0,9}\b)|(\[([^\]]+)\]\(([^)]+)\))|(\*\*([^*]+)\*\*)|(`([^`]+)`)|(\*([^*\s][^*]*)\*)|(~~([^~]+)~~)|(https?:\/\/[^\s<>]*[^\s<>.,;:!?)"'])/g;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.substring(lastIndex, match.index));
    }
    const key = `inline-${match.index}`;

    if (match[1]) {
      const [ticker] = extractTickers(match[1]);
      nodes.push(
        ticker ? (
          <a
            key={key}
            href={safeHref(ticker.tradingViewUrl) ?? "#"}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium"
            title={`View ${ticker.symbol} on TradingView`}
          >
            {match[1]}
          </a>
        ) : (
          match[1]
        ),
      );
    } else if (match[2]) {
      const href = safeHref(match[4]);
      nodes.push(
        href === null ? (
          // Unsupported scheme: show the text, but not as a link.
          <span key={key} title={`Blocked link: ${match[4]}`}>
            {match[3]}
          </span>
        ) : (
          <a key={key} href={href} target="_blank" rel="noopener noreferrer">
            {match[3]}
          </a>
        ),
      );
    } else if (match[5]) {
      nodes.push(
        <strong key={key} className="font-semibold text-vault-primary">
          {match[6]}
        </strong>,
      );
    } else if (match[7]) {
      nodes.push(
        <code
          key={key}
          className="px-1 py-0.5 rounded bg-vault-bg text-vault-primary text-[0.8125rem] font-mono border border-vault-border"
        >
          {match[8]}
        </code>,
      );
    } else if (match[9]) {
      nodes.push(<em key={key}>{match[10]}</em>);
    } else if (match[11]) {
      nodes.push(<s key={key}>{match[12]}</s>);
    } else if (match[13]) {
      nodes.push(
        <a
          key={key}
          href={safeHref(match[13]) ?? "#"}
          target="_blank"
          rel="noopener noreferrer"
          className="break-all"
        >
          {match[13]}
        </a>,
      );
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.substring(lastIndex));
  }

  return nodes.length === 1 ? nodes[0] : nodes;
}
