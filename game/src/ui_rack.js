// ui_rack.js — drawing the letter rack: big tiles with rot rings.
//
// Palette (hot red, cool cyan, dark neutral ONLY — no green/yellow/gray
// tiles, no 5x6 grid): standard tiles are dark with a cyan edge, Cryo is
// cyan-filled, Volatile is red-edged, Wild is a dashed cyan "?", Lead is
// dark with a double edge, Rotten is solid hot red. A rotten tile shows
// only its ROTTEN label at the bottom edge — its type tag is suppressed
// there, so the two can never print on top of each other.

export const TILE_PX = 96;
export const TILE_GAP = 12;

export const COLORS = {
  bg: '#0b0e12',
  panel: '#141a21',
  panel2: '#1a222b',
  cyan: '#22d3ee',
  cyanDark: '#0e7490',
  cyanDim: '#67e8f9',
  red: '#ff2d2d',
  redDark: '#7f1d1d',
  redSoft: '#ff6b6b',
  text: '#eaf6fa',
  muted: '#93a9b5',
  tileBg: '#1c2833',
  tileEdge: '#22d3ee',
};

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Rack geometry: tiles centered on the canvas width at y.
export function rackGeometry(count, y) {
  const total = count * TILE_PX + (count - 1) * TILE_GAP;
  return { x0: (1280 - total) / 2, y, tile: TILE_PX, gap: TILE_GAP };
}

export function tileRect(geo, i) {
  return { x: geo.x0 + i * (geo.tile + geo.gap), y: geo.y, w: geo.tile, h: geo.tile };
}

// Draw one tile. `selected` lifts it and glows it cyan. Rot is drawn as a
// ring + number badge at the tile's top-right corner; a rotten tile is red.
// A shielded tile (ROT SHIELD coolant) gets a small cyan shield at the
// bottom-right corner: it never ticks.
export function drawTile(ctx, tile, rect, selected, uiTime) {
  const { x, y, w, h } = rect;
  const lift = selected ? -12 : 0;
  const ty = y + lift;

  // Body.
  let bg = COLORS.tileBg;
  let edge = COLORS.tileEdge;
  let edgeWidth = 3;
  if (tile.type === 'cryo') { bg = '#0aa5c2'; edge = '#a5f3fc'; }
  if (tile.type === 'volatile') { bg = '#3d0f14'; edge = COLORS.red; edgeWidth = 4; }
  if (tile.type === 'wild') { bg = '#12202a'; edge = COLORS.cyanDim; }
  if (tile.type === 'lead') { bg = '#232a31'; edge = '#eaf6fa'; edgeWidth = 3; }
  if (tile.rotten) { bg = COLORS.red; edge = '#ffd7d7'; edgeWidth = 4; }

  ctx.save();
  if (selected) {
    ctx.shadowColor = COLORS.cyan;
    ctx.shadowBlur = 18;
  }
  roundRect(ctx, x, ty, w, h, 12);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = edgeWidth;
  ctx.strokeStyle = edge;
  if (tile.type === 'wild') ctx.setLineDash([8, 6]);
  ctx.stroke();
  ctx.setLineDash([]);
  if (tile.type === 'lead') {
    roundRect(ctx, x + 6, ty + 6, w - 12, h - 12, 8);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = edge;
    ctx.stroke();
  }
  ctx.restore();

  // Letter.
  const letter = tile.type === 'wild' ? (tile.assigned || '?') : tile.letter;
  ctx.fillStyle = tile.type === 'cryo' ? '#04222b' : tile.rotten ? '#ffffff' : COLORS.text;
  ctx.font = '900 46px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, x + w / 2, ty + h / 2 + 2);
  if (tile.type === 'wild' && tile.assigned) {
    ctx.fillStyle = COLORS.cyanDim;
    ctx.font = '700 16px Arial, sans-serif';
    ctx.fillText('WILD', x + w / 2, ty + h - 14);
  }

  // Type tag (bottom-left, tiny but >=15px at full size). A rotten tile
  // skips its tag: the ROTTEN label owns the bottom edge, and the tag
  // would print on top of it ("x2ROTTEN").
  const tag = tile.rotten ? '' : tile.type === 'standard' ? '' : tile.type === 'volatile' ? 'x2' : tile.type === 'lead' ? '+15' : tile.type === 'cryo' ? 'CRYO' : '';
  if (tag) {
    ctx.fillStyle = tile.type === 'cryo' ? '#04222b' : tile.rotten ? '#ffffff' : COLORS.cyanDim;
    ctx.font = '700 15px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(tag, x + 8, ty + h - 10);
  }
  if (tile.rotten) {
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 15px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ROTTEN', x + w / 2, ty + h - 10);
  }

  // Shield badge (bottom-right): a small cyan shield outline.
  if (tile.shielded) {
    const sx = x + w - 26;
    const sy = ty + h - 30;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(sx + 8, sy);
    ctx.lineTo(sx + 16, sy + 3);
    ctx.lineTo(sx + 16, sy + 11);
    ctx.quadraticCurveTo(sx + 16, sy + 19, sx + 8, sy + 23);
    ctx.quadraticCurveTo(sx, sy + 19, sx, sy + 11);
    ctx.lineTo(sx, sy + 3);
    ctx.closePath();
    ctx.fillStyle = 'rgba(11,14,18,0.9)';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = COLORS.cyan;
    ctx.stroke();
    ctx.restore();
  }

  // Rot ring + number badge (top-right corner).
  const bx = x + w - 20;
  const by = ty + 20;
  const br = 17;
  ctx.save();
  ctx.beginPath();
  ctx.arc(bx, by, br, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(11,14,18,0.92)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = tile.rotten ? COLORS.red : tile.type === 'cryo' ? COLORS.cyan : '#2a3947';
  ctx.stroke();
  if (!tile.rotten && tile.type !== 'cryo' && tile.maxRot !== Infinity) {
    const frac = Math.max(0, tile.rot / tile.maxRot);
    ctx.beginPath();
    ctx.arc(bx, by, br, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
    ctx.strokeStyle = tile.rot <= 1 ? COLORS.red : COLORS.cyan;
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  if (tile.type === 'cryo') {
    // Snowflake mark: six spokes.
    ctx.strokeStyle = COLORS.cyan;
    ctx.lineWidth = 2.5;
    for (let a = 0; a < 6; a++) {
      const ang = (a * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(bx - Math.cos(ang) * 8, by - Math.sin(ang) * 8);
      ctx.lineTo(bx + Math.cos(ang) * 8, by + Math.sin(ang) * 8);
      ctx.stroke();
    }
  } else {
    const pulse = tile.rot === 1 && !tile.rotten ? 0.6 + 0.4 * Math.sin(uiTime * 6) : 1;
    ctx.fillStyle = tile.rotten ? COLORS.red : tile.rot <= 1 ? `rgba(255,45,45,${pulse})` : COLORS.text;
    ctx.font = '900 20px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(tile.rot), bx, by + 1);
  }
  ctx.restore();
}

// Staircase step: how far each cooler tile climbs away from the melt line.
export const STAIR_STEP = 7;

// Draw the whole rack; returns hit rects [{x,y,w,h,tile}] for clicks.
// opts.staircase: order the rack hottest -> coolest as a staircase climbing
// away from the red MELT LINE (the hottest tile sits lowest, nearest the
// line; rotten tiles sit on it). opts.meltLine draws that line + label.
export function drawRack(ctx, rack, selectedIds, geo, uiTime, opts = {}) {
  const hits = [];
  const step = opts.staircase ? STAIR_STEP : 0;
  const n = rack.length;
  // Display order: hottest first (lowest rot; rotten = 0; cryo = coolest).
  // Stable: ties keep rack order.
  const order = rack.map((tile, i) => ({ tile, i }))
    .sort((a, b) => {
      const ra = a.tile.rotten ? 0 : a.tile.type === 'cryo' ? Infinity : a.tile.rot;
      const rb = b.tile.rotten ? 0 : b.tile.type === 'cryo' ? Infinity : b.tile.rot;
      if (ra !== rb) return ra - rb;
      return a.i - b.i;
    });
  order.forEach(({ tile }, pos) => {
    // Display position sets x: hottest tile leftmost, coolest rightmost.
    const rect = tileRect(geo, pos);
    // Hottest tile (pos 0) sits lowest, nearest the melt line; each cooler
    // tile climbs one step up the staircase.
    rect.y = geo.y + (n - 1 - pos) * step;
    drawTile(ctx, tile, rect, selectedIds.has(tile.id), uiTime);
    hits.push({ ...rect, y: rect.y - 12, h: rect.h + 12, tile });
  });
  if (opts.meltLine) {
    const total = n * geo.tile + (n - 1) * geo.gap;
    const lineY = geo.y + geo.tile + (n - 1) * step + 10;
    ctx.save();
    ctx.strokeStyle = COLORS.red;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(geo.x0 - 8, lineY);
    ctx.lineTo(geo.x0 + total + 8, lineY);
    ctx.stroke();
    ctx.fillStyle = COLORS.redSoft;
    ctx.font = '900 15px Arial, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('MELT LINE', geo.x0 + total + 8, lineY - 8);
    ctx.restore();
  }
  return hits;
}
