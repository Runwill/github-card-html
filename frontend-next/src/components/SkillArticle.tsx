import { memo, useEffect, useState } from 'react';
import { usePreferences } from '../context/PreferencesContext';
import { useAuth } from '../context/AuthContext';
import { factionLabel, fold, plain } from '../lib/library';
import type { AtlasData, Chapter, Person, RawSkillRole, ResolvedNode } from '../lib/types';
import { NodeView } from './NodeView';

interface SkillChapter extends Chapter {
  positions: string[];
  owners: { person: Person; role: RawSkillRole }[];
  sovereign: ResolvedNode | undefined;
  marker: ResolvedNode | undefined;
}

export function skillChapters(data: AtlasData): SkillChapter[] {
  const people = new Map(data.people.map(person => [Number(person.id), person]));
  const [marker] = data.resolveContent(['<dominatorSkill epithet="1"></dominatorSkill>']);
  return data.skills.slice().sort((a, b) => a.name.localeCompare(b.name, 'zh')).map(skill => {
    const owners = (skill.role ?? []).flatMap(role => {
      const person = people.get(Number(role.id));
      return person ? [{ person, role }] : [];
    });
    const sovereign = owners.length && owners.every(({ role }) => role.dominator)
      ? owners[0].person.moves.find(move => move.skill === skill)?.dominatorTree : undefined;
    const index = fold([skill.name, skill.displayName, skill.pyLabel, skill.pyLabelAbbr, skill.text,
      ...owners.flatMap(({ person, role }) => [person.name, person.displayName, person.pyLabel,
        person.pyLabelAbbr, role.skill_order, role.dominator && '君主技']),
    ].filter(value => value !== false).join(' '));
    return {
      level: 2, srcId: skill._id, key: skill.name, text: skill.displayName || skill.name,
      node: skill.nameTree, body: [skill.tree], owners, sovereign, marker, index,
      positions: [...new Set(owners.map(({ person }) => factionLabel(person.position || '其他')))],
    };
  });
}

function SkillCopy({ chapter }: { chapter: SkillChapter }) {
  const { t } = usePreferences();
  const [result, setResult] = useState<'skills.copied' | 'skills.copyError'>();
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(undefined), 1600);
    return () => clearTimeout(timer);
  }, [result]);
  async function copy() {
    const roles = chapter.owners.map(({ person, role }) =>
      `<${person.displayName}${role.skill_order ?? ''}${role.dominator ? plain(chapter.marker) : ''}>`);
    const text = `〖${chapter.text}〗${plain(chapter.body[0])}${roles.join('')}`;
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      else {
        const input = document.createElement('textarea');
        input.value = text;
        document.body.append(input);
        try {
          input.select();
          if (!document.execCommand('copy')) throw new Error();
        } finally { input.remove(); }
      }
      setResult('skills.copied');
    } catch { setResult('skills.copyError'); }
  }
  return <button type="button" className="skill-copy" aria-live="polite" data-result={result} onClick={copy}>
    {t(result ?? 'skills.copy')}
  </button>;
}

export const SkillArticle = memo(function SkillArticle({ chapters, targetId }: {
  chapters: SkillChapter[]; targetId: string | null;
}) {
  const { user } = useAuth();
  const { t } = usePreferences();
  const canCopy = ['admin', 'moderator'].includes(user?.role.toLowerCase() ?? '');
  const [control, setControl] = useState(false);
  useEffect(() => {
    if (!canCopy) return;
    const update = (event: KeyboardEvent) => setControl(event.ctrlKey);
    const clear = () => setControl(false);
    window.addEventListener('keydown', update);
    window.addEventListener('keyup', update);
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('keydown', update);
      window.removeEventListener('keyup', update);
      window.removeEventListener('blur', clear);
    };
  }, [canCopy]);
  return <article className="manual-article skill-article" data-control={control}>
    {!chapters.length && <p role="status">{t('catalog.none')}</p>}
    {chapters.map(chapter => (
      <section key={chapter.srcId} id={'chapter-' + chapter.srcId} data-pronoun-scope
        className={'chapter chapter--level-2 skill-entry' + (targetId === chapter.srcId ? ' is-targeted' : '')}>
        <header>
          <h2><NodeView node={chapter.node} variant="bare" /></h2>
          <div className="skill-owners">
            {chapter.owners.map(({ person, role }, i) => (
              <span key={role._id ?? i}>
                <NodeView node={person.nameTree} variant="bare" />
                <small>{role.skill_order}</small>
                {role.dominator && !chapter.sovereign && chapter.marker && <NodeView node={chapter.marker} variant="bare" />}
              </span>
            ))}
          </div>
          {canCopy && <SkillCopy chapter={chapter} />}
        </header>
        <div className="chapter__body">
          {chapter.sovereign && <><NodeView node={chapter.sovereign} variant="bare" />，</>}
          <NodeView node={chapter.body[0]} />
        </div>
      </section>
    ))}
  </article>;
});
