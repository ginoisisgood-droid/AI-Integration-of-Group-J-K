import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ACTIVITY_SCRIPT_ORDER } from '../../src/activity/loadActivityEngine';
import { App } from '../../src/App';
import { computeInitialLayout } from '../../src/sequence/layout/layoutEngine.js';
import { renderModelToSvgString } from '../../src/sequence/renderer/sequenceSvgRenderer.js';
import { BUILTIN_DEMOS } from '../../src/sequence/shared/demos.js';

describe('Stage 2 Unified Behavioral Diagram Application', () => {
  it('renders unified app shell with State Machine, Sequence, and Activity workspaces', () => {
    const html = renderToStaticMarkup(<App />);
    expect(html).toContain('UML Behavioral Diagram Studio');
    expect(html).toContain('State Machine Diagram');
    expect(html).toContain('Sequence Diagram');
    expect(html).toContain('Activity Diagram');
    expect(html).toContain('sequence-workspace');
    expect(html).toContain('activity-workspace');
  });

  it('integrates the Sequence Diagram auto-layout and UML 2.5.1 SVG renderer inside the unified app', () => {
    const showcase = BUILTIN_DEMOS.find((d) => d.id === 'uml-25-showcase');
    expect(showcase).toBeDefined();

    const layout = computeInitialLayout(showcase!.raw);
    expect(layout.layoutMeta?.cost?.unwantedLifelines).toBe(0);

    const svg = renderModelToSvgString(layout);
    expect(svg).toContain('class="sd-frame"');
    expect(svg).toContain('data-message-type="synchronous"');
    expect(svg).toContain('data-message-type="asynchronous"');
    expect(svg).toContain('data-message-type="reply"');
    expect(svg).toContain('data-message-type="self"');
    expect(svg).toContain('data-message-type="create"');
    expect(svg).toContain('data-message-type="destroy"');
    expect(svg).toContain('data-message-type="found"');
    expect(svg).toContain('data-message-type="lost"');
    expect(svg).toContain('FlushAuditMetrics');
  });

  it('registers all Activity Diagram engine scripts in dependency order', () => {
    expect(ACTIVITY_SCRIPT_ORDER[0]).toBe('activity-lib/pad/text.js');
    expect(ACTIVITY_SCRIPT_ORDER[ACTIVITY_SCRIPT_ORDER.length - 1]).toBe('activity-lib/editor.js');
    expect(ACTIVITY_SCRIPT_ORDER).toContain('activity-lib/layout-engine.js');
    expect(ACTIVITY_SCRIPT_ORDER).toContain('activity-lib/uml-bridge.js');
    expect(ACTIVITY_SCRIPT_ORDER).toContain('activity-lib/model.js');
  });
});
