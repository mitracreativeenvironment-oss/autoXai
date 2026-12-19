import type { ReactNode } from 'react';

interface MarkdownContentProps {
  content: string;
  onCopyCode: (code: string) => void;
  onInsertCode: (code: string) => void;
  onReplaceCode: (code: string) => void;
}

type Segment =
  | { kind: 'text'; text: string }
  | { kind: 'code'; language: string; code: string }
  | { kind: 'think'; text: string; open?: boolean };

function extractThinkAndText(input: string): Segment[] {
  const result: Segment[] = [];
  const regex = /<think>([\s\S]*?)<\/think>/gi;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      result.push({ kind: 'text', text: input.slice(lastIndex, match.index) });
    }
    const thought = match[1].trim();
    if (thought) {
      result.push({ kind: 'think', text: thought });
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < input.length) {
    const rest = input.slice(lastIndex);
    const openIdx = rest.toLowerCase().indexOf('<think>');
    if (openIdx !== -1) {
      if (openIdx > 0) {
        result.push({ kind: 'text', text: rest.slice(0, openIdx) });
      }
      result.push({
        kind: 'think',
        text: rest.slice(openIdx + 7).trim(),
        open: true,
      });
    } else {
      result.push({ kind: 'text', text: rest });
    }
  }

  return result;
}

function splitCodeBlocks(input: string): Segment[] {
  const withThink = extractThinkAndText(input);
  const segments: Segment[] = [];

  for (const part of withThink) {
    if (part.kind !== 'text') {
      segments.push(part);
      continue;
    }

    const regex = /```([a-zA-Z0-9_+-]*)\r?\n([\s\S]*?)```/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(part.text)) !== null) {
      if (match.index > lastIndex) {
        segments.push({ kind: 'text', text: part.text.slice(lastIndex, match.index) });
      }
      segments.push({
        kind: 'code',
        language: match[1] || 'text',
        code: match[2].replace(/\n$/, ''),
      });
      lastIndex = regex.lastIndex;
    }

    if (lastIndex < part.text.length) {
      const rest = part.text.slice(lastIndex);
      const unclosedMatch = rest.match(/```([a-zA-Z0-9_+-]*)\r?\n([\s\S]*)$/);
      if (unclosedMatch && unclosedMatch.index !== undefined) {
        if (unclosedMatch.index > 0) {
          segments.push({ kind: 'text', text: rest.slice(0, unclosedMatch.index) });
        }
        segments.push({
          kind: 'code',
          language: unclosedMatch[1] || 'text',
          code: unclosedMatch[2],
        });
      } else {
        segments.push({ kind: 'text', text: rest });
      }
    }
  }

  return segments;
}

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${idx++}`;
    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code key={key} className="inline-code">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    } else {
      nodes.push(token);
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function renderTextBlock(text: string, keyPrefix: string): ReactNode[] {
  const lines = text.split(/\r?\n/);
  const elements: ReactNode[] = [];
  let listItems: string[] = [];
  let listType: 'ul' | 'ol' | null = null;
  let blockIdx = 0;

  const flushList = () => {
    if (listItems.length === 0 || !listType) {
      return;
    }
    const key = `${keyPrefix}-list-${blockIdx++}`;
    const children = listItems.map((item, i) => (
      <li key={`${key}-${i}`}>{renderInline(item, `${key}-${i}`)}</li>
    ));
    elements.push(listType === 'ul' ? <ul key={key}>{children}</ul> : <ol key={key}>{children}</ol>);
    listItems = [];
    listType = null;
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushList();
      continue;
    }

    const ulMatch = trimmed.match(/^[-*]\s+(.*)$/);
    if (ulMatch) {
      if (listType !== 'ul') {
        flushList();
        listType = 'ul';
      }
      listItems.push(ulMatch[1]);
      continue;
    }

    const olMatch = trimmed.match(/^\d+\.\s+(.*)$/);
    if (olMatch) {
      if (listType !== 'ol') {
        flushList();
        listType = 'ol';
      }
      listItems.push(olMatch[1]);
      continue;
    }

    flushList();

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = renderInline(headingMatch[2], `${keyPrefix}-h-${blockIdx}`);
      if (level === 1) {
        elements.push(<h3 key={`${keyPrefix}-h-${blockIdx++}`} className="md-h">{content}</h3>);
      } else {
        elements.push(<h4 key={`${keyPrefix}-h-${blockIdx++}`} className="md-h">{content}</h4>);
      }
      continue;
    }

    if (trimmed.startsWith('> ')) {
      elements.push(
        <blockquote key={`${keyPrefix}-q-${blockIdx++}`} className="md-quote">
          {renderInline(trimmed.slice(2), `${keyPrefix}-q-${blockIdx}`)}
        </blockquote>,
      );
      continue;
    }

    elements.push(
      <p key={`${keyPrefix}-p-${blockIdx++}`} className="md-p">
        {renderInline(line, `${keyPrefix}-p-${blockIdx}`)}
      </p>,
    );
  }

  flushList();
  return elements;
}

export function MarkdownContent({
  content,
  onCopyCode,
  onInsertCode,
  onReplaceCode,
}: MarkdownContentProps) {
  const segments = splitCodeBlocks(content);

  return (
    <div className="md-body">
      {segments.map((seg, index) => {
        if (seg.kind === 'think') {
          return (
            <details key={`think-${index}`} className="think-block" open={seg.open}>
              <summary>{seg.open ? 'Sedang berpikir...' : 'Proses berpikir'}</summary>
              <div className="think-content">{seg.text || '...'}</div>
            </details>
          );
        }
        if (seg.kind === 'code') {
          return (
            <div key={`code-${index}`} className="code-block">
              <div className="code-header">
                <span className="code-lang">{seg.language}</span>
                <div className="code-actions">
                  <button
                    type="button"
                    className="code-btn"
                    title="Salin kode"
                    onClick={() => onCopyCode(seg.code)}
                  >
                    Copy
                  </button>
                  <button
                    type="button"
                    className="code-btn"
                    title="Sisipkan ke posisi kursor editor"
                    onClick={() => onInsertCode(seg.code)}
                  >
                    Insert
                  </button>
                  <button
                    type="button"
                    className="code-btn"
                    title="Ganti seleksi kode aktif di editor"
                    onClick={() => onReplaceCode(seg.code)}
                  >
                    Replace
                  </button>
                </div>
              </div>
              <pre>
                <code>{seg.code}</code>
              </pre>
            </div>
          );
        }
        return <div key={`txt-${index}`}>{renderTextBlock(seg.text, `txt-${index}`)}</div>;
      })}
    </div>
  );
}
