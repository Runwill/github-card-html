import { useEffect, useRef, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { tokenDetailUrl } from '../lib/tokenDetail';
import { useData } from '../context/DataContext';
import { usePreferences } from '../context/PreferencesContext';
import type { ResolvedNode, TokenRef } from '../lib/types';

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

function hasDefinition(node: ResolvedNode, en: string): boolean {
  if (node.hidden) return false;
  return (node.token?.en === en && classTokens(node).includes('scroll'))
    || Boolean(node.children?.some(child => hasDefinition(child, en)));
}

function highlightRelated(el: HTMLElement, token: TokenRef, active: boolean) {
  const selector = `[data-term="${CSS.escape(token.en)}"]`;
  el.closest('.manual-article')?.querySelectorAll(`${selector}[data-definition]`).forEach(target => {
    target.classList.toggle('is-linked', active);
  });
  if (token.highlight || el.hasAttribute('data-highlight')) {
    const scope = el.closest('[data-pronoun-scope]') ?? el.closest('.manual-padding, .chapter__body, .skill-record__body');
    scope?.querySelectorAll(selector).forEach(target => target.classList.toggle('is-linked', active));
  }
}

function modified(event: MouseEvent | KeyboardEvent) {
  return event.ctrlKey || event.metaKey || event.altKey || event.shiftKey;
}

function useTokenActions(root: ResolvedNode) {
  const navigate = useNavigate();
  const location = useLocation();
  const { data } = useData();
  const { theme } = usePreferences();
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), [root, location.key]);

  const open = (token: TokenRef, definition: boolean) => {
    if (definition && data) {
      if (token.kind === 'character') {
        const person = data.people.find(item => item._id === token.id);
        if (person) return navigate(`/roster?character=${person.id}`);
      } else if (token.kind === 'skill' || token.kind === 'card') {
        if (!data.offline) {
          const locator = token.kind === 'skill'
            ? { method: 'class', panelId: 'panel_skill', className: token.en }
            : { method: 'tag', panelId: 'panel_card', key: token.en };
          window.location.assign('/index.html?' + new URLSearchParams({ tokenLocator: JSON.stringify(locator), theme }));
          return;
        }
      } else {
        // A termed part shares its owner's detail id, but has its own definition.
        const index = data.chapters.findIndex(chapter => hasDefinition(chapter.node, token.en)
          || chapter.body.some(node => hasDefinition(node, token.en)));
        if (index >= 0) {
          return navigate(`/rules?at=${encodeURIComponent(data.chapters[index].srcId ?? index)}`, {
            state: { definition: token.en },
          });
        }
      }
    }
    window.open(tokenDetailUrl(token.collection, token.id, location.pathname === '/rules' ? 'panel_term' : 'panel_character'), '_blank', 'noopener');
  };

  return (token: TokenRef) => ({
    onMouseEnter: (event: MouseEvent<HTMLElement>) => highlightRelated(event.currentTarget, token, true),
    onMouseLeave: (event: MouseEvent<HTMLElement>) => highlightRelated(event.currentTarget, token, false),
    onKeyDown(event: KeyboardEvent<HTMLElement>) {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.stopPropagation();
      event.preventDefault();
      window.clearTimeout(timer.current);
      if (!event.repeat && !modified(event)) open(token, false);
    },
    onClick(event: MouseEvent<HTMLElement>) {
      event.stopPropagation();
      window.clearTimeout(timer.current);
      if (event.defaultPrevented || event.button !== 0 || event.detail > 1 || modified(event)) return;
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed && selection.containsNode(event.currentTarget, true)) return;
      if (!event.detail || (event.nativeEvent as PointerEvent).pointerType === 'touch') open(token, false);
      else timer.current = window.setTimeout(() => open(token, false), 420);
    },
    onDoubleClick(event: MouseEvent<HTMLElement>) {
      event.stopPropagation();
      window.clearTimeout(timer.current);
      if (!event.defaultPrevented && event.button === 0 && !modified(event)) open(token, true);
    },
  });
}

function Node({
  node,
  block = false,
  inToken = false,
  variant,
  actions,
}: {
  node: ResolvedNode;
  block?: boolean;
  inToken?: boolean;
  variant?: 'bare';
  actions: ReturnType<typeof useTokenActions>;
}): ReactNode {
  if (node.type === 'text') return node.text ?? '';
  if (node.hidden) return null;
  if (node.tag === 'br') return <br />;

  const classes = classTokens(node);
  const token = node.token;
  const tokenValue = Boolean(token?.id && token?.collection);
  const children = (node.children ?? []).map((child, index) => (
    <Node key={child.srcId ?? index} node={child} inToken={inToken || tokenValue} variant={variant} actions={actions} />
  ));

  if (tokenValue && token) {
    const props = {
      ...actions(token),
      className: [
        'term-link',
        (inToken || variant === 'bare') && 'term-link--bare',
        token.divided && 'is-divided',
        node.isPart && 'term-part',
      ].filter(Boolean).join(' '),
      'data-term': token.en,
      'data-definition': classes.includes('scroll') || undefined,
      'data-highlight': classes.includes('highlight') || undefined,
      style: { '--term-color': token.color || 'var(--accent)' } as CSSProperties,
    };
    // Only standalone labels can be native buttons. Inline links keep nested text selectable.
    if (!inToken && node.children?.every(child => child.type === 'text')) {
      return <button type="button" {...props}>{children}</button>;
    }
    return <span role="link" tabIndex={0} {...props}>{children}</span>;
  }

  if (node.isPart) classes.push('term-part');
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

  return <span className={className || undefined} data-pronoun-scope={node.tag === 'pronounscope' || undefined} style={style}>{children}</span>;
}

export function NodeView({ node, block = false, variant }: { node: ResolvedNode; block?: boolean; variant?: 'bare' }) {
  const actions = useTokenActions(node);
  return <Node node={node} block={block} variant={variant} actions={actions} />;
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
