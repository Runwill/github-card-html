/* jade-core/motion.js
 * Motion helpers shared by jade-login and jade-workbench.
 * clamp / smooth / glide / ramp / mix are verbatim from jade-login (f47b769).
 * damp / approach / bezier are additions for the workbench (frame-rate independent).
 */
(function (global) {
  "use strict";

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function smooth(value) {
    return value * value * (3 - 2 * value);
  }

  function glide(value) {
    var rampDuration = 0.24;
    var cruiseSpeed = 1 / (1 - rampDuration);
    var ramp;
    var rampDistance;
    if (value < rampDuration) {
      ramp = value / rampDuration;
      rampDistance = ramp * ramp * ramp * (1 - ramp * 0.5);
      return cruiseSpeed * rampDuration * rampDistance;
    }
    if (value > 1 - rampDuration) {
      ramp = (1 - value) / rampDuration;
      rampDistance = ramp * ramp * ramp * (1 - ramp * 0.5);
      return 1 - cruiseSpeed * rampDuration * rampDistance;
    }
    return cruiseSpeed * (value - rampDuration * 0.5);
  }

  function ramp(value, start, end) {
    if (end <= start) return value >= end ? 1 : 0;
    return smooth(clamp((value - start) / (end - start), 0, 1));
  }

  function mix(start, end, amount) {
    return start + (end - start) * amount;
  }

  /* Closed-form critically damped spring. Mutates and returns state {x, v}.
   * omega: stiffness in 1/s (95% settle ≈ 4.74 / omega seconds). dt in seconds. */
  function damp(state, target, omega, dt) {
    var offset = state.x - target;
    var decay = Math.exp(-omega * dt);
    var term = (state.v + omega * offset) * dt;
    state.x = target + (offset + term) * decay;
    state.v = (state.v - omega * term) * decay;
    return state;
  }

  /* First-order approach, frame-rate independent replacement for "x += (t - x) * k". */
  function approach(current, target, rate, dt) {
    return target + (current - target) * Math.exp(-rate * dt);
  }

  /* CSS-style cubic-bezier(x1, y1, x2, y2) as a function of t in [0, 1]. */
  function bezier(x1, y1, x2, y2) {
    function at(a, b, t) {
      var u = 1 - t;
      return 3 * u * u * t * a + 3 * u * t * t * b + t * t * t;
    }
    return function (x) {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      var lo = 0;
      var hi = 1;
      var t = x;
      for (var i = 0; i < 22; i += 1) {
        if (at(x1, x2, t) < x) lo = t; else hi = t;
        t = (lo + hi) / 2;
      }
      return at(y1, y2, t);
    };
  }

  global.JadeMotion = {
    clamp: clamp,
    smooth: smooth,
    glide: glide,
    ramp: ramp,
    mix: mix,
    damp: damp,
    approach: approach,
    bezier: bezier,
    curve: {
      base: bezier(0.22, 0.61, 0.36, 1),
      enter: bezier(0.22, 1, 0.36, 1),
      exit: bezier(0.4, 0, 1, 1)
    }
  };
})(typeof window !== "undefined" ? window : this);
