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
  // ディザ（4×4 の網目）で色の段数を減らし、むかしのゲーム機のような絵にする
  const DITHER = `
    float bayer2(vec2 a) { a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }
    float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }
    vec3 posterize(vec3 c, float lv) { float d = bayer4(gl_FragCoord.xy); return floor(c * lv + d) / lv; }`;
  const FS = `
    precision mediump float;
    uniform sampler2D uTex; uniform vec4 uColor; uniform float uUseTex; uniform vec3 uFogColor; uniform float uAlphaTest;
    varying vec2 vUv; varying float vFog;
    ${DITHER}
    void main() {
      vec4 c = uUseTex > 0.5 ? texture2D(uTex, vUv) : uColor;
      if (c.a < uAlphaTest) discard;
      // かすみは段々に（網目でつなぐ）
      float f = floor(vFog * vFog * 6.0 + bayer4(gl_FragCoord.xy + 2.0)) / 6.0;
      gl_FragColor = vec4(posterize(mix(c.rgb, uFogColor, f), 11.0), 1.0);
    }`;
  // 空：段々の青、ドットの雲、遠くの山
  const SKY_VS = `
    attribute vec2 aP; varying vec2 vP;
    void main() { vP = aP; gl_Position = vec4(aP, 0.999, 1.0); }`;
  const SKY_FS = `
    precision mediump float;
    uniform vec3 uF, uR, uU, uFogColor; uniform vec2 uTan;
    varying vec2 vP;
    ${DITHER}
    float ridge(float a, float s) { return s * (0.5 + 0.3 * sin(a * 3.0 + s * 40.0) + 0.2 * sin(a * 7.0 + 1.3) + 0.12 * sin(a * 17.0 + s * 9.0)); }
    void main() {
      vec3 d = normalize(uF + uR * vP.x * uTan.x + uU * vP.y * uTan.y);
      float e = d.y, a = atan(d.z, d.x);
      float t = clamp(e / 0.45, 0.0, 1.0);
      float band = floor(t * 7.0 + bayer4(gl_FragCoord.xy) * 0.9) / 7.0;
      vec3 c = mix(uFogColor, vec3(0.16, 0.36, 0.82), sqrt(band));
      // 雲（ドットのかたまり）
      for (int i = 0; i < 7; i++) {
        float fi = float(i);
        float ca = fi * 0.9 + 0.4, ce = 0.07 + 0.05 * fract(fi * 0.618) + 0.04 * fract(fi * 0.37);
        float da = mod(a - ca + 3.14159, 6.28318) - 3.14159;
        float w = 0.16 + 0.08 * fract(fi * 0.73);
        float q = (da / w) * (da / w) + ((e - ce) / 0.025) * ((e - ce) / 0.025);
        float lump = 0.25 * sin(da * 40.0 + fi);
        if (e > ce - 0.008 && q < 1.0 + lump) c = (e < ce + 0.004 && q > 0.35) ? vec3(0.78, 0.86, 0.95) : vec3(0.97, 0.98, 1.0);
      }
      // 山（遠い山は青く、近い山は緑）
      if (e < ridge(a, 0.075)) c = vec3(0.47, 0.62, 0.74);
      if (e < ridge(a + 2.0, 0.04)) c = vec3(0.25, 0.45, 0.38);
      if (e < 0.004) c = vec3(0.2, 0.38, 0.28);
      gl_FragColor = vec4(posterize(c, 9.0), 1.0);
    }`;
  const FOG = [0.70, 0.84, 0.92], SKIRT_FOG = [0.2, 0.38, 0.28];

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

  // 木のドット絵（左：コースの中の木、右：森の木）。1 本 24×40 ドット
  function treeSprite() {
    const TW = 24, TH = 40;
    const cv = document.createElement('canvas'); cv.width = TW * 2; cv.height = TH;
    const c = cv.getContext('2d');
    const img = c.createImageData(TW * 2, TH), px = img.data;
    const BY = [[0, 2, 8, 10], [12, 14, 4, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
    const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    const blobs = [[12, 25, 9.5], [7, 19, 6.5], [17, 19, 6.5], [12, 14, 8], [12, 7, 6]];
    const inside = (x, y) => blobs.some(([bx, by, r]) => (x - bx) ** 2 + (y - by) ** 2 < r * r);
    const draw = (ox, cols) => {
      const C = cols.map(hex);
      for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
        let col = null;
        const fx = x + 0.5, fy = y + 0.5;
        if (inside(fx, fy)) {
          // 左上から光：いちばん近い葉のかたまりの中心からの向きで明るさ
          let best = 0;
          for (const [bx, by, r] of blobs) {
            const dx = (fx - bx) / r, dy = (fy - by) / r, q = dx * dx + dy * dy;
            if (q < 1) best = Math.max(best, (-dx * 0.6 - dy * 0.8) * 0.8 + (1 - q) * 0.5);
          }
          const v = best + (BY[y & 3][x & 3] / 16 - 0.5) * 0.35;
          col = v > 0.75 ? C[3] : v > 0.4 ? C[2] : v > 0.05 ? C[1] : C[0];
          if (!inside(fx, fy + 1) || !inside(fx + 1, fy)) col = C[0];
        } else if (x >= 10 && x <= 13 && y >= 28) col = x === 13 ? C[5] : C[4];
        if (!col) continue;
        const k = (y * TW * 2 + ox + x) * 4;
        px[k] = col[0]; px[k + 1] = col[1]; px[k + 2] = col[2]; px[k + 3] = 255;
      }
    };
    draw(0, ['#0f3818', '#1f6a2a', '#3a9038', '#78c050', '#7a4a22', '#4a2a10']);
    draw(TW, ['#0c2c14', '#18522a', '#2a7034', '#4e9440', '#6a4020', '#40240e']);
    c.putImageData(img, 0, 0);
    return cv;
  }

  function create(canvas) {
    const opt = { antialias: false, alpha: true, premultipliedAlpha: false };
    let gl = canvas.getContext('webgl2', opt), gl2 = !!gl;
    if (!gl) gl = canvas.getContext('webgl', opt) || canvas.getContext('experimental-webgl', opt);
    if (!gl) return null;
    if (!gl2 && !gl.getExtension('OES_element_index_uint')) return null;

    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    const skyProg = gl.createProgram();
    gl.attachShader(skyProg, sh(gl.VERTEX_SHADER, SKY_VS)); gl.attachShader(skyProg, sh(gl.FRAGMENT_SHADER, SKY_FS));
    gl.linkProgram(skyProg);
    if (!gl.getProgramParameter(skyProg, gl.LINK_STATUS)) return null;
    const SA = gl.getAttribLocation(skyProg, 'aP'), SU = {};
    for (const n of ['uF', 'uR', 'uU', 'uTan', 'uFogColor']) SU[n] = gl.getUniformLocation(skyProg, n);
    const skyBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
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
      // ドットがそのまま見えるように（遠くはちらつかないよう縮小版を使う）
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      if (mip && gl2) {
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_NEAREST);
      } else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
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

    let fogAdd = 0;
    function setCamera(e, t, fa) {
      fogAdd = fa || 0;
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
      // 空
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(skyProg);
      gl.uniform3fv(SU.uF, basis.f); gl.uniform3fv(SU.uR, basis.r); gl.uniform3fv(SU.uU, basis.u);
      gl.uniform2f(SU.uTan, Math.tan(fov / 2) * W / H, Math.tan(fov / 2));
      gl.uniform3fv(SU.uFogColor, FOG);
      gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf); gl.enableVertexAttribArray(SA); gl.vertexAttribPointer(SA, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disableVertexAttribArray(SA);
      gl.enable(gl.DEPTH_TEST);
      gl.useProgram(prog);
      gl.uniformMatrix4fv(U.uMvp, false, mvp);
      gl.uniform3fv(U.uEye, eye);
      gl.uniform2f(U.uFog, 220 + fogAdd, 1100 + fogAdd * 1.5);
      gl.uniform3fv(U.uFogColor, FOG);
      gl.uniform1i(U.uTex, 0);
      gl.activeTexture(gl.TEXTURE0);
      // まわりの森
      // （遠くは空のかすみでなく、地平線の森の色に溶かす）
      gl.uniform3fv(U.uFogColor, SKIRT_FOG);
      gl.uniform1f(U.uUseTex, 0); gl.uniform4f(U.uColor, 0.13, 0.3, 0.16, 1); gl.uniform1f(U.uAlphaTest, 0);
      bindAttr(skirt.pos, skirt.uv);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.uniform3fv(U.uFogColor, FOG);
      // 地面
      gl.uniform1f(U.uUseTex, 1);
      gl.bindTexture(gl.TEXTURE_2D, mesh.tex);
      bindAttr(mesh.pos, mesh.uv);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idx);
      gl.drawElements(gl.TRIANGLES, mesh.n, gl.UNSIGNED_INT, 0);
      // 木（カメラのほうを向いた板）。上から見下ろすときは、板を手前に起こす（真上からでも木の形に見える）
      const rx = basis.r[0], rz = basis.r[2];
      let ax = basis.u[0], ay = basis.u[1] + 1, az = basis.u[2];
      const al = Math.hypot(ax, ay, az) || 1; ax /= al; ay /= al; az /= al;
      const n = trees.length;
      const P = new Float32Array(n * 18), T = new Float32Array(n * 12);
      let k = 0;
      for (const t of trees) {
        const w = t.r * 1.15, ht = t.r * 2.6, b = t.g - 0.3;
        const x0 = t.x - rx * w, z0 = t.y - rz * w, x1 = t.x + rx * w, z1 = t.y + rz * w;
        const u0 = t.dark ? 0.5 : 0, u1 = u0 + 0.5;
        const p = k * 18, q = k * 12;
        const hx = ax * ht, hy = ay * ht, hz = az * ht;
        P.set([x0, b, z0, x1, b, z1, x0 + hx, b + hy, z0 + hz, x1, b, z1, x1 + hx, b + hy, z1 + hz, x0 + hx, b + hy, z0 + hz], p);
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
    // むかしのゲーム機くらいの粗さ（縦 230 ドットほど）で描いて、ドットのまま引き伸ばす
    let pix = 2;
    function resize(w, h, r) {
      W = w; H = h; dpr = r;
      pix = Math.max(2, Math.round(h / 230));
      canvas.width = Math.ceil(w / pix); canvas.height = Math.ceil(h / pix);
    }
    return { setHole, setCamera, render, project, ray, resize, get fov() { return fov; }, get pix() { return pix; } };
  }
  return { create };
})();
