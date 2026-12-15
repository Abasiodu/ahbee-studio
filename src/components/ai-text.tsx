import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Professional renderer for AI replies.
 *
 * The AI is instructed server side to avoid asterisks, hashtags and hyphen
 * lists, and to wrap emphasis in **double asterisks**. This component is the
 * safety net: it renders **bold** emphasis as real bold text, strips any
 * stray asterisks, hashtags and leading hyphens that slip through, and
 * turns numbered lines into a clean numbered list. Plain text only — no
 * HTML injection is possible because everything is rendered as React text.
 */

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    const key = `${keyPrefix}-${i}`;
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={key} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    // Strip any remaining stray asterisks so they never reach the reader.
    return <Fragment key={key}>{part.replace(/\*/g, "")}</Fragment>;
  });
}

function cleanLine(line: string): string {
  return line
    .replace(/^\s*#{1,6}\s*/, "") // markdown headings
    .replace(/^\s*[-–—•·]\s+/, "") // hyphen / dash / bullet list markers
    .replace(/(^|\s)#(\w)/g, "$1$2") // hashtags -> plain word
    .trim();
}

export function AiText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const rawLines = (text || "").split("\n");
  const blocks: ReactNode[] = [];
  let listBuffer: string[] = [];
  let paragraphBuffer: string[] = [];

  const flushList = () => {
    if (listBuffer.length === 0) return;
    const items = listBuffer;
    listBuffer = [];
    blocks.push(
      <ol key={`list-${blocks.length}`} className="list-decimal pl-5 space-y-1 my-2">
        {items.map((item, i) => (
          <li key={i}>{renderInline(item, `li-${blocks.length}-${i}`)}</li>
        ))}
      </ol>
    );
  };

  const flushParagraph = () => {
    if (paragraphBuffer.length === 0) return;
    const joined = paragraphBuffer.join(" ");
    paragraphBuffer = [];
    blocks.push(
      <p key={`p-${blocks.length}`} className="my-1.5 first:mt-0 last:mb-0">
        {renderInline(joined, `p-${blocks.length}`)}
      </p>
    );
  };

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList();
      flushParagraph();
      continue;
    }

    const numbered = trimmed.match(/^\d+[.)]\s+(.*)$/);
    if (numbered) {
      flushParagraph();
      listBuffer.push(cleanLine(numbered[1]));
      continue;
    }

    flushList();
    paragraphBuffer.push(cleanLine(trimmed));
  }
  flushList();
  flushParagraph();

  return <div className={cn("leading-relaxed", className)}>{blocks}</div>;
}
