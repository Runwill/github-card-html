    // 入场动画系统
    // CSS 只管 .panel-enter-target 一个选择器
    // JS 自动发现标准内容标签（h1/h2/h3/.indent/padding）并标记，也支持手动加 class

    const TARGET = '.panel-enter-target';
    const AUTO_TAGS = 'h1, h2, h3, .indent, padding:not(.panel-enter-skip)';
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

    function autoTag(panel) {
        panel.querySelectorAll(AUTO_TAGS).forEach(el => {
            if (!el.classList.contains('panel-enter-target')) el.classList.add('panel-enter-target');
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

    function assignIndexes(panel) {
        autoTag(panel);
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
        all.filter(el => !topLevel.includes(el)).forEach(el => markAnimationDone(el));
        // padding 直接包裹手动容器时立即显示，避免子元素动画被父容器 opacity:0 遮挡
        all.filter(el => el.tagName === 'PADDING')
           .filter(el => Array.from(el.children).some(c => c.matches(TARGET) && !c.matches(AUTO_TAGS)))
           .forEach(el => markAnimationDone(el));
    }

    function startAnimations(panel) {
        panel.querySelectorAll(TARGET).forEach(el => {
            if (el.classList.contains('animate-done')) return;
            if (el.offsetWidth === 0 && el.offsetHeight === 0) {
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
        assignIndexes(panel);
        panel.querySelectorAll(TARGET).forEach(el => {
            el.classList.remove('visible');
            markAnimationDone(el);
        });
    }

    function replayAnimations(panel) {
        if (!panel) return;
        const targets = panel.querySelectorAll(TARGET);
        if (!targets.length) return;

        targets.forEach(el => {
            unbindAnimationLifecycle(el);
            el.classList.remove('animate-in', 'animate-done', 'visible');
        });
        void panel.offsetWidth;

        assignIndexes(panel);
        startAnimations(panel);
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
                        requestAnimationFrame(() => {
                            if (skipReplay || !panel.classList.contains('is-active')) finishAnimations(panel);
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
        panels().forEach(p => { assignIndexes(p); startAnimations(p); });
    }

    function init() {
        window.textAnimationController = { replayAnimations, startAnimations: startAll, replay: replayAnimations, finishAnimations };
        panels().forEach(assignIndexes);
        document.body.classList.add('loaded');
        listenTabSwitch();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
        init();
    }
