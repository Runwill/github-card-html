// Keep the existing token DSL and its interaction owners; only the page shell is new.
const modules = [
  '/function/api/endpoints.js',
  '/function/ui/theme.js',
  '/function/ui/color_utils.js',
  '/function/state/term_status.js',
  '/i18n/strings.js',
  '/function/i18n/i18n.js',
  '/function/animation/highlight.js',
  '/function/animation/row_highlight.js',
  '/function/animation/scroll_actions.js',
  '/function/replace/utils.js',
  '/function/replace/replace_common.js',
  '/function/replace/decompress.js',
  '/function/replace/character_name.js',
  '/function/replace/skill_name.js',
  '/function/replace/term.js',
  '/function/replace/card_name.js',
];

let initialization;
let charactersById = new Map();

export function initializeLegacy() {
  if (!initialization) {
    initialization = (async () => {
      if (!window.jQuery || typeof window.whenReady !== 'function') {
        throw new Error('The prototype requires the shared startup seed and jQuery.');
      }
      await window.whenReady();
      for (const url of modules) await import(/* @vite-ignore */ url);
      return window.endpoints;
    })().catch(error => {
      initialization = undefined;
      throw error;
    });
  }
  return initialization;
}

function requireArray(value, resource) {
  if (!Array.isArray(value)) throw new TypeError(`Invalid ${resource} response: expected an array.`);
  return value;
}

export async function loadCollection(strength = 0) {
  const endpoints = await initializeLegacy();
  // String "0" avoids the old endpoint's falsy-number fallback to the stored era.
  const value = String(strength ?? 0);
  const skillUrl = endpoints.skill(value);
  const resources = [
    endpoints.character(), skillUrl, endpoints.card(),
    endpoints.termDynamic(), endpoints.termFixed(), '/base/compression.json',
  ];
  // Preflight every DSL dependency: the shared enhancer intentionally catches errors.
  // An unavailable API must show an error state, not a partly replaced or fake collection.
  const [characters, skills] = await Promise.all(resources.map(async url =>
    requireArray(await window.fetchJsonCached(url), url)
  ));
  charactersById = new Map(characters.map(character => [Number(character.id), character]));
  return {
    characters: [...characters].sort((a, b) => Number(a.id) - Number(b.id)),
    skills,
    skillUrl,
    strength: value,
  };
}

function escapeMarkup(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

export function characterSkills(character, skills) {
  return skills.flatMap(skill => (skill.role || [])
    .filter(role => Number(role.id) === Number(character.id))
    .map(role => ({ skill, order: Number(role.skill_order), dominator: !!role.dominator }))
  ).sort((a, b) => a.order - b.order);
}

function skillQuote(character, skill) {
  const name = escapeMarkup(skill.name);
  const id = escapeMarkup(character.id);
  return `<skillQuote class="bold"><skillQuoteLeft></skillQuoteLeft><characterSkillElement class="${name} ${name}LoreCharacterID${id}"></characterSkillElement><skillQuoteRight></skillQuoteRight></skillQuote>`;
}

export function buildSummaryMarkup(character, skills) {
  return characterSkills(character, skills).map(({ skill }) => skillQuote(character, skill)).join('');
}

export function buildCharacterMarkup(character, skills) {
  const id = escapeMarkup(character.id);
  const health = '<health epithet="2"></health>'.repeat(Math.max(0, Math.trunc(Number(character.health) || 0)));
  const body = characterSkills(character, skills).map(({ skill, dominator }) => {
    const rolesTail = (skill.role || []).map(role => {
      const related = charactersById.get(Number(role.id));
      if (!related) return '';
      return `&lt;<characterName class="characterID${escapeMarkup(related.id)}"></characterName>${escapeMarkup(role.skill_order)}${role.dominator ? '<dominatorSkill epithet="1"></dominatorSkill>' : ''}&gt;`;
    }).join('');
    // skill.content is the backend-authored rule DSL, not a plain-text description.
    return `<div class="arc-skill"><pronounScope>${skillQuote(character, skill)}${dominator ? '<dominatorSkill></dominatorSkill>，' : ''}${skill.content || ''}${rolesTail}</pronounScope></div>`;
  }).join('');
  // Titles, like rule content, may contain backend-authored font/style spans.
  return `<div class="arc-character-identity"><h2><characterName class="characterID${id} scroll"></characterName></h2><div class="arc-character-title">${character.title || ''}</div><div class="arc-character-meta"><span class="arc-health">${health}</span><span class="arc-character-skills">${buildSummaryMarkup(character, skills)}</span></div></div><div class="arc-skill-list">${body}</div>`;
}

export async function enhanceRoot(root, skillUrl) {
  await initializeLegacy();
  if (!root) throw new TypeError('A semantic wrapper is required for token enhancement.');
  return window.enhanceProgramPanel(root, {
    compressionPath: '/base/compression.json',
    collapsible: false,
    passes: 2,
    skillUrl,
  });
}

const returnChannel = 'card-html-token-detail';
const locatorFields = { selector: 'selector', class: 'className', classWithCenter: 'className', tag: 'key' };

function normalizeLocator(locator) {
  if (!locator || typeof locator !== 'object') return null;
  const field = locatorFields[locator.method];
  if (!field || !/^panel_[A-Za-z0-9_-]+$/.test(locator.panelId || '')) return null;
  if (typeof locator[field] !== 'string' || !locator[field].trim() || locator[field].length > 1024) return null;
  const result = { method: locator.method, panelId: locator.panelId, [field]: locator[field] };
  if (locator.method === 'classWithCenter' && typeof locator.centerSelector === 'string') {
    result.centerSelector = locator.centerSelector.slice(0, 1024);
  }
  return result;
}

export function installLocatorAdapter(onCharacter) {
  if (typeof onCharacter !== 'function') throw new TypeError('A character locator callback is required.');
  const previous = window.scrollActions;
  let disposed = false;
  let channel;

  const apply = async (input, handled = () => {}) => {
    const locator = normalizeLocator(input);
    if (disposed || !locator) return false;
    const match = locator.panelId === 'panel_character'
      ? (locator.className || locator.selector || '').match(/(?:^|[^\w-])characterID(\d+)(?![\w-])/)
      : null;
    if (match) {
      const result = await onCharacter(Number(match[1]), locator);
      if (disposed || result === false) return false;
      previous.scrollToClassWithCenter('panel_character', `characterID${Number(match[1])}`, '#arc-reader h2', {
        behavior: 'smooth', stop: true,
        rowColor: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
      });
      handled();
    } else {
      handled();
      window.location.assign('/index.html?tokenLocator=' + encodeURIComponent(JSON.stringify(locator)));
    }
    return true;
  };
  const route = locator => apply(locator).catch(error => {
    console.error('[arc] Token locator failed', error);
    return false;
  });
  const actions = {
    scrollToSelectorAndFlash: (panelId, selector) => route({ method: 'selector', panelId, selector }),
    scrollToClassAndFlash: (panelId, className) => route({ method: 'class', panelId, className }),
    scrollToTagAndFlash: (panelId, key) => route({ method: 'tag', panelId, key }),
    scrollToClassWithCenter: (panelId, className, centerSelector) => route({ method: 'classWithCenter', panelId, className, centerSelector }),
    applyTokenLocator: route,
    cancel() { previous?.cancel?.(); },
  };
  window.scrollActions = actions;

  const receive = async (data, reply) => {
    if (disposed || data?.source !== returnChannel || typeof data.requestId !== 'string') return;
    const handled = () => {
      window.focus();
      reply({ source: returnChannel, type: 'return-ack', requestId: data.requestId });
    };
    if (data.type === 'source' || data.type === 'back') handled();
    else if (data.type === 'locator') await apply(data.locator, handled);
  };
  const onMessage = event => {
    if (event.origin !== window.location.origin || !event.source) return;
    receive(event.data, payload => event.source.postMessage(payload, window.location.origin))
      .catch(error => console.error('[arc] Return locator failed', error));
  };
  window.addEventListener('message', onMessage);
  if ('BroadcastChannel' in window) {
    channel = new BroadcastChannel(returnChannel);
    channel.onmessage = event => {
      receive(event.data, payload => channel.postMessage(payload))
        .catch(error => console.error('[arc] Return locator failed', error));
    };
  }

  return () => {
    disposed = true;
    previous?.cancel?.();
    window.removeEventListener('message', onMessage);
    channel?.close();
    if (window.scrollActions === actions) {
      if (previous) window.scrollActions = previous;
      else delete window.scrollActions;
    }
  };
}
