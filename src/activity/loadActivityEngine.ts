/**
 * Loads Q&T's Activity Diagram library scripts (PrettyAD + ActivityLayout + ActivityModel
 * + ActivityEditor) sequentially once per page session.
 */

export interface ActivityEditorInstance {
  render(): void;
  fit(): void;
  save(): Promise<void>;
  exportSVGText(): string;
  destroy(): void;
}

declare global {
  interface Window {
    mountActivityEditor?: (
      rootEl: HTMLElement,
      options?: { isActive?: () => boolean },
    ) => ActivityEditorInstance;
  }
}

export const ACTIVITY_SCRIPT_ORDER = [
  'activity-lib/pad/text.js',
  'activity-lib/pad/parser.js',
  'activity-lib/pad/symbols.js',
  'activity-lib/pad/model.js',
  'activity-lib/pad/geometry.js',
  'activity-lib/pad/builder.js',
  'activity-lib/pad/layout.js',
  'activity-lib/pad/renderer.js',
  'activity-lib/pad/api.js',
  'activity-lib/pad/examples.js',
  'activity-lib/layout-engine.js',
  'activity-lib/uml-bridge.js',
  'activity-lib/model.js',
  'activity-lib/samples.js',
  'activity-lib/storage.js',
  'activity-lib/editor.js',
];

let loadPromise: Promise<void> | null = null;

function loadSingleScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-activity-src="${src}"]`);
    if (existing) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = false;
    script.dataset.activitySrc = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });
}

export function loadActivityEngine(): Promise<void> {
  if (typeof window !== 'undefined' && typeof window.mountActivityEditor === 'function') {
    return Promise.resolve();
  }
  if (!loadPromise) {
    const base = import.meta.env.BASE_URL || '/';
    loadPromise = ACTIVITY_SCRIPT_ORDER.reduce<Promise<void>>(
      (chain, relPath) => chain.then(() => loadSingleScript(`${base}${relPath}`)),
      Promise.resolve(),
    ).catch((err) => {
      loadPromise = null;
      throw err;
    });
  }
  return loadPromise;
}
