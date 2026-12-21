/*
 * jade-workbench / wb-read.js
 * 阅读: the document is the page. One centred column, the native scroll, and a running head that names
 * the part › group under the reading line. No progress, no counters: people come here to look one thing up.
 */
(function (global) {
  "use strict";
  var WB = global.WB;
  var doc = document.getElementById("doc");
  var headPart = document.querySelector("[data-head-part]");
  var headGroup = document.querySelector("[data-head-group]");
  var lastKey = null;

  /* the running head and the text come in together, after the ring has (mostly) arrived */
  var head = document.querySelector(".running-head");
  WB.builders.read = function () { return [head, doc]; };

  /* the running head swaps text when a heading crosses the reading line: plain, no animation */
  WB.updateHead = function () {
    if (WB.view !== "read" && WB.view !== "edit") return;
    var it = WB.itemAt(global.scrollY + WB.readLine());
    var d = it ? WB.domains[it.domain] : null, g = WB.groupOf(it);
    var key = (d ? d.i : -1) + ":" + (g ? g.i : -1);
    if (key === lastKey) return;
    lastKey = key;
    WB.setText(headPart, d ? (WB.NUMERALS[it.domain] || "") + " · " + d.text : "");
    WB.setText(headGroup, g ? g.text : "");
  };
  WB.after.read = function () { lastKey = null; WB.updateHead(); };
  global.addEventListener("scroll", function () { WB.updateHead(); }, { passive: true });
})(window);
