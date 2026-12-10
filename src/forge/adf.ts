/** Atlassian Document Format and Confluence storage format → plain text. */

interface AdfNode {
  type?: string;
  text?: string;
  content?: AdfNode[];
  attrs?: Record<string, unknown>;
  marks?: Array<{ type?: string; attrs?: Record<string, unknown> }>;
}

/**
 * Flatten ADF (what Jira returns for comment bodies) into text.
 * Mentions become @handle so the extractor can still see who was addressed.
 */
export function adfToText(node: unknown): string {
  const walk = (n: AdfNode | undefined): string => {
    if (!n) return '';
    if (typeof n.text === 'string') return n.text;
    if (n.type === 'mention') {
      const name = n.attrs?.text ?? n.attrs?.displayName;
      return typeof name === 'string' ? name : '@someone';
    }
    if (n.type === 'hardBreak') return '\n';
    if (n.type === 'rule') return '\n';
    const inner = (n.content ?? []).map(walk).join('');
    switch (n.type) {
      case 'paragraph':
      case 'heading':
      case 'listItem':
      case 'blockquote':
        return `${inner}\n`;
      case 'bulletList':
      case 'orderedList':
        return `${inner}`;
      case 'codeBlock':
        return `${inner}\n`;
      case 'tableRow':
        return `${inner}\n`;
      case 'tableCell':
      case 'tableHeader':
        return `${inner} `;
      default:
        return inner;
    }
  };
  return walk(node as AdfNode)
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Confluence storage format → plain text, keeping list structure. */
export function storageToText(storage: string): string {
  return storage
    .replace(/<ac:structured-macro[^>]*ac:name="code"[^>]*>[\s\S]*?<\/ac:structured-macro>/g, ' ')
    .replace(/<ac:[^>]*>|<\/ac:[^>]*>/g, '')
    .replace(/<ri:[^>]*\/?>/g, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|h[1-6]|tr|div)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
