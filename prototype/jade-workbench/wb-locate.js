/*
 * jade-workbench / wb-locate.js
 * 目录: the outline as a tree — part headings, their groups with section counts. The ring sits in the
 * middle and names the contents in its hole; 壹·程序 stands left of it, 贰·流程 and 叁·对象 right.
 * Clicking a group (or Enter) goes back to reading at that heading.
 */
(function (global) {
  "use strict";
  var WB = global.WB;
  var pane = WB.panes.locate;
  var cols = WB.$$("[data-locate-col]", pane);
  var title = pane.querySelector("[data-locate-title]");
  var state = { built: false, rows: [], buttons: [] };
  WB.invalidateLocate = function () { state.built = false; };

  function build() {
    cols.forEach(function (c) { c.textContent = ""; });
    state.rows = [title]; state.buttons = [];
    WB.domains.forEach(function (d, di) {
      var col = cols[di === 0 ? 0 : 1];
      var head = WB.make("li", "locate-domain");
      head.dataset.row = "";
      head.appendChild(WB.make("span", "locate-num", WB.NUMERALS[di] || String(di + 1)));
      head.appendChild(WB.make("span", "locate-name", d.text));
      col.appendChild(head);
      state.rows.push(head);
      WB.groups.filter(function (g) { return g.domain === di; }).forEach(function (g) {
        var li = WB.make("li", "locate-group");
        li.dataset.row = "";
        var b = WB.make("button", "locate-btn");
        b.type = "button";
        b.dataset.group = String(g.gi);
        b.appendChild(WB.make("span", "locate-text", g.text));
        /* a group without sub-sections is itself one entry: no "0" next to it */
        if (g.children.length) b.appendChild(WB.make("span", "locate-count", String(g.children.length)));
        b.setAttribute("aria-label", d.text + " · " + g.text + (g.children.length ? "，" + g.children.length + " 小节" : ""));
        li.appendChild(b);
        col.appendChild(li);
        state.rows.push(li);
        state.buttons[g.gi] = b;
      });
    });
    WB.setText(title.querySelector("[data-locate-meta]"), WB.domains.length + " 部 · " + WB.groups.length + " 组 · " + WB.items.filter(function (it) { return it.level >= 3; }).length + " 小节");
    state.built = true;
  }
  /* the group the reader was in gets the focus mark, so the tree opens where you are */
  function currentGroup() {
    var it = WB.itemAt ? WB.itemAt(global.scrollY + WB.readLine()) : null;
    var g = WB.groupOf(it);
    return g ? g.gi : 0;
  }
  WB.builders.locate = function () {
    if (!state.built) build();
    var gi = currentGroup();
    state.buttons.forEach(function (b, k) { b.classList.toggle("is-here", k === gi); });
    return state.rows;
  };
  WB.gateHooks.locate = function () { WB.focusSoon(state.buttons[currentGroup()]); };

  function open(gi) {
    var g = WB.groups[gi];
    if (g && g.el) WB.jumpTo(g.el, { flash: g.el });
  }
  pane.addEventListener("click", function (e) {
    var b = e.target.closest(".locate-btn");
    if (b) open(Number(b.dataset.group));
  });
  WB.keys.locate = function (e) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return false;
    e.preventDefault();
    var cur = state.buttons.indexOf(document.activeElement);
    var b = state.buttons[Math.max(0, Math.min(state.buttons.length - 1, (cur < 0 ? 0 : cur) + (e.key === "ArrowDown" ? 1 : -1)))];
    if (b) b.focus();
    return true;
  };
})(window);
