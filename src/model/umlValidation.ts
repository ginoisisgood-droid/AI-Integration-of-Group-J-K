import { commonRegion, endpointRegionChain } from './regionHierarchy';
import type { StateMachineDocument, TransitionEdge, UmlDiagnostic } from '../types/graph';

// Mirrors the rules represented by Group N's src/model/uml.py. A diagnostic
// never prevents import, editing or saving an incomplete drawing.
export function validateUmlDocument(doc: StateMachineDocument): UmlDiagnostic[] {
  const result: UmlDiagnostic[] = [];
  function report(
    elementId: string,
    code: string,
    message: string,
    severity: UmlDiagnostic['severity'] = 'error',
  ) {
    result.push({ elementId, code: 'uml-' + code, message, severity });
  }
  const nodes = new Map(doc.nodes.map((n) => [n.id, n]));
  const regions = new Map(doc.regions.map((r) => [r.id, r]));
  const chain = endpointRegionChain(doc);
  const orthogonal = (id: string) => regions.get(id)?.role === 'orthogonal-region';
  function separateBranches(a: string, b: string) {
    const left = chain(a),
      right = chain(b);
    const i = left.findIndex((v, j) => v !== right[j]);
    return i > 0 && !orthogonal(left[i - 1]) && orthogonal(left[i]) && orthogonal(right[i]);
  }
  const incoming = new Map<string, TransitionEdge[]>(),
    outgoing = new Map<string, TransitionEdge[]>();
  const history = (k?: string) => k === 'shallowHistory' || k === 'deepHistory';
  const top = (id: string) => chain(id).every(orthogonal);
  const owners = doc.metadata?.smdOwners;
  const originalCommonOwners = doc.metadata?.smdOriginalCommonOwners;
  for (const e of doc.edges) {
    if (!outgoing.has(e.source)) outgoing.set(e.source, []);
    if (!incoming.has(e.target)) incoming.set(e.target, []);
    outgoing.get(e.source)!.push(e);
    incoming.get(e.target)!.push(e);
    const source = nodes.get(e.source),
      target = nodes.get(e.target);
    const from = source?.pseudostateKind,
      to = target?.pseudostateKind;
    const sourceIsPseudo = Boolean(from) || source?.umlKind === 'pseudostate';
    const targetIsPseudo = Boolean(to) || target?.umlKind === 'pseudostate';
    if (e.triggers?.some((t) => t.trim())) {
      if (from === 'initial' && top(e.source))
        report(e.id, 'initial-trigger-context', '請確認起點的觸發條件是否代表建立事件。', 'warning');
      else if (sourceIsPseudo) report(e.id, 'pseudostate-trigger', '偽狀態的出線不能有觸發條件。');
      else if (to === 'join') report(e.id, 'join-trigger', '匯流的入線不能有觸發條件。');
    }
    if (e.guard?.trim() && (from === 'initial' || from === 'fork' || to === 'join'))
      report(e.id, 'segment-guard', '起點與分流的出線、匯流的入線不能有守衛條件。');
    if (from === 'fork' && (targetIsPseudo || orthogonal(e.target)))
      report(e.id, 'fork-target', '分流必須連向狀態。');
    if (to === 'join' && (sourceIsPseudo || orthogonal(e.source)))
      report(e.id, 'join-source', '匯流必須來自狀態。');
    const a = chain(e.source),
      b = chain(e.target);
    const common = commonRegion(a, b);
    if (a[0] !== b[0] && (orthogonal(a[0]) || orthogonal(b[0])))
      report(e.id, 'cross-root-region', '請確認跨頂層區域的連線歸屬。', 'warning');
    else if (
      // Older saved files did not retain the import-time hierarchy. For
      // those files there is no way to distinguish stale source metadata.
      originalCommonOwners &&
      typeof originalCommonOwners === 'object' &&
      Object.hasOwn(originalCommonOwners, e.id) &&
      (originalCommonOwners as Record<string, unknown>)[e.id] === common &&
      owners &&
      typeof owners === 'object' &&
      Object.hasOwn(owners, e.id) &&
      (owners as Record<string, unknown>)[e.id] !== common
    )
      report(e.id, 'region-owner', '建議將連線放在兩端共同的最內層區域。', 'warning');
    if (history(from) && a.length && !b.includes(a[a.length - 1]))
      report(e.id, 'history-default-region', '歷史狀態的預設目的地位於其他區域。', 'warning');
  }
  const seen = new Set<string>(),
    names = new Map<string, string>();
  for (const n of doc.nodes) {
    const k = n.pseudostateKind,
      enter = incoming.get(n.id) ?? [],
      leave = outgoing.get(n.id) ?? [];
    if (k === 'initial' && enter.length)
      report(n.id, 'initial-incoming-context', '請確認起點是否需要入線。', 'warning');
    if ((k === 'entryPoint' || k === 'exitPoint') && top(n.id))
      report(n.id, 'boundary-owner-context', '請確認入口或出口所屬的複合狀態。', 'warning');
    if (n.umlKind === 'submachine' && n.submachine?.displayName) {
      const { id, displayName } = n.submachine;
      if (names.has(id) && names.get(id) !== displayName)
        report(n.id, 'submachine-name-conflict', '同一子狀態機有不同名稱。', 'warning');
      names.set(id, displayName);
    }
    if (k === 'initial' || history(k)) {
      const key = JSON.stringify([n.regionId, k]);
      if (seen.has(key)) report(n.id, 'duplicate-region-pseudostate', '同一區域重複出現 ' + k + '。');
      seen.add(key);
      if (leave.length > 1) report(n.id, 'pseudostate-outgoing', k + ' 最多只能有一條出線。');
    }
    if (n.umlKind === 'final' && leave.length) report(n.id, 'final-outgoing', '終點不能有出線。');
    if (k !== 'fork' && k !== 'join') continue;
    const single = k === 'fork' ? enter : leave;
    const ends = k === 'fork' ? leave.map((e) => e.target) : enter.map((e) => e.source);
    if (single.length > 1) report(n.id, k + '-cardinality', k + ' 的單線端只能有一條連線。');
    if (!single.length || ends.length < 2)
      report(n.id, k + '-incomplete', k + ' 需要一條主線及至少兩條分支。', 'warning');
    if (ends.some((a, i) => ends.slice(i + 1).some((b) => !separateBranches(a, b))))
      report(n.id, k + '-orthogonal-regions', '各分支應連到同一複合狀態下的不同並行區域。');
  }
  return result;
}
