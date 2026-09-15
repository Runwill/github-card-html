// Query-only motion telemetry. Enable with ?motionAudit=1; otherwise this module is inert.
(() => {
  let enabled = false;
  let mode = '';
  try { mode = new URL(location.href).searchParams.get('motionAudit') || ''; } catch (_) {}
  enabled = mode === '1' || mode === 'auto';
  if (!enabled || window.MotionAudit) return;

  const perf = window.performance;
  const now = () => perf.now();
  const round = value => Number(Number(value || 0).toFixed(3));
  const percentile = (values, ratio) => {
    if (!values.length) return 0;
    const sorted = values.slice().sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * ratio))];
  };
  const targetName = target => {
    const el = target instanceof Element ? target.closest('[data-tabs-target],button,a,input,select,textarea,[role="button"],[role="tab"],.token-card,.panel-enter-target') : null;
    if (!el) return 'page';
    if (el.dataset.tabsTarget) return `tab:${el.dataset.tabsTarget}`;
    if (el.id) return `#${el.id}`;
    const role = el.getAttribute('role');
    const classes = Array.from(el.classList || []).slice(0, 2).join('.');
    return `${el.tagName.toLowerCase()}${role ? `[role=${role}]` : ''}${classes ? `.${classes}` : ''}`;
  };

  const report = {
    schema: 'card-html.motion-audit.v1',
    startedAt: new Date().toISOString(),
    page: location.pathname,
    viewport: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
    environment: {
      visibility: document.visibilityState,
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      userAgent: navigator.userAgent
    },
    scenarios: []
  };
  const records = { longTasks: [], longFrames: [], layoutShifts: [], motionEvents: [] };
  let output;
  let active;
  let previousFrame;

  function publish() {
    if (!output) {
      output = document.createElement('script');
      output.id = 'motion-audit-report';
      output.type = 'application/json';
      (document.head || document.documentElement).appendChild(output);
    }
    output.textContent = JSON.stringify({ ...report, active: active ? { label: active.label, startedAt: round(active.start) } : null });
  }

  function summarize(current, end) {
    const motion = records.motionEvents.filter(entry => entry.time >= current.start && entry.time <= end);
    const lastMotionEnd = motion.filter(entry => /end$|cancel$/.test(entry.type)).reduce((latest, entry) => Math.max(latest, entry.time), 0);
    const analysisEnd = lastMotionEnd ? Math.min(end, lastMotionEnd + 120) : end;
    const deltas = current.frames.filter(frame => frame.time <= analysisEnd).map(frame => frame.delta).filter(value => value > 0 && value < 10000);
    const nominal = percentile(deltas.filter(value => value <= percentile(deltas, .6) * 1.15), .5) || percentile(deltas, .2) || 16.667;
    const slowThreshold = nominal * 1.5;
    const severeThreshold = nominal * 2.5;
    const droppedFrames = deltas.reduce((sum, value) => sum + Math.max(0, Math.round(value / nominal) - 1), 0);
    const within = entries => entries.filter(entry => entry.startTime >= current.start && entry.startTime <= analysisEnd);
    const uniqueMotion = Array.from(new Set(motion.map(entry => `${entry.type}:${entry.name}`))).slice(0, 24);
    const worstFrames = deltas.slice().sort((a, b) => b - a).slice(0, 8).map(round);
    const p95 = percentile(deltas, .95);
    const slowFrames = deltas.filter(value => value > slowThreshold).length;
    const severeFrames = deltas.filter(value => value > severeThreshold).length;
    const sampleThrottled = nominal >= 100 || deltas.filter(value => value >= 1000).length > 1;
    return {
      id: current.id,
      label: current.label,
      durationMs: round(end - current.start),
      analysisWindowMs: round(analysisEnd - current.start),
      frameCount: deltas.length,
      nominalFrameMs: round(nominal),
      estimatedHz: nominal ? Math.round(1000 / nominal) : 0,
      p50FrameMs: round(percentile(deltas, .5)),
      p95FrameMs: round(p95),
      p99FrameMs: round(percentile(deltas, .99)),
      maxFrameMs: round(Math.max(0, ...deltas)),
      slowFrames,
      severeFrames,
      oneSecondGaps: deltas.filter(value => value >= 1000).length,
      sampleQuality: sampleThrottled ? 'throttled' : 'valid',
      droppedFrames,
      slowFrameRatio: deltas.length ? round(slowFrames / deltas.length) : 0,
      worstFramesMs: worstFrames,
      longTasks: within(records.longTasks),
      longAnimationFrames: within(records.longFrames),
      layoutShifts: within(records.layoutShifts),
      motionEvents: uniqueMotion,
      rating: sampleThrottled ? 'invalid'
        : p95 > nominal * 1.8 || severeFrames > Math.max(2, deltas.length * .03) ? 'poor'
          : severeFrames || slowFrames > Math.max(2, deltas.length * .03) ? 'needs-attention' : 'smooth'
    };
  }

  function finish(reason = 'complete') {
    if (!active) return null;
    const end = now();
    const result = { ...summarize(active, end), reason };
    report.scenarios.push(result);
    active = null;
    publish();
    return result;
  }

  function start(label, durationMs = 1600) {
    if (active) finish('superseded');
    active = {
      id: report.scenarios.length + 1,
      label: String(label || 'manual'),
      start: now(),
      endAt: now() + Math.max(300, Number(durationMs) || 1600),
      frames: []
    };
    publish();
    return active.id;
  }

  function frame(timestamp) {
    if (active && previousFrame != null && timestamp >= active.start) active.frames.push({ time: timestamp, delta: timestamp - previousFrame });
    previousFrame = timestamp;
    if (active && timestamp >= active.endAt) finish();
    requestAnimationFrame(frame);
  }

  const sleep = duration => new Promise(resolve => setTimeout(resolve, duration));
  async function runAll() {
    if (report.autoRun?.status === 'running') return;
    report.autoRun = { status: 'running', startedAt: new Date().toISOString(), pages: [] };
    publish();
    try {
      if (window.partialsReady?.then) await window.partialsReady;
      await sleep(4500);
      const links = Array.from(document.querySelectorAll('#main-tabs a[data-tabs-target^="panel_"]'))
        .filter(link => getComputedStyle(link).display !== 'none' && getComputedStyle(link.closest('.tabs-title') || link).display !== 'none');
      for (const link of links) {
        const page = (link.textContent || link.dataset.tabsTarget || '').trim();
        link.click();
        await sleep(3400);
        report.autoRun.pages.push(page);
        if (link.dataset.tabsTarget === 'panel_term') {
          const toggle = document.querySelector('#panel_term .collapsible__toggle');
          if (toggle) { toggle.click(); await sleep(1500); toggle.click(); await sleep(1800); }
        } else if (link.dataset.tabsTarget === 'panel_skill' || link.dataset.tabsTarget === 'panel_character') {
          const search = document.querySelector('#search-input');
          if (search) { search.focus(); await sleep(1000); search.blur(); await sleep(1000); }
        } else if (link.dataset.tabsTarget === 'panel_draft') {
          const relations = document.getElementById('draft-view-relations-tab');
          const editor = document.getElementById('draft-view-editor-tab');
          if (relations && editor) { relations.click(); await sleep(2200); editor.click(); await sleep(2200); }
        } else if (link.dataset.tabsTarget === 'panel_game') {
          const online = document.getElementById('btn-show-online');
          const setup = document.getElementById('btn-show-setup');
          if (online && setup) { online.click(); await sleep(2200); setup.click(); await sleep(2200); }
        }
      }
      report.autoRun.status = 'complete';
      report.autoRun.finishedAt = new Date().toISOString();
    } catch (error) {
      report.autoRun.status = 'failed';
      report.autoRun.error = String(error?.message || error);
    }
    publish();
  }

  const supported = window.PerformanceObserver?.supportedEntryTypes || [];
  const observe = (type, target, map) => {
    if (!supported.includes(type)) return;
    try {
      new PerformanceObserver(list => target.push(...list.getEntries().map(map))).observe({ type, buffered: false });
    } catch (_) {}
  };
  observe('longtask', records.longTasks, entry => ({ startTime: round(entry.startTime), duration: round(entry.duration) }));
  observe('long-animation-frame', records.longFrames, entry => ({ startTime: round(entry.startTime), duration: round(entry.duration), blockingDuration: round(entry.blockingDuration) }));
  observe('layout-shift', records.layoutShifts, entry => ({ startTime: round(entry.startTime), value: round(entry.value), hadRecentInput: entry.hadRecentInput }));

  ['animationstart', 'animationend', 'animationcancel', 'transitionrun', 'transitionend', 'transitioncancel'].forEach(type => {
    document.addEventListener(type, event => {
      records.motionEvents.push({
        time: now(),
        type,
        name: event.animationName || event.propertyName || 'unknown',
        target: targetName(event.target)
      });
    }, true);
  });

  document.addEventListener('click', event => {
    const name = targetName(event.target);
    start(`click:${name}`, name.startsWith('tab:') ? 3000 : 1800);
  }, true);
  document.addEventListener('focusin', event => start(`focus:${targetName(event.target)}`, 1000), true);
  document.addEventListener('input', event => start(`input:${targetName(event.target)}`, 1200), true);
  document.addEventListener('change', event => start(`change:${targetName(event.target)}`, 1400), true);
  document.addEventListener('mouseover', event => {
    const target = event.target instanceof Element ? event.target.closest('button,a,input,[role="button"],[role="tab"],.token-card,.panel-enter-target') : null;
    if (!target || (event.relatedTarget instanceof Node && target.contains(event.relatedTarget))) return;
    start(`hover:${targetName(target)}`, 900);
  }, true);
  document.addEventListener('wheel', event => start(`wheel:${targetName(event.target)}`, 1800), { capture: true, passive: true });
  window.addEventListener('resize', () => {
    report.viewport = { width: innerWidth, height: innerHeight, dpr: devicePixelRatio };
    start('viewport:resize', 1200);
  });

  window.MotionAudit = Object.freeze({
    start,
    stop: finish,
    runAll,
    report: () => JSON.parse(JSON.stringify(report)),
    clear: () => { report.scenarios.length = 0; publish(); }
  });
  publish();
  requestAnimationFrame(frame);
  start('page-load', 4200);
  if (mode === 'auto') addEventListener('load', () => runAll(), { once: true });
})();
