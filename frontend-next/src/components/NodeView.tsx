import type { CSSProperties, ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { ResolvedNode } from '../lib/types';

function classTokens(node: ResolvedNode): string[] {
  return String(node.attrs?.class ?? '').split(/\s+/).filter(Boolean);
}

function isBlockNode(node: ResolvedNode, classes: string[]): boolean {
  return node.tag === 'div' || node.tag === 'padding' || classes.includes('indent') || classes.includes('h');
}

function inlineStyle(node: ResolvedNode): CSSProperties | undefined {
  const raw = node.attrs?.style;
  if (!raw) return undefined;
  const properties: Record<string, keyof CSSProperties> = {
    'font-family': 'fontFamily',
    'font-size': 'fontSize',
    'font-style': 'fontStyle',
    'font-weight': 'fontWeight',
    'letter-spacing': 'letterSpacing',
    'line-height': 'lineHeight',
    'text-decoration': 'textDecoration',
    'text-transform': 'textTransform',
    'writing-mode': 'writingMode',
    'text-orientation': 'textOrientation',
  };
  const result: CSSProperties = {};
  raw.split(';').forEach((declaration) => {
    const separator = declaration.indexOf(':');
    if (separator < 0) return;
    const property = declaration.slice(0, separator).trim().toLowerCase();
    const value = declaration.slice(separator + 1).trim();
    const key = properties[property];
    if (key && value) Object.assign(result, { [key]: value });
  });
  return Object.keys(result).length ? result : undefined;
}

function Node({
  node,
  block = false,
  inToken = false,
  variant,
  onToken,
}: {
  node: ResolvedNode;
  block?: boolean;
  inToken?: boolean;
  variant?: 'bare';
  onToken: (collection: string, id: string) => void;
}): ReactNode {
  if (node.type === 'text') return node.text ?? '';
  if (node.hidden) return null;
  if (node.tag === 'br') return <br />;

  const classes = classTokens(node);
  const token = node.token;
  const tokenValue = Boolean(token?.id && token?.collection);
  const children = (node.children ?? []).map((child, index) => (
    <Node key={child.srcId ?? index} node={child} inToken={inToken || tokenValue} variant={variant} onToken={onToken} />
  ));

  if (tokenValue && inToken) {
    return <span className="term-nested">{children}</span>;
  }

  if (tokenValue && token) {
    const style = token.color ? ({ '--term-color': token.color } as CSSProperties) : undefined;
    return (
      <button
        type="button"
        className={`term-link${variant === 'bare' ? ' term-link--bare' : ''}${classes.includes('highlight') ? ' is-highlighted' : ''}`}
        style={style}
        onClick={() => onToken(token.collection, token.id)}
      >
        {children}
      </button>
    );
  }

  const className = classes.filter((item) => item !== 'scroll').join(' ');
  const style = inlineStyle(node);

  if (isBlockNode(node, classes)) {
    const blockClass = [
      'manual-block',
      classes.includes('indent') ? 'manual-indent' : '',
      classes.includes('h') ? 'manual-h' : '',
      node.tag === 'padding' ? 'manual-padding' : '',
    ].filter(Boolean).join(' ');
    return <div className={blockClass}>{children}</div>;
  }

  if (classes.includes('bold') || node.tag === 'strong' || node.tag === 'b') {
    return <strong className={className || undefined}>{children}</strong>;
  }

  if (block) {
    return <p className={`manual-line ${className}`.trim()} style={style}>{children}</p>;
  }

  return <span className={className || undefined} style={style}>{children}</span>;
}

export function NodeView({ node, block = false, variant }: { node: ResolvedNode; block?: boolean; variant?: 'bare' }) {
  const navigate = useNavigate();
  const location = useLocation();
  const onToken = (collection: string, id: string) => {
    navigate(`/tokens/${encodeURIComponent(collection)}/${encodeURIComponent(id)}`, {
      state: { from: `${location.pathname}${location.search}` },
    });
  };
  return <Node node={node} block={block} variant={variant} onToken={onToken} />;
}

export function PlainNodes({ nodes }: { nodes: ResolvedNode[] }) {
  return (
    <>
      {nodes.map((node, index) => (
        <NodeView key={node.srcId ?? index} node={node} block />
      ))}
    </>
  );
}
