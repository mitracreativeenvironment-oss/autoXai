import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SkillDefinition } from '../src/shared/workspace';
import { selectRelevantSkillsForPrompt } from '../src/skills/skillManager';

function makeSkill(id: string, name: string, description: string, tags: string[] = [], body = 'body'): SkillDefinition {
  return {
    id,
    slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name,
    description,
    tags,
    body,
    scope: 'global',
    filePath: `/skills/${name}/SKILL.md`,
    active: true,
  };
}

test('selectRelevantSkillsForPrompt keeps all skills when count and size are small', () => {
  const skills = [
    makeSkill('g:a', 'alpha', 'desc a'),
    makeSkill('g:b', 'beta', 'desc b'),
  ];
  const { selected, omittedCount } = selectRelevantSkillsForPrompt(skills, 'hello');
  assert.equal(selected.length, 2);
  assert.equal(omittedCount, 0);
});

test('selectRelevantSkillsForPrompt caps large active sets and ranks relevant skills first', () => {
  const skills = [
    ...Array.from({ length: 12 }, (_, i) =>
      makeSkill(`g:s${i}`, `misc-${i}`, 'generic task helper', ['general']),
    ),
    makeSkill('g:sec', 'security-audit', 'OWASP audit and XSS checks', ['security', 'owasp']),
    makeSkill('g:ui', 'ui-ux', 'layout spacing typography WCAG', ['design', 'ui']),
  ];
  const extra = makeSkill('g:extra', 'zeigarnik-effect', 'incomplete tasks progress loops');

  const { selected, omittedCount } = selectRelevantSkillsForPrompt(
    skills,
    'tolong lakukan security audit dan cek OWASP pada halaman login',
    extra,
  );

  assert.equal(selected.length, 5);
  assert.equal(omittedCount, 10);
  assert.equal(selected[0].id, 'g:extra');
  assert.equal(selected[1].id, 'g:sec');
});
