    // 入场动画系统
    // CSS 只管 .panel-enter-target 一个选择器
    // JS 自动发现标准内容标签（h1/h2/h3/.indent/padding）并标记，也支持手动加 class

    const TARGET = '.panel-enter-target';
    const AUTO_TAGS = 'h1, h2, h3, .indent, padding:not(.panel-enter-skip)';
    const AUTO_MARK = 'data-panel-enter-auto';
    const LONG_READING_PANEL_ID = 'panel_term';
    const activeAnimationHandlers = new WeakMap();
    const hasStartupTokenLocator = (() => {
        try {
            return new URLSearchParams(window.location.search).has('tokenLocator');
        } catch (_) {
            return false;
        }
    })();
    let startupAnimationHandled = false;

    function panels() {
        return document.querySelectorAll('.tabs-panel');
    }

    function resetAutoTargets(panel) {
        panel.querySelectorAll(`[${AUTO_MARK}]`).forEach(el => {
            unbindAnimationLifecycle(el);
            el.classList.remove('panel-enter-target', 'animate-in', 'animate-done', 'visible');
            el.removeAttribute(AUTO_MARK);
        });
    }

    function longReadingCandidates(panel, focusTarget) {
        const nodes = Array.from(panel.querySelectorAll(AUTO_TAGS));
        if (!nodes.length) return nodes;

        // 先连续读取全部几何，再统一写 class，避免逐目标读写交替触发同步布局。
        const viewportHeight = Math.max(1, window.innerHeight || document.documentElement.clientHeight || 1);
        const focusRect = focusTarget?.getBoundingClientRect?.();
        const center = focusRect ? focusRect.top + focusRect.height / 2 : viewportHeight / 2;
        const bandTop = focusRect ? center - viewportHeight * 0.75 : -viewportHeight * 0.25;
        const bandBottom = focusRect ? center + viewportHeight * 0.75 : viewportHeight * 1.25;
        const measured = nodes.map(el => ({ el, rect: el.getBoundingClientRect() }));
        const selected = new Set(measured
            .filter(({ rect }) => rect.bottom >= bandTop && rect.top <= bandBottom)
            .map(({ el }) => el));

        // 词元定位的目标及其语义祖先必须参加本轮动画，即使滚动前位于视口外。
        if (focusTarget instanceof Element && panel.contains(focusTarget)) {
            nodes.forEach(el => {
                if (el === focusTarget || el.contains(focusTarget)) selected.add(el);
            });
            const nearest = focusTarget.closest(AUTO_TAGS);
            if (nearest && panel.contains(nearest)) selected.add(nearest);
        }
        return Array.from(selected);
    }

    function autoTag(panel, focusTarget) {
        const nodes = panel.id === LONG_READING_PANEL_ID
            ? longReadingCandidates(panel, focusTarget)
            : Array.from(panel.querySelectorAll(AUTO_TAGS));
        resetAutoTargets(panel);
        nodes.forEach(el => {
            if (el.classList.contains('panel-enter-target')) return;
            el.classList.add('panel-enter-target');
            el.setAttribute(AUTO_MARK, '');
        });
    }

    function unbindAnimationLifecycle(el) {
        const handler = activeAnimationHandlers.get(el);
        if (!handler) return;
        el.removeEventListener('animationend', handler);
        el.removeEventListener('animationcancel', handler);
        activeAnimationHandlers.delete(el);
    }

    function markAnimationDone(el, preserveEndFrame = false) {
        unbindAnimationLifecycle(el);
        if (!preserveEndFrame) el.classList.remove('animate-in');
        el.classList.add('animate-done');
    }

    function assignIndexes(panel, options = {}) {
        autoTag(panel, options.focusTarget);
        const all = Array.from(panel.querySelectorAll(TARGET));
        // 顶层 = 祖先链上没有"手动标记的容器"
        // 手动容器（div/section/header 等）的子元素跳过，整体入场
        // 自动标记的内容标签（h1/h2/h3/.indent/padding）不阻断子元素编号
        const topLevel = all.filter(el => {
            let p = el.parentElement;
            while (p && p !== panel) {
                if (p.matches(TARGET) && !p.matches(AUTO_TAGS)) return false;
                p = p.parentElement;
            }
            return true;
        });
        // 只给手动标记的容器设 --index（自动标记元素由 CSS 按类型设 --index）
        let manualIndex = 0;
        topLevel.forEach(el => {
            if (!el.matches(AUTO_TAGS)) {
                el.style.setProperty('--index', manualIndex++);
            }
        });
        // 嵌套元素立即标记完成，跟随父容器一起入场
        const topLevelSet = new Set(topLevel);
        all.filter(el => !topLevelSet.has(el)).forEach(el => markAnimationDone(el));
        // padding 直接包裹手动容器时立即显示，避免子元素动画被父容器 opacity:0 遮挡
        all.filter(el => el.tagName === 'PADDING')
           .filter(el => Array.from(el.children).some(c => c.matches(TARGET) && !c.matches(AUTO_TAGS)))
           .forEach(el => markAnimationDone(el));
        return topLevel.filter(el => !el.classList.contains('animate-done'));
    }

    function startAnimations(panel, targets) {
        (targets || Array.from(panel.querySelectorAll(TARGET))).forEach(el => {
            if (el.classList.contains('animate-done')) return;
            if (el.hidden || el.closest('[hidden], .hidden')) {
                markAnimationDone(el);
                return;
            }
            el.classList.add('animate-in');
            unbindAnimationLifecycle(el);
            const handler = e => {
                if (e.target !== el) return;
                // 正常结束后继续由 fill-mode 提供同一终帧，不改写可见节点状态；
                // 浏览器会随活动动画结束自动释放合成层，避免完成 class 触发重绘。
                if (e.type === 'animationend') unbindAnimationLifecycle(el);
                else markAnimationDone(el);
            };
            activeAnimationHandlers.set(el, handler);
            el.addEventListener('animationend', handler);
            el.addEventListener('animationcancel', handler);
        });
    }

    function finishAnimations(panel) {
        panel.querySelectorAll(TARGET).forEach(el => {
            el.classList.remove('visible');
            markAnimationDone(el);
        });
    }

    function replayAnimations(panel, options = {}) {
        if (!panel) return;
        const manualTargets = Array.from(panel.querySelectorAll(`${TARGET}:not([${AUTO_MARK}])`));
        resetAutoTargets(panel);
        manualTargets.forEach(el => {
            unbindAnimationLifecycle(el);
            el.classList.remove('animate-in', 'animate-done', 'visible');
        });
        void panel.offsetWidth;

        const targets = assignIndexes(panel, options);
        startAnimations(panel, targets);
    }

    function replayForNavigation(panel, focusTarget) {
        if (!panel || !focusTarget) return;
        replayAnimations(panel, { focusTarget });
    }

    function listenTabSwitch() {
        const hook = () => {
            document.querySelectorAll('#main-tabs a[data-tabs-target^="panel_"]').forEach(link => {
                link.addEventListener('click', () => {
                    const panel = document.getElementById(link.dataset.tabsTarget || '');
                    if (panel && !panel.classList.contains('is-active')) {
                        const currentPanel = document.querySelector('.tabs-panel.is-active');
                        if (currentPanel && currentPanel !== panel) finishAnimations(currentPanel);
                        const skipReplay = !!window.__scrollActionActive;
                        if (skipReplay) return;
                        requestAnimationFrame(() => {
                            if (!panel.classList.contains('is-active')) finishAnimations(panel);
                            else replayAnimations(panel);
                        });
                    }
                }, { capture: true, passive: true });
            });
        };
        if (window.partialsReady?.then) {
            window.partialsReady.then(hook).catch(hook);
        } else {
            hook();
        }
    }

    function startAll() {
        if (hasStartupTokenLocator && !startupAnimationHandled) {
            panels().forEach(finishAnimations);
            startupAnimationHandled = true;
            return;
        }
        startupAnimationHandled = true;
        panels().forEach(p => {
            if (p.classList.contains('is-active')) replayAnimations(p);
            else finishAnimations(p);
        });
    }

    function init() {
        window.textAnimationController = { replayAnimations, replayForNavigation, startAnimations: startAll, replay: replayAnimations, finishAnimations };
        panels().forEach(assignIndexes);
        document.body.classList.add('loaded');
        listenTabSwitch();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
        init();
    }
