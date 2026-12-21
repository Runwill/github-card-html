/*
 * jade-workbench / wb-dial.js → outline + ring pose maths.
 * The outline (parts › groups › sections) feeds the contents view, the running head and search paths.
 * solvePose turns a screen-space ring state (centre px, outer radius px, tilt, depth, roll) into the
 * renderer's model [tx, ty, tz, rx, ry, rz, s]; poseToState goes the other way (jade-login's last pose).
 */
(function (global) {
  "use strict";
  var WB = global.WB;
  var M = WB.M;
  var OUTER = 1.83;
  var CSS_SCALE = 1.02;
  WB.NUMERALS = ["壹", "贰", "叁", "肆", "伍", "陆", "柒", "捌", "玖", "拾"];

  /* ---------- outline → items: level 1 part, 2 group, 3+ section ---------- */
  WB.buildItems = function (outline) {
    var d = -1, g = -1, cur = -1;
    WB.items = outline.map(function (it, i) {
      if (it.level === 1) { d += 1; cur = -1; }
      if (it.level === 2) { g += 1; cur = g; }
      return { i: i, level: it.level, text: it.text, el: it.el || null, domain: d, group: cur, y: null };
    });
    WB.domains = WB.items.filter(function (it) { return it.level === 1; });
    WB.groups = WB.items.filter(function (it) { return it.level === 2; });
    WB.groups.forEach(function (gr, k) {
      gr.gi = k;
      gr.children = WB.items.filter(function (it) { return it.level >= 3 && it.group === k; });
    });
  };

  /* heading positions (document px); headings inside collapsed folds sit at their outermost fold */
  WB.measure = function () {
    var sy = global.scrollY;
    WB.track = [];
    (WB.items || []).forEach(function (it) {
      if (!it.el || !it.el.isConnected) { it.y = null; return; }
      var top = null;
      for (var f = it.el.closest(".fold.is-collapsed"); f; f = f.parentElement.closest(".fold.is-collapsed")) top = f;
      it.y = (top || it.el).getBoundingClientRect().top + sy;
      WB.track.push(it);
    });
  };
  /* the last heading above document y (for the running head) */
  WB.itemAt = function (y) {
    var tr = WB.track, lo = 0, hi = tr ? tr.length - 1 : -1;
    if (hi < 0 || y < tr[0].y) return tr && tr.length ? tr[0] : null;
    while (lo < hi) { var mid = (lo + hi + 1) >> 1; if (tr[mid].y <= y) lo = mid; else hi = mid - 1; }
    return tr[lo];
  };

  /* ---------- pose solver ---------- */
  function mul(A, B) {
    var C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++) C[i][j] = A[i][0] * B[0][j] + A[i][1] * B[1][j] + A[i][2] * B[2][j];
    return C;
  }
  function rotX(a) { var c = Math.cos(a), s = Math.sin(a); return [[1, 0, 0], [0, c, s], [0, -s, c]]; }
  function rotY(a) { var c = Math.cos(a), s = Math.sin(a); return [[c, 0, -s], [0, 1, 0], [s, 0, c]]; }
  function rotZ(a) { var c = Math.cos(a), s = Math.sin(a); return [[c, s, 0], [-s, c, 0], [0, 0, 1]]; }
  /* the ring rolls about its own normal inside a fixed tilt; re-expressed as the shader's Euler triple */
  function euler(rx, ry, spin) {
    var D = mul(mul(rotY(ry), rotX(rx)), rotZ(spin));
    return [Math.atan2(-D[2][1], D[2][2]), Math.asin(M.clamp(D[2][0], -1, 1)), Math.atan2(-D[1][0], D[0][0])];
  }
  WB.solvePose = function (st, m) {
    var W = m.width, H = m.height;
    var bx = W / 2 + (st.x - W / 2) / CSS_SCALE, by = H / 2 + (st.y - H / 2) / CSS_SCALE;
    var k = m.focal / (m.cameraZ - st.tz) * H / 2;
    var s = st.R / (OUTER * k * m.responsiveScale * CSS_SCALE);
    var e = euler(st.rx, st.ry || 0, st.rz || 0);
    return [(bx - W / 2) / k, (H / 2 - by) / k, st.tz, e[0], e[1], e[2], s];
  };
  /* exact inverse of solvePose: find (rx, ry, spin) whose euler() is the model's angles by Newton's method
     (numeric 3×3 Jacobian). Tilts are small, so seeding with the model's own angles converges in a few steps
     and a handed-off pose redraws to the same pixels. */
  function wrap(x) { return Math.atan2(Math.sin(x), Math.cos(x)); }
  function solve3(J, r) {
    var a = J.map(function (row, i) { return row.concat([r[i]]); });
    for (var i = 0; i < 3; i++) {
      var p = i;
      for (var j = i + 1; j < 3; j++) if (Math.abs(a[j][i]) > Math.abs(a[p][i])) p = j;
      var t = a[i]; a[i] = a[p]; a[p] = t;
      if (Math.abs(a[i][i]) < 1e-12) return null;
      for (j = i + 1; j < 3; j++) { var f = a[j][i] / a[i][i]; for (var k = i; k < 4; k++) a[j][k] -= f * a[i][k]; }
    }
    var x = [0, 0, 0];
    for (i = 2; i >= 0; i--) { var s = a[i][3]; for (j = i + 1; j < 3; j++) s -= a[i][j] * x[j]; x[i] = s / a[i][i]; }
    return x;
  }
  function invertEuler(goal) {
    var v = goal.slice(), h = 1e-6;
    for (var it = 0; it < 20; it++) {
      var e = euler(v[0], v[1], v[2]), r = [0, 1, 2].map(function (i) { return wrap(goal[i] - e[i]); });
      if (Math.max(Math.abs(r[0]), Math.abs(r[1]), Math.abs(r[2])) < 1e-12) break;
      var J = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      for (var j = 0; j < 3; j++) {
        var w = v.slice(); w[j] += h;
        var ej = euler(w[0], w[1], w[2]);
        for (var i = 0; i < 3; i++) J[i][j] = wrap(ej[i] - e[i]) / h;
      }
      var d = solve3(J, r);
      if (!d) break;
      for (j = 0; j < 3; j++) v[j] += d[j];
    }
    return v;
  }
  WB.poseToState = function (model, m) {
    var W = m.width, H = m.height, k = m.focal / (m.cameraZ - model[2]) * H / 2;
    var a = invertEuler([model[3], model[4], model[5]]);
    return {
      x: W / 2 + model[0] * k * CSS_SCALE, y: H / 2 - model[1] * k * CSS_SCALE,
      R: model[6] * OUTER * k * m.responsiveScale * CSS_SCALE, tz: model[2], rx: a[0], ry: a[1], rz: a[2]
    };
  };
  WB.metrics = function () {
    if (WB.renderer) return WB.renderer.metrics();
    var w = global.innerWidth, h = global.innerHeight, wide = h >= 600 ? M.clamp((w / Math.max(h, 1) - 1.35) / 0.7, 0, 1) : 0;
    return { width: w, height: h, focal: 1.92, cameraZ: 8, responsiveScale: M.mix(1, 1.3, M.smooth(wide)) };
  };
})(window);
