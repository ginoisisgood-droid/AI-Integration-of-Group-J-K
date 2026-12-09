/**
 * Pointer, keyboard and menu behaviour of the canvas. All document changes go
 * through `backend` or ./editorActions; nothing here ever runs a layout.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { LayoutDirection, Point, StateMachineDocument, VisibleGraph } from '../types/graph';
import { backend } from './backend';
import type { CanvasHandlers } from './DiagramCanvas';
import {
  countContents,
  createComposite,
  createTransition,
  createVertex,
  deleteElement,
  dragNode,
  expandTo,
  insertAt,
  removeAt,
  replaceAt,
  type ElementChoice,
  type ElementKind,
} from './editorActions';
import { drawEdges, fitViewport, nearestSegmentIndex, screenToWorld, zoomAt, type Box, type Viewport } from './geometry';
import { drawnBoxes } from './UmlShapes';

export type Mode = 'select' | 'add-state' | 'add-transition';

export type Selection =
  | { type: 'node'; id: string }
  | { type: 'edge'; id: string; waypoint: number | null }
  | { type: 'region'; id: string };

export interface ContextMenu {
  /** Canvas-relative screen position. */
  x: number;
  y: number;
  regionId: string;
  collapse: boolean;
}

// `start` is in client coordinates. Edits are applied to the document captured
// when the drag began, so intermediate positions leave no trace.
type Drag = { start: Point; view: Viewport; moved: boolean } & (
  /** A pan that never moves was a click, which selects `clickedRegion`. */
  | { kind: 'pan'; clickedRegion?: string }
  | { kind: 'node'; id: string; origin: Point; doc: StateMachineDocument }
  | { kind: 'region-circle'; id: string; origin: Point; doc: StateMachineDocument }
  | { kind: 'waypoint'; edgeId: string; index: number; waypoints: Point[]; doc: StateMachineDocument }
);

const DRAG_THRESHOLD = 3;
const EMPTY_GRAPH: VisibleGraph = { nodes: [], edges: [], regions: [] };
const SHOW_MARGIN = 24;

/** Pan, without zooming, so that the middle of `box` is on a canvas of this size. */
export function showBox(view: Viewport, box: Box, width: number, height: number): Viewport {
  const x = (box.x + box.width / 2) * view.scale + view.x;
  const y = (box.y + box.height / 2) * view.scale + view.y;
  const onCanvas = x > SHOW_MARGIN && x < width - SHOW_MARGIN && y > SHOW_MARGIN && y < height - SHOW_MARGIN;
  return onCanvas ? view : { ...view, x: view.x + width / 2 - x, y: view.y + height / 2 - y };
}

/** Where on the diagram a selection is drawn. */
function selectionBox(graph: VisibleGraph, selection: Selection): Box | undefined {
  if (selection.type !== 'edge') {
    return [...graph.nodes, ...graph.regions].find((item) => item.id === selection.id);
  }
  const points = drawEdges(graph).find((item) => item.edge.id === selection.id)?.points;
  if (!points) return undefined;
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

export function useDiagramInteraction(
  doc: StateMachineDocument | null,
  setDoc: (doc: StateMachineDocument) => void,
  notify: (message: string) => void,
  direction: LayoutDirection = 'LR',
  isActive = true,
) {
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const draggingDocRef = useRef(false);
  const [isDragging, setIsDragging] = useState(false);
  const [viewport, setViewport] = useState<Viewport>({ x: 0, y: 0, scale: 1 });
  const [mode, setModeState] = useState<Mode>('select');
  const [pendingSource, setPendingSource] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [menu, setMenu] = useState<ContextMenu | null>(null);
  const [element, setElement] = useState<ElementChoice>('state');
  const graph = useMemo(() => (doc ? backend.projectVisibleGraph(doc) : EMPTY_GRAPH), [doc]);

  const setMode = useCallback((next: Mode) => {
    setModeState(next);
    setPendingSource(null);
    setMenu(null);
  }, []);

  const reset = useCallback(() => {
    drag.current = null;
    draggingDocRef.current = false;
    setIsDragging(false);
    setMode('select');
    setSelection(null);
  }, [setMode]);

  const fitToView = useCallback((target: StateMachineDocument) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    setViewport(fitViewport(drawnBoxes(backend.projectVisibleGraph(target)), rect.width, rect.height));
  }, []);

  const deleteWaypoint = useCallback(
    (edgeId: string, index: number) => {
      const drawn = drawEdges(graph).find((item) => item.edge.id === edgeId);
      if (!doc || !drawn || drawn.edge.isRedirected) return;
      setDoc(backend.updateEdgeWaypoints(doc, edgeId, removeAt(drawn.waypoints, index)));
      setSelection({ type: 'edge', id: edgeId, waypoint: null });
    },
    [doc, graph, setDoc],
  );

  /** Delete an element. A region that still holds something is confirmed first: there is no undo. */
  const remove = useCallback(
    (kind: ElementKind, id: string) => {
      // A drag in progress would put the element back on the next pointer move.
      if (!doc || drag.current) return;
      const region = kind === 'region' ? doc.regions.find((item) => item.id === id) : undefined;
      const inside = region ? countContents(doc, id) : 0;
      const question = `刪除「${region?.label || id}」會一併移除裡面的 ${inside} 個元件和相關連線，確定嗎？`;
      if (inside > 0 && !window.confirm(question)) return;
      setDoc(deleteElement(doc, kind, id));
      setSelection(null);
      // A transition being drawn may have started at what is now gone.
      setMode('select');
      notify('已刪除。');
    },
    [doc, setDoc, notify, setMode],
  );

  /** Select an element and make sure it can be seen: expand what hides it, pan to it. */
  const reveal = useCallback(
    (target: Selection) => {
      if (!doc) return;
      const edge = target.type === 'edge' ? doc.edges.find((item) => item.id === target.id) : undefined;
      const { doc: opened, expanded } = expandTo(doc, edge ? [edge.source, edge.target] : [target.id]);
      if (expanded.length > 0) {
        setDoc(opened);
        notify(`已展開「${expanded.map((region) => region.label || region.id).join('」「')}」以顯示目標。`);
      }
      setMode('select');
      setSelection(target);
      const rect = svgRef.current?.getBoundingClientRect();
      const box = selectionBox(backend.projectVisibleGraph(opened), target);
      if (rect && box) setViewport((view) => showBox(view, box, rect.width, rect.height));
    },
    [doc, setDoc, notify, setMode],
  );

  // Drags are tracked on window so they continue outside the canvas. (Pointer
  // capture would retarget the click/dblclick events that edges rely on.)
  useEffect(() => {
    const apply = (event: PointerEvent) => {
      const current = drag.current;
      if (!current) return;
      const dx = event.clientX - current.start.x;
      const dy = event.clientY - current.start.y;
      if (!current.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      current.moved = true;
      if (current.kind === 'pan') {
        setViewport({ ...current.view, x: current.view.x + dx, y: current.view.y + dy });
        return;
      }
      if (!draggingDocRef.current) {
        draggingDocRef.current = true;
        setIsDragging(true);
      }
      const moved = (point: Point) => ({
        x: point.x + dx / current.view.scale,
        y: point.y + dy / current.view.scale,
      });
      if (current.kind === 'node') {
        const to = moved(current.origin);
        setDoc(dragNode(current.doc, current.id, to.x, to.y));
      } else if (current.kind === 'region-circle') {
        const to = moved(current.origin);
        setDoc(backend.moveNode(current.doc, current.id, to.x, to.y));
      } else {
        const waypoints = replaceAt(current.waypoints, current.index, moved(current.waypoints[current.index]));
        setDoc(backend.updateEdgeWaypoints(current.doc, current.edgeId, waypoints));
      }
    };
    const finish = (event: PointerEvent) => {
      apply(event);
      const done = drag.current;
      if (done?.kind === 'pan' && !done.moved && done.clickedRegion) {
        setSelection({ type: 'region', id: done.clickedRegion });
      }
      drag.current = null;
      if (draggingDocRef.current) {
        draggingDocRef.current = false;
        setIsDragging(false);
      }
    };
    const abort = () => {
      drag.current = null;
      if (draggingDocRef.current) {
        draggingDocRef.current = false;
        setIsDragging(false);
      }
    };
    window.addEventListener('pointermove', apply);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', abort);
    return () => {
      window.removeEventListener('pointermove', apply);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', abort);
    };
  }, [setDoc]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isActive) return;
      // Keys typed into a form belong to the form.
      const target = event.target;
      if (
        target instanceof HTMLSelectElement ||
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (event.key === 'Escape') {
        reset();
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && mode === 'select' && selection) {
        event.preventDefault();
        if (selection.type === 'edge' && selection.waypoint !== null) {
          deleteWaypoint(selection.id, selection.waypoint);
        } else {
          // The circle standing for a collapsed region is selected as a node.
          const collapsed = selection.type === 'node' && doc?.regions.some((item) => item.id === selection.id);
          remove(collapsed ? 'region' : selection.type, selection.id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isActive, doc, mode, selection, deleteWaypoint, remove, reset]);

  // React registers wheel listeners as passive, which cannot stop page scroll/zoom.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = svg.getBoundingClientRect();
      const anchor = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      setMenu(null);
      setViewport((view) => zoomAt(view, anchor, Math.exp(-event.deltaY * 0.0015)));
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, []);

  const canvasPoint = (event: { clientX: number; clientY: number }): Point => {
    const rect = svgRef.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const dragStart = (event: { clientX: number; clientY: number }) => ({
    start: { x: event.clientX, y: event.clientY },
    view: viewport,
    moved: false,
  });

  /** First call picks the source of a new transition, the second the target. */
  const pickEndpoint = (id: string) => {
    if (!doc) return;
    if (!pendingSource) {
      setPendingSource(id);
      return;
    }
    const created = createTransition(doc, pendingSource, id);
    setDoc(created.doc);
    setSelection({ type: 'edge', id: created.id, waypoint: null });
    setMode('select');
  };

  const handlers: CanvasHandlers = {
    onBackgroundPointerDown(event) {
      if (event.button !== 0) return;
      setMenu(null);
      if (mode === 'add-state' && doc) {
        const at = screenToWorld(viewport, canvasPoint(event));
        try {
          const created = element === 'composite' ? createComposite(doc, at) : createVertex(doc, at, element, direction);
          setDoc(created.doc);
          setSelection({ type: element === 'composite' ? 'region' : 'node', id: created.id });
          setMode('select');
        } catch (error) {
          // Stay in "add" mode, so that another place can be clicked.
          notify(error instanceof Error ? error.message : String(error));
        }
        return;
      }
      setSelection(null);
      drag.current = { kind: 'pan', ...dragStart(event) };
    },

    onBackgroundContextMenu(event) {
      event.preventDefault();
      setMenu(null);
    },

    onRegionContextMenu(event, regionId) {
      event.preventDefault();
      event.stopPropagation();
      // A parallel region is not collapsed on its own: its composite state is.
      const region = doc?.regions.find((item) => item.id === regionId);
      const target = region?.role === 'orthogonal-region' ? (region.parentId ?? regionId) : regionId;
      setMenu({ ...canvasPoint(event), regionId: target, collapse: true });
    },

    onRegionPointerDown(event, regionId) {
      if (event.button !== 0) return;
      // When placing an element the click falls through to the canvas.
      if (mode === 'add-state') return;
      event.stopPropagation();
      setMenu(null);
      if (mode === 'add-transition') {
        // Transitions join states: a click in a parallel region means its composite state.
        const region = doc?.regions.find((item) => item.id === regionId);
        pickEndpoint(region?.role === 'orthogonal-region' ? (region.parentId ?? regionId) : regionId);
        return;
      }
      setSelection(null);
      drag.current = { kind: 'pan', clickedRegion: regionId, ...dragStart(event) };
    },

    onNodePointerDown(event, node) {
      if (event.button !== 0 || !doc) return;
      event.stopPropagation();
      setMenu(null);
      if (mode === 'add-state') return;
      if (mode === 'add-transition') {
        if (node.kind === 'collapsed-region') {
          notify('收合的區域不能當連線端點，請先展開。');
        } else {
          pickEndpoint(node.id);
        }
        return;
      }
      setSelection({ type: 'node', id: node.id });
      drag.current =
        node.kind === 'state'
          ? { kind: 'node', id: node.id, origin: { x: node.x, y: node.y }, doc, ...dragStart(event) }
          : {
              kind: 'region-circle',
              id: node.sourceRegionId ?? node.id,
              origin: { x: node.x, y: node.y },
              doc,
              ...dragStart(event),
            };
    },

    onNodeContextMenu(event, node) {
      event.preventDefault();
      event.stopPropagation();
      setMenu(
        node.kind === 'collapsed-region'
          ? { ...canvasPoint(event), regionId: node.sourceRegionId ?? node.id, collapse: false }
          : null,
      );
    },

    onEdgePointerDown(event, edge) {
      // In the "add" modes the click falls through to the canvas.
      if (event.button !== 0 || mode !== 'select') return;
      event.stopPropagation();
      setMenu(null);
      setSelection({ type: 'edge', id: edge.id, waypoint: null });
      if (edge.isRedirected) notify('這是收合後改接的連線，展開區域後才能編輯路徑。');
    },

    onEdgeDoubleClick(event, edge) {
      event.stopPropagation();
      const drawn = drawEdges(graph).find((item) => item.edge.id === edge.id);
      // Editing a redirected edge would overwrite the path Expand has to restore.
      if (!doc || !drawn || mode !== 'select' || edge.isRedirected) return;
      const point = screenToWorld(viewport, canvasPoint(event));
      const index = nearestSegmentIndex(drawn.points, point);
      setDoc(backend.updateEdgeWaypoints(doc, edge.id, insertAt(drawn.waypoints, index, point)));
      setSelection({ type: 'edge', id: edge.id, waypoint: index });
    },

    onWaypointPointerDown(event, edge, waypoints, index) {
      if (event.button !== 0 || !doc) return;
      event.stopPropagation();
      setMenu(null);
      setSelection({ type: 'edge', id: edge.id, waypoint: index });
      drag.current = { kind: 'waypoint', edgeId: edge.id, index, waypoints, doc, ...dragStart(event) };
    },

    onWaypointContextMenu(event, edge, index) {
      event.preventDefault();
      event.stopPropagation();
      deleteWaypoint(edge.id, index);
    },
  };

  const toggleCollapse = (regionId: string, collapsed: boolean) => {
    if (!doc) return;
    setDoc(backend.toggleRegionCollapse(doc, regionId, collapsed));
    setSelection(null);
    setMode('select');
  };

  const runMenuAction = () => {
    if (menu) toggleCollapse(menu.regionId, menu.collapse);
  };

  return {
    svgRef,
    graph,
    viewport,
    isDragging,
    mode,
    setMode,
    element,
    setElement,
    pendingSource,
    selection,
    setSelection,
    menu,
    toggleCollapse,
    runMenuAction,
    remove,
    reveal,
    handlers,
    fitToView,
    reset,
  };
}
