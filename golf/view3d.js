'use strict';
// ひだまりゴルフの 3D 表示（WebGL）。地面の起伏に、上から見たコースの絵を貼って描く。
// 座標：x（ヤード・東）、y（ヤード・南）、高さ hgt（ヤード）。WebGL の中では (x, hgt, y) として扱う。
window.Golf3D = (function () {
  const VS = `
    attribute vec3 aPos; attribute vec2 aUv;
    uniform mat4 uMvp; uniform vec3 uEye; uniform vec2 uFog;
    varying vec2 vUv; varying float vFog;
    void main() {
      gl_Position = uMvp * vec4(aPos, 1.0);
      vUv = aUv;
      vFog = clamp((distance(aPos, uEye) - uFog.x) / (uFog.y - uFog.x), 0.0, 1.0);
    }`;
  const FS = `
    precision mediump float;
    uniform sampler2D uTex; uniform vec4 uColor; uniform float uUseTex; uniform vec3 uFogColor; uniform float uAlphaTest;
    varying vec2 vUv; varying float vFog;
    void main() {
      vec4 c = uUseTex > 0.5 ? texture2D(uTex, vUv) : uColor;
      if (c.a < uAlphaTest) discard;
      gl_FragColor = vec4(mix(c.rgb, uFogColor, vFog * vFog), 1.0);
    }`;
  const FOG = [0.79, 0.88, 0.92];

  // ---- 行列 ----
  function perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
  }
  function lookAt(e, t, u) {
    let zx = e[0] - t[0], zy = e[1] - t[1], zz = e[2] - t[2];
    let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
    let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx;
    l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
      -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
  }
  function mul(a, b) {
    const o = new Float32Array(16);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      o[j * 4 + i] = a[i] * b[j * 4] + a[4 + i] * b[j * 4 + 1] + a[8 + i] * b[j * 4 + 2] + a[12 + i] * b[j * 4 + 3];
    }
    return o;
  }

  // 木の絵（左：コースの中の木、右：森の木）
  function treeSprite() {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256;
    const c = cv.getContext('2d');
    const draw = (ox, cols) => {
      c.fillStyle = '#5a3a1e'; c.fillRect(ox + 58, 170, 12, 86);
      const blobs = [[64, 150, 52], [40, 118, 36], [88, 118, 36], [64, 84, 44], [64, 44, 34]];
      blobs.forEach(([x, y, r], i) => {
        c.fillStyle = cols[0]; c.beginPath(); c.arc(ox + x, y, r, 0, Math.PI * 2); c.fill();
      });
      blobs.forEach(([x, y, r]) => {
        c.fillStyle = cols[1]; c.beginPath(); c.arc(ox + x - r * 0.25, y - r * 0.25, r * 0.6, 0, Math.PI * 2); c.fill();
      });
      blobs.forEach(([x, y, r]) => {
        c.fillStyle = cols[2]; c.beginPath(); c.arc(ox + x - r * 0.4, y - r * 0.42, r * 0.25, 0, Math.PI * 2); c.fill();
      });
    };
    draw(0, ['#21602a', '#33803a', '#4f9e4a']);
    draw(128, ['#1a4820', '#27602c', '#3a7a3c']);
    return cv;
  }

  function create(canvas) {
    const opt = { antialias: true, alpha: true, premultipliedAlpha: false };
    let gl = canvas.getContext('webgl2', opt), gl2 = !!gl;
    if (!gl) gl = canvas.getContext('webgl', opt) || canvas.getContext('experimental-webgl', opt);
    if (!gl) return null;
    if (!gl2 && !gl.getExtension('OES_element_index_uint')) return null;
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');

    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    const A = { pos: gl.getAttribLocation(prog, 'aPos'), uv: gl.getAttribLocation(prog, 'aUv') };
    const U = {};
    for (const n of ['uMvp', 'uEye', 'uFog', 'uTex', 'uColor', 'uUseTex', 'uFogColor', 'uAlphaTest']) U[n] = gl.getUniformLocation(prog, n);

    function makeTex(src, mip) {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (mip && gl2) {
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      } else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      return t;
    }
    const treeTex = makeTex(treeSprite(), false);

    let mesh = null, skirt = null, trees = [], course = null;
    const treeBuf = { pos: gl.createBuffer(), uv: gl.createBuffer(), n: 0 };
    let W = 1, H = 1, dpr = 1, fov = 50 * Math.PI / 180;
    let eye = [0, 2, 0], mvp = new Float32Array(16), basis = null;

    function upload(buf, data, target = gl.ARRAY_BUFFER, usage = gl.STATIC_DRAW) {
      gl.bindBuffer(target, buf); gl.bufferData(target, data, usage);
    }

    // ホールの地面を作る
    function setHole(h, heightAt) {
      if (mesh) { gl.deleteBuffer(mesh.pos); gl.deleteBuffer(mesh.uv); gl.deleteBuffer(mesh.idx); gl.deleteTexture(mesh.tex); }
      course = h;
      const B = h.bounds, S = 2;
      const nx = Math.floor((B.x1 - B.x0) / S) + 1, ny = Math.floor((B.y1 - B.y0) / S) + 1;
      const pos = new Float32Array(nx * ny * 3), uv = new Float32Array(nx * ny * 2);
      let minH = Infinity;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const x = B.x0 + i * S, y = B.y0 + j * S, k = j * nx + i;
        let hh = heightAt(h, x, y);
        minH = Math.min(minH, hh);
        pos[k * 3] = x; pos[k * 3 + 1] = hh; pos[k * 3 + 2] = y;
        uv[k * 2] = (x - B.x0) / (B.x1 - B.x0); uv[k * 2 + 1] = (y - B.y0) / (B.y1 - B.y0);
      }
      const idx = new Uint32Array((nx - 1) * (ny - 1) * 6);
      let o = 0;
      for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
        idx[o++] = a; idx[o++] = c; idx[o++] = b; idx[o++] = b; idx[o++] = c; idx[o++] = d;
      }
      mesh = { pos: gl.createBuffer(), uv: gl.createBuffer(), idx: gl.createBuffer(), n: idx.length, tex: makeTex(h.imgBase, true) };
      upload(mesh.pos, pos); upload(mesh.uv, uv); upload(mesh.idx, idx, gl.ELEMENT_ARRAY_BUFFER);
      // まわりの森（大きな平面）
      if (!skirt) skirt = { pos: gl.createBuffer(), uv: gl.createBuffer() };
      const R = 4000, cx = (B.x0 + B.x1) / 2, cy = (B.y0 + B.y1) / 2, sy = minH - 0.6;
      upload(skirt.pos, new Float32Array([cx - R, sy, cy - R, cx - R, sy, cy + R, cx + R, sy, cy - R, cx + R, sy, cy + R]));
      upload(skirt.uv, new Float32Array(8));
      // 木
      trees = h.treeList.map((t) => ({ x: t.x, y: t.y, r: t.r, dark: t.dark, g: heightAt(h, t.x, t.y) }));
    }

    function setCamera(e, t) {
      eye = [e[0], e[2], e[1]];
      const tg = [t[0], t[2], t[1]];
      const proj = perspective(fov, W / H, 0.25, 3000);
      const view = lookAt(eye, tg, [0, 1, 0]);
      mvp = mul(proj, view);
      // 画面の点から光線を出すための向き
      let fx = tg[0] - eye[0], fy = tg[1] - eye[1], fz = tg[2] - eye[2];
      let l = Math.hypot(fx, fy, fz); fx /= l; fy /= l; fz /= l;
      let rx = -fz, rz = fx; l = Math.hypot(rx, rz) || 1; rx /= l; rz /= l;   // right = f × up
      const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;                // up = right × f
      basis = { f: [fx, fy, fz], r: [rx, 0, rz], u: [ux, uy, uz] };
    }

    function bindAttr(posBuf, uvBuf) {
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf); gl.enableVertexAttribArray(A.pos); gl.vertexAttribPointer(A.pos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf); gl.enableVertexAttribArray(A.uv); gl.vertexAttribPointer(A.uv, 2, gl.FLOAT, false, 0, 0);
    }

    function render() {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (!mesh) return;
      gl.enable(gl.DEPTH_TEST);
      gl.useProgram(prog);
      gl.uniformMatrix4fv(U.uMvp, false, mvp);
      gl.uniform3fv(U.uEye, eye);
      gl.uniform2f(U.uFog, 220, 1100);
      gl.uniform3fv(U.uFogColor, FOG);
      gl.uniform1i(U.uTex, 0);
      gl.activeTexture(gl.TEXTURE0);
      // まわりの森
      gl.uniform1f(U.uUseTex, 0); gl.uniform4f(U.uColor, 0.13, 0.3, 0.16, 1); gl.uniform1f(U.uAlphaTest, 0);
      bindAttr(skirt.pos, skirt.uv);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      // 地面
      gl.uniform1f(U.uUseTex, 1);
      gl.bindTexture(gl.TEXTURE_2D, mesh.tex);
      bindAttr(mesh.pos, mesh.uv);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idx);
      gl.drawElements(gl.TRIANGLES, mesh.n, gl.UNSIGNED_INT, 0);
      // 木（カメラのほうを向いた板）
      const rx = basis.r[0], rz = basis.r[2];
      const n = trees.length;
      const P = new Float32Array(n * 18), T = new Float32Array(n * 12);
      let k = 0;
      for (const t of trees) {
        const w = t.r * 1.15, ht = t.r * 2.6, b = t.g - 0.3;
        const x0 = t.x - rx * w, z0 = t.y - rz * w, x1 = t.x + rx * w, z1 = t.y + rz * w;
        const u0 = t.dark ? 0.5 : 0, u1 = u0 + 0.5;
        const p = k * 18, q = k * 12;
        P.set([x0, b, z0, x1, b, z1, x0, b + ht, z0, x1, b, z1, x1, b + ht, z1, x0, b + ht, z0], p);
        T.set([u0, 1, u1, 1, u0, 0, u1, 1, u1, 0, u0, 0], q);
        k++;
      }
      upload(treeBuf.pos, P, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW); upload(treeBuf.uv, T, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
      gl.bindTexture(gl.TEXTURE_2D, treeTex);
      gl.uniform1f(U.uAlphaTest, 0.5);
      bindAttr(treeBuf.pos, treeBuf.uv);
      gl.drawArrays(gl.TRIANGLES, 0, n * 6);
    }

    // 世界の点 → 画面（CSS ピクセル）。後ろなら null。s は 1 ヤードが何ピクセルか
    function project(x, y, hgt) {
      const m = mvp, X = x, Y = hgt, Z = y;
      const cw = m[3] * X + m[7] * Y + m[11] * Z + m[15];
      if (cw < 0.3) return null;
      const cx = m[0] * X + m[4] * Y + m[8] * Z + m[12];
      const cy = m[1] * X + m[5] * Y + m[9] * Z + m[13];
      return { x: (cx / cw + 1) / 2 * W, y: (1 - cy / cw) / 2 * H, s: (H / 2) / Math.tan(fov / 2) / cw, d: cw };
    }
    // 画面の点からの光線（世界の座標で）
    function ray(sx, sy) {
      const t = Math.tan(fov / 2), nx = (sx / W * 2 - 1) * t * (W / H), ny = (1 - sy / H * 2) * t;
      const f = basis.f, r = basis.r, u = basis.u;
      const d = [f[0] + r[0] * nx + u[0] * ny, f[1] + r[1] * nx + u[1] * ny, f[2] + r[2] * nx + u[2] * ny];
      return { o: { x: eye[0], y: eye[2], h: eye[1] }, d: { x: d[0], y: d[2], h: d[1] } };
    }
    function resize(w, h, r) {
      W = w; H = h; dpr = Math.min(r, 2);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    return { setHole, setCamera, render, project, ray, resize, get fov() { return fov; } };
  }
  return { create };
})();
