// Canvas-based UI panels that live in 3D space (VR-friendly: big targets,
// high-contrast text, raycast hover/click from controllers, hands or mouse).
import * as THREE from 'three';

export const C = {
  bg: '#0f1720', card: '#18232f', card2: '#1f2d3b', line: '#2b3b4c', text: '#eef3f8', dim: '#9fb0c2',
  accent: '#2f9be8', accent2: '#5cc8ff', ok: '#33b36b', warn: '#f2a33a', bad: '#e5484d', nhs: '#005eb8', coach: '#b48cff',
};

export class Panel {
  constructor({ w = 1280, h = 800, worldWidth = 0.7, transparent = false } = {}) {
    this.w = w; this.h = h;
    this.canvas = document.createElement('canvas'); this.canvas.width = w; this.canvas.height = h;
    this.ctx = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8; this.tex.minFilter = THREE.LinearMipmapLinearFilter;
    const geo = new THREE.PlaneGeometry(worldWidth, (worldWidth * h) / w);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false, transparent, side: THREE.FrontSide }));
    this.mesh.userData.panel = this;
    this.hits = []; this.hover = null; this.dirty = true; this.render = null;
  }
  invalidate() { this.dirty = true; }
  draw() {
    if (!this.dirty || !this.render) return;
    this.dirty = false;
    const ctx = this.ctx; ctx.save(); ctx.clearRect(0, 0, this.w, this.h);
    this.hits = [];
    this.render(this.api());
    ctx.restore();
    this.tex.needsUpdate = true;
  }
  _px(uv) { return { x: uv.x * this.w, y: (1 - uv.y) * this.h }; }
  _hit(p) { for (let i = this.hits.length - 1; i >= 0; i--) { const h = this.hits[i]; if (p.x >= h.x && p.x <= h.x + h.w && p.y >= h.y && p.y <= h.y + h.h) return h; } return null; }
  pointerMove(uv) { const h = this._hit(this._px(uv)); const id = h ? h.id : null; if (id !== this.hover) { this.hover = id; this.invalidate(); } }
  pointerLeave() { if (this.hover) { this.hover = null; this.invalidate(); } }
  click(uv) { const h = this._hit(this._px(uv)); if (h && !h.disabled && h.onClick) { h.onClick(); this.invalidate(); return true; } return false; }

  api() {
    const ctx = this.ctx, panel = this;
    const rr = (x, y, w, h, r) => { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); };
    const font = (size, weight = 'normal') => `${weight} ${size}px "Segoe UI", Roboto, Arial, sans-serif`;
    const api = {
      ctx, w: this.w, h: this.h,
      rect(x, y, w, h, { fill, stroke, r = 10, lw = 2 } = {}) { rr(x, y, w, h, r); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); } },
      text(s, x, y, { size = 24, color = C.text, weight = 'normal', align = 'left', baseline = 'alphabetic', maxW } = {}) {
        ctx.font = font(size, weight); ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = baseline;
        let str = String(s);
        if (maxW) while (ctx.measureText(str).width > maxW && str.length > 3) str = str.slice(0, -2) + '…';
        ctx.fillText(str, x, y);
      },
      wrap(s, x, y, maxW, { size = 22, lineH = 1.3, color = C.text, weight = 'normal', maxLines = 99 } = {}) {
        ctx.font = font(size, weight); ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        const words = String(s).split(' '); let line = '', yy = y, n = 0;
        for (const wd of words) {
          const test = line ? line + ' ' + wd : wd;
          if (ctx.measureText(test).width > maxW && line) { if (n === maxLines - 1) { ctx.fillText(line + '…', x, yy); return yy - y + size * lineH; } ctx.fillText(line, x, yy); line = wd; yy += size * lineH; n++; } else line = test;
        }
        if (line) { ctx.fillText(line, x, yy); yy += size * lineH; }
        return yy - y;
      },
      measureWrap(s, maxW, { size = 22, lineH = 1.3, weight = 'normal' } = {}) {
        ctx.font = font(size, weight); const words = String(s).split(' '); let line = '', lines = 1;
        for (const wd of words) { const test = line ? line + ' ' + wd : wd; if (ctx.measureText(test).width > maxW && line) { lines++; line = wd; } else line = test; }
        return lines * size * lineH;
      },
      button(id, x, y, w, h, label, onClick, { sub, disabled, tone = 'normal', selected, size = 24, badge, align = 'left' } = {}) {
        const hov = panel.hover === id && !disabled;
        const base = tone === 'primary' ? C.accent : tone === 'danger' ? C.bad : tone === 'ok' ? C.ok : tone === 'ghost' ? 'rgba(255,255,255,0.04)' : C.card2;
        rr(x, y, w, h, 12);
        ctx.fillStyle = selected ? C.accent : base; ctx.globalAlpha = disabled ? 0.35 : 1; ctx.fill();
        if (hov) { ctx.strokeStyle = C.accent2; ctx.lineWidth = 4; ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill(); }
        const tx = align === 'center' ? x + w / 2 : x + 18;
        ctx.font = font(size, '600'); ctx.fillStyle = C.text; ctx.textAlign = align; ctx.textBaseline = 'middle';
        let lab = label; while (ctx.measureText(lab).width > w - 36 && lab.length > 4) lab = lab.slice(0, -2) + '…';
        ctx.fillText(lab, tx, sub ? y + h * 0.36 : y + h / 2);
        if (sub) { ctx.font = font(Math.round(size * 0.72)); ctx.fillStyle = selected ? '#e8f4ff' : C.dim; let sb = sub; while (ctx.measureText(sb).width > w - 36 && sb.length > 4) sb = sb.slice(0, -2) + '…'; ctx.fillText(sb, tx, y + h * 0.72); }
        if (badge) { ctx.font = font(18, 'bold'); const bw = ctx.measureText(badge).width + 16; rr(x + w - bw - 8, y + 8, bw, 26, 13); ctx.fillStyle = badge === '✓' ? C.ok : C.warn; ctx.fill(); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(badge, x + w - bw / 2 - 8, y + 21); }
        ctx.globalAlpha = 1;
        panel.hits.push({ id, x, y, w, h, onClick, disabled });
      },
      hit(id, x, y, w, h, onClick) { panel.hits.push({ id, x, y, w, h, onClick }); },
      hovered: (id) => panel.hover === id,
    };
    return api;
  }
}

// Subtitle / speech bubble that floats near a speaker and faces the viewer.
export class Subtitle {
  constructor() {
    this.panel = new Panel({ w: 1000, h: 240, worldWidth: 0.5, transparent: true });
    this.mesh = this.panel.mesh; this.mesh.visible = false; this.mesh.renderOrder = 10;
    this.mesh.material.depthTest = false;
    this.timer = 0; this.who = ''; this.text = '';
    this.panel.render = (ui) => {
      const h = Math.min(230, 70 + ui.measureWrap(this.text, 930, { size: 32 }));
      ui.rect(10, 240 - h - 5, 980, h, { fill: 'rgba(10,16,24,0.86)', stroke: this.who === 'patient' ? '#5cc8ff' : '#b48cff', r: 20 });
      ui.text(this.label, 36, 240 - h + 36, { size: 24, color: this.who === 'patient' ? '#5cc8ff' : '#c9a8ff', weight: 'bold' });
      ui.wrap(this.text, 36, 240 - h + 76, 930, { size: 32, maxLines: 4 });
    };
  }
  show(label, text, who, dur) { this.label = label; this.text = text; this.who = who; this.timer = dur + 2.5; this.mesh.visible = true; this.panel.invalidate(); }
  update(dt, camera, anchor) {
    if (!this.mesh.visible) return;
    this.timer -= dt; if (this.timer <= 0) { this.mesh.visible = false; return; }
    if (anchor) this.mesh.position.copy(anchor);
    const cp = camera.getWorldPosition(new THREE.Vector3());
    this.mesh.lookAt(cp);
    this.panel.draw();
  }
}
