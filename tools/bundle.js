#!/usr/bin/env node
// 各ゲームを「1つの HTML ファイル」にまとめる（公開・配布用）。
//   node tools/bundle.js            … 全ゲームを dist/<フォルダ名>.html に書き出す
//   node tools/bundle.js mahjong    … 指定したゲームだけ
// index.html が読み込んでいるローカルの CSS / JS をその場に埋め込みます。
// Google Fonts などの外部 URL はそのまま残します（オフラインでは代わりの字体で表示されます）。
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const isLocal = (url) => !/^(?:[a-z]+:)?\/\//i.test(url) && !url.startsWith('data:');
const local = (dir, url) => path.join(dir, url.split(/[?#]/)[0]);

function bundle(name) {
  const dir = path.join(ROOT, name);
  let html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  const used = [];

  // <link rel="stylesheet" href="..."> → <style>
  html = html.replace(/<link\b[^>]*>/gi, (tag) => {
    if (!/rel=["']?stylesheet/i.test(tag)) return tag;
    const href = (tag.match(/href=["']([^"']+)["']/i) || [])[1];
    if (!href || !isLocal(href)) return tag;
    const file = local(dir, href);
    used.push(path.relative(ROOT, file));
    const css = fs.readFileSync(file, 'utf8').replace(/<\/style/gi, '<\\/style');
    return `<style>\n${css}\n</style>`;
  });

  // <script src="..."></script> → <script>…</script>
  html = html.replace(/<script\b([^>]*)\bsrc=["']([^"']+)["']([^>]*)><\/script>/gi, (tag, a, src, b) => {
    if (!isLocal(src)) return tag;
    const file = local(dir, src);
    used.push(path.relative(ROOT, file));
    const js = fs.readFileSync(file, 'utf8').replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
    return `<script${(a + b).replace(/\s+/g, ' ').trimEnd()}>\n${js}\n</script>`;
  });

  // ゲーム一覧へのリンクは公開ページの一覧を指すようにする
  const PORTAL = 'https://mo-kazuya.github.io/MyGame/';
  html = html.replace(/href="\.\.\/(?:index\.html)?"/g, `href="${PORTAL}"`)
    .replace(/location\.href\s*=\s*(['"])\.\.\/(?:index\.html)?\1/g, `location.href = '${PORTAL}'`);

  // まだ残っているローカル参照があれば警告
  const left = [...html.matchAll(/\b(?:src|href)=["']([^"'$]+)["']/gi)]
    .map((m) => m[1]).filter((u) => isLocal(u) && !u.startsWith('#') && !u.startsWith('javascript:'));
  fs.mkdirSync(DIST, { recursive: true });
  const out = path.join(DIST, `${name}.html`);
  fs.writeFileSync(out, html);
  const kb = (fs.statSync(out).size / 1024).toFixed(0);
  console.log(`${path.relative(ROOT, out)}  ${kb} KB  (${used.length} files inlined)`);
  if (left.length) console.warn(`  ! 埋め込めなかった参照: ${left.join(', ')}`);
}

const games = process.argv.slice(2).length
  ? process.argv.slice(2)
  : fs.readdirSync(ROOT).filter((d) => !d.startsWith('.') && d !== 'dist' && d !== 'tools'
      && fs.existsSync(path.join(ROOT, d, 'index.html'))).sort();
games.forEach(bundle);
