/** Pure helpers for the skill tree (no `astro:*` imports, so Vitest covers them directly). */

export interface SkillTree {
  intro: string;
  groups: {
    id: string;
    title: string;
    nodes: {
      id: string;
      name: string;
      summary: string;
      stack?: { id: string; when: string }[];
      branches: { name: string; when: string }[];
    }[];
  }[];
}

/**
 * Ids of every group and node plus each node's branch count and logos, in order: the shape a
 * translation keeps.
 */
export function treeShape(tree: SkillTree): string[] {
  return tree.groups.flatMap((g) => [
    g.id,
    ...g.nodes.map(
      (n) => `${g.id}/${n.id}:${n.branches.length}[${(n.stack ?? []).map((s) => s.id).join(',')}]`,
    ),
  ]);
}

/** Fails the build when a translation adds, drops or reorders an area, a technology or a branch. */
export function assertSkillParity(original: SkillTree, translation: SkillTree, locale: string): void {
  const a = treeShape(original);
  const b = treeShape(translation);
  const i = a.findIndex((item, k) => item !== b[k]);
  if (i !== -1 || a.length !== b.length) {
    throw new Error(`skills/${locale}.yaml does not match skills/en.yaml near «${a[i] ?? b[a.length]}».`);
  }
}

/** One logo the home hero sends across the sky, with the facts its card shows. */
export interface StackFact {
  /** Logo id (src/data/tech-icons.ts). */
  id: string;
  /** The technology node it belongs to: the anchor of its card's link on About. */
  node: string;
  what: string;
  when: string;
}

/** Every logo of the tree in order: what it is for comes from its node, when from the logo itself. */
export function stackFacts(tree: SkillTree): StackFact[] {
  return tree.groups.flatMap((g) =>
    g.nodes.flatMap((n) =>
      (n.stack ?? []).map((s) => ({ id: s.id, node: n.id, what: n.summary, when: s.when })),
    ),
  );
}
