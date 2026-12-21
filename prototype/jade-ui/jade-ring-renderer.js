(function () {
  "use strict";

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function mix(a, b, amount) {
    return a + (b - a) * amount;
  }

  function compile(gl, type, source) {
    var shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader) || "Shader compilation failed");
    }
    return shader;
  }

  function create(canvas, options) {
    options = options || {};
    var gl = canvas && canvas.getContext("webgl", {
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
      powerPreference: "high-performance"
    });
    if (!gl) return null;

    var vertex = compile(gl, gl.VERTEX_SHADER, [
      "attribute vec3 aPosition;",
      "attribute vec3 aNormal;",
      "attribute vec2 aUv;",
      "uniform vec2 uViewport;",
      "uniform vec3 uTranslate;",
      "uniform vec3 uRotate;",
      "uniform float uScale;",
      "varying vec3 vNormal;",
      "varying vec2 vUv;",
      "mat3 rx(float a){float s=sin(a),c=cos(a);return mat3(1.,0.,0.,0.,c,-s,0.,s,c);}",
      "mat3 ry(float a){float s=sin(a),c=cos(a);return mat3(c,0.,s,0.,1.,0.,-s,0.,c);}",
      "mat3 rz(float a){float s=sin(a),c=cos(a);return mat3(c,-s,0.,s,c,0.,0.,0.,1.);}",
      "void main(){",
      "  mat3 rotation=rz(uRotate.z)*ry(uRotate.y)*rx(uRotate.x);",
      "  vec3 world=rotation*(aPosition*uScale)+uTranslate;",
      "  float aspect=uViewport.x/uViewport.y;",
      "  float cameraZ=8.0;",
      "  float z=world.z-cameraZ;",
      "  float f=1.92;",
      "  gl_Position=vec4(world.x*f/aspect,world.y*f,(-1.002*z-0.2002),-z);",
      "  vNormal=normalize(rotation*aNormal);",
      "  vUv=aUv;",
      "}"
    ].join("\n"));

    var fragment = compile(gl, gl.FRAGMENT_SHADER, [
      "precision highp float;",
      "varying vec3 vNormal;",
      "varying vec2 vUv;",
      "uniform sampler2D uMaterial;",
      "void main(){",
      "  vec4 stone=texture2D(uMaterial,vUv);",
      "  vec3 lightDirection=normalize(vec3(-0.42,0.58,0.7));",
      "  float light=0.82+0.18*max(dot(vNormal,lightDirection),0.0);",
      "  gl_FragColor=vec4(stone.rgb*light,stone.a);",
      "}"
    ].join("\n"));

    var program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || "Program linking failed");
    }

    var majorSegments = 256;
    var radialSegments = 16;
    var stride = 8;
    var data = [];
    var outerRadius = 1.83;
    var innerRadius = outerRadius * 0.69;
    var depthHalf = 0.055;

    function point(majorIndex, radialProgress, z, normal) {
      var progress = majorIndex / majorSegments;
      var angle = progress * Math.PI * 2 - Math.PI / 2;
      var cosine = Math.cos(angle);
      var sine = Math.sin(angle);
      var innerX = innerRadius * cosine - outerRadius * 12 / 469;
      var innerY = innerRadius * sine - outerRadius * 6 / 469;
      return [
        mix(innerX, outerRadius * cosine, radialProgress),
        mix(innerY, outerRadius * sine, radialProgress),
        z,
        normal[0],
        normal[1],
        normal[2],
        progress,
        radialProgress
      ];
    }

    function push(value) {
      for (var index = 0; index < stride; index += 1) data.push(value[index]);
    }

    for (var major = 0; major < majorSegments; major += 1) {
      for (var radial = 0; radial < radialSegments; radial += 1) {
        var inner = radial / radialSegments;
        var outer = (radial + 1) / radialSegments;
        var a = point(major, inner, depthHalf, [0, 0, 1]);
        var b = point(major + 1, inner, depthHalf, [0, 0, 1]);
        var c = point(major + 1, outer, depthHalf, [0, 0, 1]);
        var d = point(major, outer, depthHalf, [0, 0, 1]);
        push(a); push(b); push(c);
        push(a); push(c); push(d);

        var backA = point(major, inner, -depthHalf, [0, 0, -1]);
        var backB = point(major, outer, -depthHalf, [0, 0, -1]);
        var backC = point(major + 1, outer, -depthHalf, [0, 0, -1]);
        var backD = point(major + 1, inner, -depthHalf, [0, 0, -1]);
        push(backA); push(backB); push(backC);
        push(backA); push(backC); push(backD);
      }

      var angle = major / majorSegments * Math.PI * 2 - Math.PI / 2;
      var nextAngle = (major + 1) / majorSegments * Math.PI * 2 - Math.PI / 2;
      var outerA = point(major, 1, -depthHalf, [Math.cos(angle), Math.sin(angle), 0]);
      var outerB = point(major + 1, 1, -depthHalf, [Math.cos(nextAngle), Math.sin(nextAngle), 0]);
      var outerC = point(major + 1, 1, depthHalf, [Math.cos(nextAngle), Math.sin(nextAngle), 0]);
      var outerD = point(major, 1, depthHalf, [Math.cos(angle), Math.sin(angle), 0]);
      push(outerA); push(outerB); push(outerC);
      push(outerA); push(outerC); push(outerD);

      var innerA = point(major, 0, depthHalf, [-Math.cos(angle), -Math.sin(angle), 0]);
      var innerB = point(major + 1, 0, depthHalf, [-Math.cos(nextAngle), -Math.sin(nextAngle), 0]);
      var innerC = point(major + 1, 0, -depthHalf, [-Math.cos(nextAngle), -Math.sin(nextAngle), 0]);
      var innerD = point(major, 0, -depthHalf, [-Math.cos(angle), -Math.sin(angle), 0]);
      push(innerA); push(innerB); push(innerC);
      push(innerA); push(innerC); push(innerD);
    }

    var buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    gl.useProgram(program);

    var bytes = Float32Array.BYTES_PER_ELEMENT;
    var position = gl.getAttribLocation(program, "aPosition");
    var normal = gl.getAttribLocation(program, "aNormal");
    var uv = gl.getAttribLocation(program, "aUv");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 3, gl.FLOAT, false, stride * bytes, 0);
    gl.enableVertexAttribArray(normal);
    gl.vertexAttribPointer(normal, 3, gl.FLOAT, false, stride * bytes, 3 * bytes);
    gl.enableVertexAttribArray(uv);
    gl.vertexAttribPointer(uv, 2, gl.FLOAT, false, stride * bytes, 6 * bytes);

    var uniforms = {
      viewport: gl.getUniformLocation(program, "uViewport"),
      translate: gl.getUniformLocation(program, "uTranslate"),
      rotate: gl.getUniformLocation(program, "uRotate"),
      scale: gl.getUniformLocation(program, "uScale")
    };

    var material = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, material);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    var materialReady = false;
    var ready = new Promise(function (resolve, reject) {
      var image = new Image();
      image.onload = function () {
        gl.bindTexture(gl.TEXTURE_2D, material);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        materialReady = true;
        resolve();
      };
      image.onerror = reject;
      image.src = options.textureUrl;
    });

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    var basePose = options.pose || [0.18, 0, 0, -0.08, 0.18, -0.28, 1.36];
    var current = basePose.slice();
    var target = basePose.slice();
    var frameId = 0;
    var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    function resize() {
      var density = Math.min(window.devicePixelRatio || 1, 1.75);
      var width = Math.max(1, Math.round(canvas.clientWidth * density));
      var height = Math.max(1, Math.round(canvas.clientHeight * density));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
      return [width, height];
    }

    function draw() {
      if (!materialReady) return;
      var size = resize();
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(program);
      gl.uniform2f(uniforms.viewport, size[0], size[1]);
      gl.uniform3f(uniforms.translate, current[0], current[1], current[2]);
      gl.uniform3f(uniforms.rotate, current[3], current[4], current[5]);
      gl.uniform1f(uniforms.scale, current[6]);
      gl.drawArrays(gl.TRIANGLES, 0, data.length / stride);
    }

    function tick() {
      var moving = false;
      for (var index = 0; index < current.length; index += 1) {
        var gap = target[index] - current[index];
        if (Math.abs(gap) > 0.0002) {
          current[index] += gap * (reducedMotion.matches ? 1 : 0.075);
          moving = true;
        } else {
          current[index] = target[index];
        }
      }
      draw();
      frameId = moving ? window.requestAnimationFrame(tick) : 0;
    }

    function setPose(next, immediate) {
      target = basePose.map(function (value, index) {
        return Number.isFinite(next && next[index]) ? next[index] : value;
      });
      if (immediate || reducedMotion.matches) current = target.slice();
      if (!frameId) frameId = window.requestAnimationFrame(tick);
    }

    function setChapter(index, count) {
      var progress = count > 1 ? clamp(index / (count - 1), 0, 1) : 0;
      setPose([
        basePose[0] + mix(-0.05, 0.05, progress),
        basePose[1] + mix(0.04, -0.04, progress),
        basePose[2],
        basePose[3] + mix(-0.035, 0.045, progress),
        basePose[4] + mix(-0.04, 0.05, progress),
        basePose[5] + progress * Math.PI * 0.72,
        basePose[6]
      ]);
    }

    ready.then(function () {
      setPose(basePose, true);
      draw();
    }).catch(function () {});
    window.addEventListener("resize", draw, { passive: true });

    return {
      ready: ready,
      draw: draw,
      setPose: setPose,
      setChapter: setChapter
    };
  }

  window.JadeRingRenderer = Object.freeze({ create: create });
})();
