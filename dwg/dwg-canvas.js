// DWG çizimini doğrudan <canvas>'a çizer (SVG yerine): yüz binlerce nesnede de hızlı ve görünür.
// LibreDWG'nin (libredwg-web) convert() çıktısı (db) kullanılır. Bloklar (INSERT) dönüşümleriyle açılır,
// kapalı/dondurulmuş katmanlar atlanır, POLYLINE / HATCH / SOLID / yazı türleri de çizilir.

// ---------------------------------------------------------------- renkler (AutoCAD renk dizini)
function aciColor(i) {
  const base = { 1: 0xFF0000, 2: 0xFFFF00, 3: 0x00FF00, 4: 0x00FFFF, 5: 0x0000FF, 6: 0xFF00FF, 7: -1, 8: 0x808080, 9: 0xC0C0C0 };
  if (i in base) return base[i];
  if (i >= 250 && i <= 255) { const g = [51, 80, 105, 130, 190, 255][i - 250]; return (g << 16) | (g << 8) | g; }
  if (i >= 10 && i <= 249) {
    const h = Math.floor((i - 10) / 10) * 15, v = i % 10;
    const bright = [1, 1, 0.65, 0.65, 0.5, 0.5, 0.3, 0.3, 0.15, 0.15][v];
    const sat = v % 2 === 0 ? 1 : 0.5;
    const c = bright * sat, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = bright - c;
    let r = 0, g = 0, b = 0;
    if (h < 60) [r, g, b] = [c, x, 0]; else if (h < 120) [r, g, b] = [x, c, 0]; else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c]; else if (h < 300) [r, g, b] = [x, 0, c]; else [r, g, b] = [c, 0, x];
    return (Math.round((r + m) * 255) << 16) | (Math.round((g + m) * 255) << 8) | Math.round((b + m) * 255);
  }
  return -1;
}

// ---------------------------------------------------------------- matris [a,b,c,d,e,f]: x'=a x+c y+e, y'=b x+d y+f
const I = [1, 0, 0, 1, 0, 0];
function mul(m, n) {
  return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
}
const T = (x, y) => [1, 0, 0, 1, x, y];
const R = (a) => [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0];
const S = (x, y) => [x, 0, 0, y, 0, 0];

function bulgeArc(p0, p1, bulge, out) {
  // Yay: iki nokta + bulge (tan(açı/4))
  const ang = 4 * Math.atan(bulge);
  const dx = p1.x - p0.x, dy = p1.y - p0.y, chord = Math.hypot(dx, dy);
  if (chord < 1e-12) return;
  const r = chord / (2 * Math.sin(ang / 2));
  const mx = (p0.x + p1.x) / 2, my = (p0.y + p1.y) / 2;
  const h = r * Math.cos(ang / 2);
  const nx = -dy / chord, ny = dx / chord;
  const cx = mx + nx * h, cy = my + ny * h;
  const a0 = Math.atan2(p0.y - cy, p0.x - cx);
  const n = Math.max(4, Math.min(64, Math.ceil(Math.abs(ang) / (Math.PI / 24))));
  for (let k = 1; k < n; k++) { const a = a0 + ang * k / n; out.push(cx + Math.abs(r) * Math.cos(a) * Math.sign(r), cy + Math.abs(r) * Math.sin(a) * Math.sign(r)); }
}

function polyPoints(verts, closed) {
  const out = [];
  const n = verts.length;
  for (let i = 0; i < n; i++) {
    const p = verts[i];
    out.push(p.x, p.y);
    const q = i + 1 < n ? verts[i + 1] : (closed ? verts[0] : null);
    if (q && p.bulge) bulgeArc(p, q, p.bulge, out);
  }
  if (closed && n > 1) out.push(verts[0].x, verts[0].y);
  return out;
}

function ellipsePts(cx, cy, mx, my, ratio, a0, a1) {
  let start = a0, end = a1;
  while (end <= start) end += Math.PI * 2;
  const full = Math.abs(end - start - Math.PI * 2) < 1e-6 || Math.abs(end - start) < 1e-9;
  if (full) { start = 0; end = Math.PI * 2; }
  const rx = Math.hypot(mx, my), rot = Math.atan2(my, mx), ry = rx * ratio;
  const n = Math.max(12, Math.min(144, Math.ceil((end - start) / (Math.PI / 36))));
  const out = [];
  const c = Math.cos(rot), s = Math.sin(rot);
  for (let k = 0; k <= n; k++) {
    const t = start + (end - start) * k / n;
    const x = rx * Math.cos(t), y = ry * Math.sin(t);
    out.push(cx + x * c - y * s, cy + x * s + y * c);
  }
  return out;
}

function deBoor(t, degree, pts, knots, weights) {
  // B-spline (gerekirse rasyonel) noktası
  const n = pts.length;
  let s = degree;
  for (; s < n; s++) if (t >= knots[s] && t <= knots[s + 1]) break;
  if (s >= n) s = n - 1;
  const d = [];
  for (let j = 0; j <= degree; j++) {
    const p = pts[s - degree + j]; const w = weights && weights.length ? weights[s - degree + j] : 1;
    d.push([p.x * w, p.y * w, w]);
  }
  for (let r = 1; r <= degree; r++) for (let j = degree; j >= r; j--) {
    const i = s - degree + j;
    const den = knots[i + degree - r + 1] - knots[i];
    const a = den === 0 ? 0 : (t - knots[i]) / den;
    for (let k = 0; k < 3; k++) d[j][k] = (1 - a) * d[j - 1][k] + a * d[j][k];
  }
  return [d[degree][0] / d[degree][2], d[degree][1] / d[degree][2]];
}

function splinePts(e) {
  const cp = e.controlPoints || [], kn = e.knots || [], deg = e.degree || 3;
  if (cp.length > deg && kn.length === cp.length + deg + 1) {
    const out = [], lo = kn[deg], hi = kn[kn.length - 1 - deg], n = Math.min(400, cp.length * 12);
    for (let k = 0; k <= n; k++) { const p = deBoor(lo + (hi - lo) * k / n, deg, cp, kn, e.weights); out.push(p[0], p[1]); }
    return out;
  }
  const fp = (e.fitPoints && e.fitPoints.length ? e.fitPoints : cp);
  if (fp.length < 2) return null;
  // Uyum noktalarından Catmull-Rom ile yumuşak eğri
  const out = [];
  for (let i = 0; i < fp.length - 1; i++) {
    const p0 = fp[Math.max(0, i - 1)], p1 = fp[i], p2 = fp[i + 1], p3 = fp[Math.min(fp.length - 1, i + 2)];
    for (let k = 0; k < 10; k++) {
      const t = k / 10, t2 = t * t, t3 = t2 * t;
      out.push(0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3));
    }
  }
  const last = fp[fp.length - 1]; out.push(last.x, last.y);
  return out;
}

function mtextLines(s) {
  return String(s || '').replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\P/g, '\n').replace(/\\[LOlo]/g, '').replace(/\\[Ff][^;\\]*?(?:\|[^;\\]*)*;/g, '')
    .replace(/\\[KkCcHhWwTtAaQq][^;\\]*;?/g, '').replace(/\\S([^;]*)[#^\/]([^;]*);/g, '$1/$2').replace(/\\[a-zA-Z]+;?/g, '')
    .replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%[cC]/g, 'Ø').replace(/%%%/g, '%').replace(/\\\\/g, '\\').replace(/\\~/g, ' ')
    .replace(/[{}]/g, '').split('\n').map((l) => l.trim());
}
const plain = (s) => String(s || '').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%[cC]/g, 'Ø').replace(/%%[uUoO]/g, '').replace(/%%%/g, '%');

// ---------------------------------------------------------------- sahne oluşturma
/**
 * @returns {{paths: Array, texts: Array, bounds: {minX,minY,maxX,maxY}, count: number}}
 * paths: {p: Float64Array (dünya koord.), col, fill, alpha, x0,y0,x1,y1}
 */
export function buildScene(db, maxPoints = 6e6) {
  const layers = new Map();
  (db.tables && db.tables.LAYER ? db.tables.LAYER.entries : []).forEach((l) => layers.set(l.name, l));
  const blocks = new Map();
  (db.tables && db.tables.BLOCK_RECORD ? db.tables.BLOCK_RECORD.entries : []).forEach((b) => blocks.set(b.name, b));
  const paths = [], texts = [];
  let points = 0;

  function resolveColor(e, layerName, inherited) {
    let idx = e.colorIndex;
    if (idx == null && e.color != null) return e.color & 0xFFFFFF;
    if (idx === 0) return inherited; // ByBlock
    if (idx == null || idx === 256) { // ByLayer
      const L = layers.get(layerName);
      if (!L) return -1;
      if (L.color != null && L.colorIndex == null) return L.color & 0xFFFFFF;
      return aciColor(Math.abs(L.colorIndex == null ? 7 : L.colorIndex));
    }
    if (idx >= 1 && idx <= 255) return aciColor(idx);
    return -1;
  }

  function addPath(arr, M, col, fill, closed, alpha) {
    if (!arr || arr.length < 4 || points > maxPoints) return;
    const n = arr.length / 2;
    const p = new Float64Array(arr.length + (closed ? 2 : 0));
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = arr[2 * i], y = arr[2 * i + 1];
      const X = M[0] * x + M[2] * y + M[4], Y = M[1] * x + M[3] * y + M[5];
      if (!isFinite(X) || !isFinite(Y)) return;
      p[2 * i] = X; p[2 * i + 1] = Y;
      if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
    }
    if (closed) { p[2 * n] = p[0]; p[2 * n + 1] = p[1]; }
    points += n;
    paths.push({ p, col, fill: !!fill, alpha: alpha == null ? 1 : alpha, x0, y0, x1, y1 });
  }

  function addText(str, x, y, h, rot, M, col, hAlign, vAlign, widthFactor) {
    if (!str || !(h > 0)) return;
    const X = M[0] * x + M[2] * y + M[4], Y = M[1] * x + M[3] * y + M[5];
    const sx = Math.hypot(M[0], M[1]), sy = Math.hypot(M[2], M[3]);
    const flip = (M[0] * M[3] - M[1] * M[2]) < 0;
    const ang = Math.atan2(M[1], M[0]) + (flip ? -rot : rot);
    const H = h * sy;
    if (!isFinite(X) || !isFinite(Y) || !isFinite(H)) return;
    const w = str.length * H * 0.6 * (widthFactor || 1);
    texts.push({ s: str, x: X, y: Y, h: H, a: ang, col, ha: hAlign || 0, va: vAlign || 0, wf: (widthFactor || 1) * (sx / (sy || 1)),
      x0: X - w - H, y0: Y - w - H, x1: X + w + H, y1: Y + w + H });
  }

  function walk(ents, M, inheritedCol, inheritedLayer, depth) {
    if (!ents || depth > 14) return;
    for (const e of ents) {
      if (points > maxPoints) return;
      try {
        if (e.isVisible === false) continue;
        // "0" katmanındaki blok içi nesneler bloğun katmanını alır
        const layerName = (e.layer === '0' && inheritedLayer) ? inheritedLayer : e.layer;
        const L = layers.get(layerName);
        if (L && (L.off || L.frozen || (L.colorIndex != null && L.colorIndex < 0))) continue;
        const col = resolveColor(e, layerName, inheritedCol);
        let Me = M;
        const ez = e.extrusionDirection && e.extrusionDirection.z;
        if (ez != null && ez < -0.5) Me = mul(M, S(-1, 1)); // ters yönlü (OCS) nesne
        switch (e.type) {
          case 'LINE': addPath([e.startPoint.x, e.startPoint.y, e.endPoint.x, e.endPoint.y], M, col); break;
          case 'LWPOLYLINE': addPath(polyPoints(e.vertices || [], !!(e.flag & 1) || !!(e.flag & 512)), Me, col); break;
          case 'POLYLINE2D': if (!(e.flag & 64)) addPath(polyPoints(e.vertices || [], !!(e.flag & 1)), Me, col); break;
          case 'POLYLINE3D': addPath(polyPoints((e.vertices || []).map((v) => ({ x: v.x, y: v.y })), !!(e.flag & 1)), M, col); break;
          case 'CIRCLE': addPath(ellipsePts(e.center.x, e.center.y, e.radius, 0, 1, 0, Math.PI * 2), Me, col); break;
          case 'ARC': addPath(ellipsePts(e.center.x, e.center.y, e.radius, 0, 1, e.startAngle, e.endAngle), Me, col); break;
          case 'ELLIPSE': addPath(ellipsePts(e.center.x, e.center.y, e.majorAxisEndPoint.x, e.majorAxisEndPoint.y, e.axisRatio, e.startAngle, e.endAngle), M, col); break;
          case 'SPLINE': addPath(splinePts(e), M, col); break;
          case 'LEADER': if (e.vertices) addPath(e.vertices.flatMap((v) => [v.x, v.y]), M, col); break;
          case 'SOLID': case 'TRACE': {
            const c = [e.corner1, e.corner2, e.corner4 || e.corner3, e.corner3].filter(Boolean);
            addPath(c.flatMap((v) => [v.x, v.y]), Me, col, true, true); break;
          }
          case '3DFACE': {
            const c = [e.corner1, e.corner2, e.corner3, e.corner4].filter(Boolean);
            addPath(c.flatMap((v) => [v.x, v.y]), M, col, false, true); break;
          }
          case 'HATCH': {
            for (const bp of e.boundaryPaths || []) {
              let arr = null;
              if (bp.vertices) arr = polyPoints(bp.vertices, true);
              else if (bp.edges) {
                arr = [];
                for (const ed of bp.edges) {
                  if (ed.start && ed.end) arr.push(ed.start.x, ed.start.y, ed.end.x, ed.end.y);
                  else if (ed.center && ed.radius != null) {
                    let a0 = ed.startAngle, a1 = ed.endAngle;
                    if (ed.isCCW === false) { const t = -a0; a0 = -a1; a1 = t; }
                    arr.push(...ellipsePts(ed.center.x, ed.center.y, ed.radius, 0, 1, a0, a1));
                  } else if (ed.center && ed.end) arr.push(...ellipsePts(ed.center.x, ed.center.y, ed.end.x, ed.end.y, ed.lengthOfMinorAxis || 1, ed.startAngle || 0, ed.endAngle || Math.PI * 2));
                  else if (ed.controlPoints) { const sp = splinePts(ed); if (sp) arr.push(...sp); }
                }
              }
              // Düz dolgu tam, desenli tarama yarı saydam alan olarak
              if (arr) addPath(arr, Me, col, true, true, e.solidFill ? 1 : 0.22);
            }
            break;
          }
          case 'TEXT': {
            const useAlign = (e.halign || e.valign) && e.endPoint && (e.endPoint.x || e.endPoint.y);
            const p = useAlign ? e.endPoint : e.startPoint;
            addText(plain(e.text), p.x, p.y, e.textHeight, e.rotation || 0, Me, col, e.halign, e.valign, e.xScale);
            break;
          }
          case 'ATTRIB': {
            if (e.flags & 1) break; // görünmez öznitelik
            const t = typeof e.text === 'object' ? e.text : e;
            const useAlign = (t.halign || t.valign) && t.endPoint && (t.endPoint.x || t.endPoint.y);
            const p = (useAlign ? t.endPoint : t.startPoint) || e.alignmentPoint;
            if (p) addText(plain(t.text), p.x, p.y, t.textHeight, t.rotation || 0, Me, col, t.halign, t.valign, t.xScale);
            break;
          }
          case 'MTEXT': {
            const lines = mtextLines(e.text).filter((l, i, a) => l.length || i < a.length - 1);
            const h = e.textHeight, ap = e.attachmentPoint || 1, gap = h * 1.66 * (e.lineSpacingFactor || 1);
            const rot = e.direction && (e.direction.x || e.direction.y) ? Math.atan2(e.direction.y, e.direction.x) : (e.rotation || 0);
            const ha = (ap - 1) % 3; // 0 sol 1 orta 2 sağ
            const row = Math.floor((ap - 1) / 3); // 0 üst 1 orta 2 alt
            const total = (lines.length - 1) * gap;
            const y0 = row === 0 ? -h : row === 1 ? total / 2 - h / 2 : total;
            const c = Math.cos(rot), s = Math.sin(rot);
            lines.forEach((l, i) => {
              const dy = y0 - i * gap;
              addText(l, e.insertionPoint.x - s * dy, e.insertionPoint.y + c * dy, h, rot, Me, col, ha === 1 ? 1 : ha === 2 ? 2 : 0, 0, 1);
            });
            break;
          }
          case 'DIMENSION': {
            const b = blocks.get(e.name);
            if (b) walk(b.entities, M, col, layerName, depth + 1);
            break;
          }
          case 'INSERT': {
            const b = blocks.get(e.name);
            if (b) {
              const bp = b.basePoint || { x: 0, y: 0 };
              const nc = Math.max(1, e.columnCount || 1), nr = Math.max(1, e.rowCount || 1);
              for (let r = 0; r < nr; r++) for (let k = 0; k < nc; k++) {
                const off = mul(R(e.rotation || 0), T(k * (e.columnSpacing || 0), r * (e.rowSpacing || 0)));
                const Mi = mul(Me, mul(T(e.insertionPoint.x, e.insertionPoint.y), mul(off, mul(R(0), mul(S(e.xScale || 1, e.yScale || 1), T(-bp.x, -bp.y))))));
                walk(b.entities, Mi, col, layerName, depth + 1);
              }
            }
            if (e.attribs) walk(e.attribs, M, col, layerName, depth + 1);
            break;
          }
          default: break; // XLINE/RAY (sonsuz), görüntü, 3B katı vb. atlanır
        }
      } catch (err) { /* hatalı tek nesne çizimi bozmasın */ }
    }
  }
  walk(db.entities || [], I, -1, null, 0);

  // Sağlam sınırlar: merkezlerin %2-98 aralığı (uzaktaki tek tük hatalı nesneler görünümü küçültmesin)
  const items = paths.length + texts.length;
  let bounds = null;
  if (items) {
    const cx = [], cy = [];
    const step = Math.max(1, Math.floor(items / 200000));
    for (let i = 0; i < paths.length; i += step) { const q = paths[i]; cx.push((q.x0 + q.x1) / 2); cy.push((q.y0 + q.y1) / 2); }
    for (let i = 0; i < texts.length; i += step) { cx.push(texts[i].x); cy.push(texts[i].y); }
    cx.sort((a, b) => a - b); cy.sort((a, b) => a - b);
    const q = (a, f) => a[Math.min(a.length - 1, Math.max(0, Math.floor(a.length * f)))];
    const ax = q(cx, 0.02), bx = q(cx, 0.98), ay = q(cy, 0.02), by = q(cy, 0.98);
    const mx = Math.max(bx - ax, 1e-6) * 0.5, my = Math.max(by - ay, 1e-6) * 0.5;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of paths) {
      const c1 = (p.x0 + p.x1) / 2, c2 = (p.y0 + p.y1) / 2;
      if (c1 < ax - mx || c1 > bx + mx || c2 < ay - my || c2 > by + my) continue;
      if (p.x0 < x0) x0 = p.x0; if (p.x1 > x1) x1 = p.x1; if (p.y0 < y0) y0 = p.y0; if (p.y1 > y1) y1 = p.y1;
    }
    for (const t of texts) {
      if (t.x < ax - mx || t.x > bx + mx || t.y < ay - my || t.y > by + my) continue;
      if (t.x < x0) x0 = t.x; if (t.x > x1) x1 = t.x; if (t.y < y0) y0 = t.y; if (t.y > y1) y1 = t.y;
    }
    if (isFinite(x0)) bounds = { minX: x0, minY: y0, maxX: x1, maxY: y1 };
  }
  // Renge göre grupla (çizimde durum değişimini azaltır)
  paths.sort((a, b) => (a.col - b.col) || (a.fill - b.fill));
  return { paths, texts, bounds, count: items, truncated: points > maxPoints, sheets: findSheets(paths, bounds) };
}

/**
 * Yan yana dizilmiş paftalar (çok uzun şerit çizim): şeridin tam yüksekliğini (ya da genişliğini) kaplayan
 * çerçeve çizgileri arasındaki bölgeler. Çerçeve yoksa şerit eşit parçalara bölünür. Şerit değilse boş.
 */
function findSheets(paths, b) {
  if (!b) return [];
  const W = b.maxX - b.minX, H = b.maxY - b.minY;
  const horiz = W / Math.max(H, 1e-12) > 2.5, vert = H / Math.max(W, 1e-12) > 2.5;
  if (!horiz && !vert) return [];
  const span = horiz ? H : W;
  const cuts = [];
  for (const p of paths) {
    const a = p.p;
    for (let i = 0; i + 3 < a.length; i += 2) {
      const dx = Math.abs(a[i + 2] - a[i]), dy = Math.abs(a[i + 3] - a[i + 1]);
      if (horiz && dy > 0.8 * span && dx < 0.01 * span) cuts.push((a[i] + a[i + 2]) / 2);
      if (vert && dx > 0.8 * span && dy < 0.01 * span) cuts.push((a[i + 1] + a[i + 3]) / 2);
    }
  }
  cuts.sort((x, y) => x - y);
  const u = [];
  for (const x of cuts) if (!u.length || x - u[u.length - 1] > 0.01 * span) u.push(x);
  const out = [];
  for (let i = 0; i + 1 < u.length; i++) if (u[i + 1] - u[i] > 0.3 * span) {
    out.push(horiz ? { minX: u[i], maxX: u[i + 1], minY: b.minY, maxY: b.maxY } : { minX: b.minX, maxX: b.maxX, minY: u[i], maxY: u[i + 1] });
  }
  if (out.length >= 2) return out;
  // Çerçeve bulunamadı: kısa kenarın 1.5 katı uzunlukta parçalar
  const len = horiz ? W : H, step = span * 1.5, n = Math.ceil(len / step), res = [];
  for (let k = 0; k < n; k++) {
    const a0 = (horiz ? b.minX : b.minY) + k * step, a1 = Math.min(a0 + step, horiz ? b.maxX : b.maxY);
    res.push(horiz ? { minX: a0, maxX: a1, minY: b.minY, maxY: b.maxY } : { minX: b.minX, maxX: b.maxX, minY: a0, maxY: a1 });
  }
  return res;
}

// ---------------------------------------------------------------- görüntüleyici
export class Viewer {
  constructor(canvas, scene) {
    this.c = canvas; this.sc = scene; this.light = false;
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.s = 1; this.tx = 0; this.ty = 0; // ekran = (x*s+tx, -y*s+ty) cihaz pikseli
    this.drawn = null; // çizildiği andaki görünüm (hareket sırasında CSS ile kaydırmak için)
    this.sheet = scene.sheets && scene.sheets.length ? 0 : -1; // -1 = tümü
    this.onSheet = null;
    this.resize(); this.fit(); this.draw();
    this.bindTouch();
    window.addEventListener('resize', () => { this.resize(); this.draw(); });
  }
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.c.style.width = w + 'px'; this.c.style.height = h + 'px';
    this.c.width = Math.round(w * this.dpr); this.c.height = Math.round(h * this.dpr);
  }
  /** Pafta göster (i = -1: tüm çizim). */
  showSheet(i) {
    const n = this.sc.sheets ? this.sc.sheets.length : 0;
    this.sheet = n ? Math.max(-1, Math.min(n - 1, i)) : -1;
    this.fit(); this.draw();
    if (this.onSheet) this.onSheet(this.sheet, n);
  }
  fit() {
    const b = this.sheet >= 0 ? this.sc.sheets[this.sheet] : this.sc.bounds; if (!b) return;
    const W = this.c.width, H = this.c.height, pad = 0.04;
    const bw = Math.max(b.maxX - b.minX, 1e-9), bh = Math.max(b.maxY - b.minY, 1e-9);
    this.s = Math.min(W * (1 - 2 * pad) / bw, H * (1 - 2 * pad) / bh);
    this.tx = W / 2 - (b.minX + bw / 2) * this.s;
    this.ty = H / 2 + (b.minY + bh / 2) * this.s;
  }
  colorCss(col) {
    let r, g, b;
    if (col < 0) { const v = this.light ? 0 : 235; r = g = b = v; }
    else {
      r = (col >> 16) & 255; g = (col >> 8) & 255; b = col & 255;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (!this.light && lum < 70) { // koyu zeminde koyu renk → aç
        if (Math.max(r, g, b) - Math.min(r, g, b) < 24) r = g = b = 235;
        else { const k = 70 / Math.max(lum, 1); r = Math.min(255, r * k + 40); g = Math.min(255, g * k + 40); b = Math.min(255, b * k + 40); }
      } else if (this.light) {
        if (Math.max(r, g, b) - Math.min(r, g, b) < 24) { const v = Math.round(255 - lum); r = g = b = Math.min(v, 90); }
        else if (lum > 105) { const k = 105 / lum; r *= k; g *= k; b *= k; }
      }
    }
    return `rgb(${r | 0},${g | 0},${b | 0})`;
  }
  setLight(on) { this.light = !!on; this.draw(); }
  draw() {
    const ctx = this.c.getContext('2d');
    const W = this.c.width, H = this.c.height, s = this.s, tx = this.tx, ty = this.ty;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = this.light ? '#ffffff' : '#1e1e1e';
    ctx.fillRect(0, 0, W, H);
    // Görünen dünya dikdörtgeni
    const vx0 = -tx / s, vx1 = (W - tx) / s, vy0 = (ty - H) / s, vy1 = ty / s;
    const minPx = 0.6 / s;
    ctx.lineWidth = Math.max(1, this.dpr * 0.6); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    let curCol = null, curFill = null, curAlpha = null, open = false;
    const flush = () => { if (!open) return; if (curFill) ctx.fill(); else ctx.stroke(); open = false; };
    for (const p of this.sc.paths) {
      if (p.x1 < vx0 || p.x0 > vx1 || p.y1 < vy0 || p.y0 > vy1) continue;
      if (p.col !== curCol || p.fill !== curFill || p.alpha !== curAlpha) {
        flush();
        curCol = p.col; curFill = p.fill; curAlpha = p.alpha;
        const css = this.colorCss(p.col);
        ctx.strokeStyle = css; ctx.fillStyle = css; ctx.globalAlpha = p.alpha;
      }
      if (!open) { ctx.beginPath(); open = true; }
      const a = p.p;
      if (p.x1 - p.x0 < minPx && p.y1 - p.y0 < minPx) { // ekranda bir pikselden küçük → nokta
        const X = a[0] * s + tx, Y = -a[1] * s + ty; ctx.rect(X, Y, 1, 1); continue;
      }
      ctx.moveTo(a[0] * s + tx, -a[1] * s + ty);
      for (let i = 2; i < a.length; i += 2) ctx.lineTo(a[i] * s + tx, -a[i + 1] * s + ty);
    }
    flush();
    ctx.globalAlpha = 1;
    // Yazılar (ekranda okunacak kadar büyükse)
    const minH = 3 * this.dpr;
    for (const t of this.sc.texts) {
      const hp = t.h * s;
      if (hp < minH) continue;
      if (t.x1 < vx0 || t.x0 > vx1 || t.y1 < vy0 || t.y0 > vy1) continue;
      ctx.save();
      ctx.translate(t.x * s + tx, -t.y * s + ty);
      ctx.rotate(-t.a);
      if (t.wf && Math.abs(t.wf - 1) > 0.02) ctx.scale(t.wf, 1);
      ctx.fillStyle = this.colorCss(t.col);
      ctx.font = `${hp * 1.25}px sans-serif`;
      ctx.textAlign = t.ha === 1 || t.ha === 4 ? 'center' : t.ha === 2 ? 'right' : 'left';
      ctx.textBaseline = t.va === 3 ? 'top' : (t.va === 2 || t.ha === 4) ? 'middle' : t.va === 1 ? 'bottom' : 'alphabetic';
      ctx.fillText(t.s, 0, 0);
      ctx.restore();
    }
    this.drawn = { s, tx, ty };
    this.c.style.transform = '';
  }
  // Hareket sırasında çizilmiş görüntüyü CSS ile taşı/ölçekle; parmak kalkınca yeniden çiz
  preview() {
    const d = this.drawn; if (!d) return;
    const k = this.s / d.s, ox = (this.tx - d.tx * k) / this.dpr, oy = (this.ty - d.ty * k) / this.dpr;
    this.c.style.transformOrigin = '0 0';
    this.c.style.transform = `translate(${ox}px,${oy}px) scale(${k})`;
  }
  bindTouch() {
    const c = this.c; let last = null, lastTap = 0, raf = 0;
    const pts = (e) => [...e.touches].map((t) => ({ x: t.clientX * this.dpr, y: t.clientY * this.dpr }));
    c.addEventListener('touchstart', (e) => {
      e.preventDefault(); last = pts(e);
      if (e.touches.length === 1) {
        const now = Date.now();
        if (now - lastTap < 300) { this.fit(); this.draw(); last = null; }
        lastTap = now;
      }
    }, { passive: false });
    c.addEventListener('touchmove', (e) => {
      e.preventDefault(); const p = pts(e);
      if (!last || p.length !== last.length) { last = p; return; }
      if (p.length === 1) { this.tx += p[0].x - last[0].x; this.ty += p[0].y - last[0].y; }
      else {
        const m0 = { x: (last[0].x + last[1].x) / 2, y: (last[0].y + last[1].y) / 2 }, m1 = { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 };
        const d0 = Math.hypot(last[0].x - last[1].x, last[0].y - last[1].y), d1 = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
        const k = d0 > 0 ? d1 / d0 : 1;
        this.tx = m1.x - (m0.x - this.tx) * k; this.ty = m1.y - (m0.y - this.ty) * k; this.s *= k;
      }
      last = p;
      cancelAnimationFrame(raf); raf = requestAnimationFrame(() => this.preview());
    }, { passive: false });
    c.addEventListener('touchend', (e) => { e.preventDefault(); last = pts(e); if (e.touches.length === 0) { cancelAnimationFrame(raf); this.draw(); } }, { passive: false });
    // Bilgisayarda deneme için fare tekerleği / sürükleme
    c.addEventListener('wheel', (e) => {
      e.preventDefault(); const k = Math.exp(-e.deltaY * 0.0015), x = e.clientX * this.dpr, y = e.clientY * this.dpr;
      this.tx = x - (x - this.tx) * k; this.ty = y - (y - this.ty) * k; this.s *= k; this.draw();
    }, { passive: false });
    let drag = null;
    c.addEventListener('mousedown', (e) => { drag = { x: e.clientX, y: e.clientY }; });
    window.addEventListener('mousemove', (e) => { if (!drag) return; this.tx += (e.clientX - drag.x) * this.dpr; this.ty += (e.clientY - drag.y) * this.dpr; drag = { x: e.clientX, y: e.clientY }; this.preview(); });
    window.addEventListener('mouseup', () => { if (drag) { drag = null; this.draw(); } });
    c.addEventListener('dblclick', () => { this.fit(); this.draw(); });
  }
  /** Yüksek çözünürlüklü PNG (PDF için): çizimin tamamı, açık (kâğıt) zemin. */
  exportPng(longSide = 4200, sheetIdx = -1) {
    const b = sheetIdx >= 0 ? this.sc.sheets[sheetIdx] : this.sc.bounds; if (!b) return null;
    const bw = b.maxX - b.minX, bh = b.maxY - b.minY;
    const W = bw >= bh ? longSide : Math.round(longSide * bw / bh), H = bw >= bh ? Math.round(longSide * bh / bw) : longSide;
    const off = document.createElement('canvas'); off.width = W; off.height = H;
    const save = { c: this.c, s: this.s, tx: this.tx, ty: this.ty, light: this.light, dpr: this.dpr, drawn: this.drawn, sheet: this.sheet };
    this.c = off; this.light = true; this.dpr = Math.max(1.5, longSide / 2400); this.sheet = sheetIdx; this.fit();
    this.draw();
    const url = off.toDataURL('image/png');
    Object.assign(this, save);
    this.draw();
    return url;
  }
}
