/* jade-core/ring.js — the jade ring WebGL renderer, extracted verbatim from jade-login (f47b769).
 * Changes: canvas/stage/keys/texture/value are injected; metrics()/project() added for overlays. */
(function (global) {
  "use strict";

  var clamp = global.JadeMotion.clamp;
  var smooth = global.JadeMotion.smooth;
  var mix = global.JadeMotion.mix;

  var DEFAULT_KEYS = [
    [0.00, -2.88, 0.03, 0.08, 0.04, -0.08, -0.18, 1.26],
    [0.08, -2.88, 0.03, 0.08, 0.04, -0.08, -0.18, 1.26],
    [0.48, 2.18, -0.12, 0.12, 0.1, 0.06, 1.18, 1.22],
    [0.90, 2.76, 0.04, 0.12, 0.08, -0.1, 2.94, 1.28],
    [1.00, 2.96, 0.02, 0.12, 0.08, -0.1, 3.06, 1.28]
  ];

  function compile(gl, type, source) {
    var shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader) || "Shader compilation failed");
    }
    return shader;
  }

  function createRenderer(options) {
    var canvas = options.canvas;
    var stage = options.stage;
    var keys = options.keys || DEFAULT_KEYS;
    var currentValue = options.value || function () { return 0; };
    // Long-lens option: camera L× further away with focal L× longer keeps z=0 the same size, flatter perspective.
    var lens = options.lens > 0 ? options.lens : 1;
    var CAMERA_Z = 8 * lens;
    var FOCAL = 1.92 * lens;
    // hole: 0 = the photographed disc's off-centre hole (jade-login), 1 = centred; morphable at run time
    var holeK = 0;
    var gl = canvas.getContext("webgl", {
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
      "uniform vec2 uCamera;",
      "uniform vec2 uHole;",
      "varying vec3 vNormal;",
      "varying vec2 vUv;",
      "mat3 rx(float a){float s=sin(a),c=cos(a);return mat3(1.,0.,0.,0.,c,-s,0.,s,c);}",
      "mat3 ry(float a){float s=sin(a),c=cos(a);return mat3(c,0.,s,0.,1.,0.,-s,0.,c);}",
      "mat3 rz(float a){float s=sin(a),c=cos(a);return mat3(c,-s,0.,s,c,0.,0.,0.,1.);}",
      "void main(){",
      "  mat3 rotation=rz(uRotate.z)*ry(uRotate.y)*rx(uRotate.x);",
      // uHole shifts the inner edge (aUv.y = 0) back onto the centre; (0,0) leaves the geometry exactly as built
      "  vec3 p=aPosition+vec3((1.0-aUv.y)*uHole,0.0);",
      "  vec3 world=rotation*(p*uScale)+uTranslate;",
      "  float aspect=uViewport.x/uViewport.y;",
      "  float cameraZ=uCamera.x;",
      "  float z=world.z-cameraZ;",
      "  float f=uCamera.y;",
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
      "  float light=0.84+0.16*max(dot(vNormal,lightDirection),0.0);",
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

    function ringPoint(majorIndex, radialProgress, z, normal) {
      var progress = majorIndex / majorSegments;
      var u = progress * Math.PI * 2 - Math.PI / 2;
      var cu = Math.cos(u);
      var su = Math.sin(u);
      var outerRadius = 1.83;
      var innerRadius = outerRadius * 0.69;
      var innerX = innerRadius * cu - outerRadius * 12 / 469;
      var innerY = innerRadius * su - outerRadius * 6 / 469;
      return [
        mix(innerX, outerRadius * cu, radialProgress),
        mix(innerY, outerRadius * su, radialProgress),
        z,
        normal[0],
        normal[1],
        normal[2],
        progress,
        radialProgress
      ];
    }

    function push(value) {
      for (var i = 0; i < stride; i += 1) data.push(value[i]);
    }

    var depthHalf = 0.055;
    for (var major = 0; major < majorSegments; major += 1) {
      for (var radial = 0; radial < radialSegments; radial += 1) {
        var inner = radial / radialSegments;
        var outer = (radial + 1) / radialSegments;
        var a = ringPoint(major, inner, depthHalf, [0, 0, 1]);
        var b = ringPoint(major + 1, inner, depthHalf, [0, 0, 1]);
        var c = ringPoint(major + 1, outer, depthHalf, [0, 0, 1]);
        var d = ringPoint(major, outer, depthHalf, [0, 0, 1]);
        push(a); push(b); push(c);
        push(a); push(c); push(d);

        var backA = ringPoint(major, inner, -depthHalf, [0, 0, -1]);
        var backB = ringPoint(major, outer, -depthHalf, [0, 0, -1]);
        var backC = ringPoint(major + 1, outer, -depthHalf, [0, 0, -1]);
        var backD = ringPoint(major + 1, inner, -depthHalf, [0, 0, -1]);
        push(backA); push(backB); push(backC);
        push(backA); push(backC); push(backD);
      }

      var angle = major / majorSegments * Math.PI * 2 - Math.PI / 2;
      var nextAngle = (major + 1) / majorSegments * Math.PI * 2 - Math.PI / 2;
      var outerA = ringPoint(major, 1, -depthHalf, [Math.cos(angle), Math.sin(angle), 0]);
      var outerB = ringPoint(major + 1, 1, -depthHalf, [Math.cos(nextAngle), Math.sin(nextAngle), 0]);
      var outerC = ringPoint(major + 1, 1, depthHalf, [Math.cos(nextAngle), Math.sin(nextAngle), 0]);
      var outerD = ringPoint(major, 1, depthHalf, [Math.cos(angle), Math.sin(angle), 0]);
      push(outerA); push(outerB); push(outerC);
      push(outerA); push(outerC); push(outerD);

      var innerA = ringPoint(major, 0, depthHalf, [-Math.cos(angle), -Math.sin(angle), 0]);
      var innerB = ringPoint(major + 1, 0, depthHalf, [-Math.cos(nextAngle), -Math.sin(nextAngle), 0]);
      var innerC = ringPoint(major + 1, 0, -depthHalf, [-Math.cos(nextAngle), -Math.sin(nextAngle), 0]);
      var innerD = ringPoint(major, 0, -depthHalf, [-Math.cos(angle), -Math.sin(angle), 0]);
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
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 3, gl.FLOAT, false, stride * bytes, 0);
    gl.enableVertexAttribArray(normal);
    gl.vertexAttribPointer(normal, 3, gl.FLOAT, false, stride * bytes, 3 * bytes);
    var uv = gl.getAttribLocation(program, "aUv");
    gl.enableVertexAttribArray(uv);
    gl.vertexAttribPointer(uv, 2, gl.FLOAT, false, stride * bytes, 6 * bytes);

    var uniforms = {
      viewport: gl.getUniformLocation(program, "uViewport"),
      translate: gl.getUniformLocation(program, "uTranslate"),
      rotate: gl.getUniformLocation(program, "uRotate"),
      scale: gl.getUniformLocation(program, "uScale"),
      camera: gl.getUniformLocation(program, "uCamera"),
      hole: gl.getUniformLocation(program, "uHole")
    };

    var material = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, material);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    var materialReady = false;
    var readyPromise = new Promise(function (resolve, reject) {
      var image = new Image();
      image.onload = function () {
        gl.bindTexture(gl.TEXTURE_2D, material);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
        materialReady = true;
        // options.model lets a page that inherits a pose (the workbench after login) draw it as its first frame
        draw(currentValue(), options.model ? options.model() : null);
        stage.setAttribute("data-renderer", "ready");
        resolve();
      };
      image.onerror = reject;
      image.src = new URL(options.texture || "../arc/public/jade-ring-uv.png", window.location.href).href;
    });

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    function resize() {
      var density = Math.min(window.devicePixelRatio || 1, 1.75);
      var width = Math.round(canvas.clientWidth * density);
      var height = Math.round(canvas.clientHeight * density);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }
      return [width, height];
    }

    function pose(value) {
      var left = keys[0];
      var right = keys[keys.length - 1];
      for (var i = 0; i < keys.length - 1; i += 1) {
        if (value >= keys[i][0] && value <= keys[i + 1][0]) {
          left = keys[i];
          right = keys[i + 1];
          break;
        }
      }
      var local = smooth(clamp((value - left[0]) / (right[0] - left[0]), 0, 1));
      return left.slice(1).map(function (item, index) {
        return mix(item, right[index + 1], local);
      });
    }

    function draw(value, modelOverride) {
      if (!materialReady) return;
      var size = resize();
      var model = modelOverride || pose(value);
      var aspect = size[0] / size[1];
      var wide = canvas.clientHeight >= 600 ? clamp((aspect - 1.35) / 0.7, 0, 1) : 0;
      var responsiveScale = mix(1, 1.3, smooth(wide));
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(program);
      gl.uniform2f(uniforms.viewport, size[0], size[1]);
      gl.uniform3f(uniforms.translate, model[0], model[1], model[2]);
      gl.uniform3f(uniforms.rotate, model[3], model[4], model[5]);
      gl.uniform1f(uniforms.scale, model[6] * responsiveScale);
      gl.uniform2f(uniforms.camera, CAMERA_Z, FOCAL);
      gl.uniform2f(uniforms.hole, holeK * 1.83 * 12 / 469, holeK * 1.83 * 6 / 469);
      gl.drawArrays(gl.TRIANGLES, 0, data.length / stride);
    }
    function metrics() {
      var width = canvas.clientWidth;
      var height = canvas.clientHeight;
      var aspect = width / Math.max(height, 1);
      var wide = height >= 600 ? clamp((aspect - 1.35) / 0.7, 0, 1) : 0;
      return {
        width: width,
        height: height,
        focal: FOCAL,
        cameraZ: CAMERA_Z,
        responsiveScale: mix(1, 1.3, smooth(wide))
      };
    }

    // Projects a model-space point through the same transform as the vertex shader.
    // Returns canvas-box CSS pixels (before the stage's CSS scale), view depth and px per world unit.
    function project(model, x, y, z, known) {
      var m = known || metrics();
      var s = model[6] * m.responsiveScale;
      var px = x * s;
      var py = y * s;
      var pz = (z || 0) * s;
      var ca = Math.cos(model[3]);
      var sa = Math.sin(model[3]);
      var y1 = ca * py + sa * pz;
      var z1 = -sa * py + ca * pz;
      var cb = Math.cos(model[4]);
      var sb = Math.sin(model[4]);
      var x2 = cb * px - sb * z1;
      var z2 = sb * px + cb * z1;
      var cc = Math.cos(model[5]);
      var sc = Math.sin(model[5]);
      var x3 = cc * x2 + sc * y1;
      var y3 = -sc * x2 + cc * y1;
      var depth = m.cameraZ - (z2 + model[2]);
      var k = m.focal / depth * m.height / 2;
      return { x: m.width / 2 + (x3 + model[0]) * k, y: m.height / 2 - (y3 + model[1]) * k, depth: depth, k: k };
    }
    draw.ready = readyPromise;
    draw.pose = pose;
    draw.metrics = metrics;
    draw.hole = function (k) { if (k != null) holeK = clamp(k, 0, 1); return holeK; };
    draw.canvas = canvas;
    draw.project = project;
    return draw;
  }

  global.JadeRing = { createRenderer: createRenderer, DEFAULT_KEYS: DEFAULT_KEYS };
})(window);
