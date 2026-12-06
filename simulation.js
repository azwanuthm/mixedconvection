export function tempToRGB(tempC) {
  const t = Math.max(5, Math.min(150, tempC));
  const stops = [
    { temp: 5,   r: 37,  g: 99,  b: 235 },
    { temp: 25,  r: 100, g: 116, b: 139 },
    { temp: 55,  r: 234, g: 179, b: 8   },
    { temp: 95,  r: 249, g: 115, b: 22  },
    { temp: 150, r: 220, g: 38,  b: 38  }
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i], b = stops[i + 1];
    if (t >= a.temp && t <= b.temp) {
      const f = (t - a.temp) / (b.temp - a.temp);
      return {
        r: Math.round(a.r + f * (b.r - a.r)),
        g: Math.round(a.g + f * (b.g - a.g)),
        b: Math.round(a.b + f * (b.b - a.b))
      };
    }
  }
  return { r: 220, g: 38, b: 38 };
}

function ambientBgColor(Tinf) {
  const t = Math.max(5, Math.min(150, Tinf));
  const stops = [
    { temp: 5,   r: 224, g: 242, b: 254 },
    { temp: 25,  r: 248, g: 250, b: 252 },
    { temp: 65,  r: 254, g: 249, b: 231 },
    { temp: 110, r: 254, g: 235, b: 220 },
    { temp: 150, r: 254, g: 226, b: 226 }
  ];
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i], b = stops[i + 1];
    if (t >= a.temp && t <= b.temp) {
      const f = (t - a.temp) / (b.temp - a.temp);
      return `rgb(${Math.round(a.r + f * (b.r - a.r))}, ${Math.round(a.g + f * (b.g - a.g))}, ${Math.round(a.b + f * (b.b - a.b))})`;
    }
  }
  return 'rgb(248, 250, 252)';
}

function getPlateBLFrac(progress, maxFrac) {
  const p = Math.max(0, Math.min(1, progress));
  return maxFrac * Math.pow(p, 0.35);
}

export class MixedConvectionSim {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.params = null;
    this.results = null;
    this.options = { showCallouts: true, showBL: true, isPaused: false, quizMode: false };
    this.time = 0;
    this.pointer = { active: false, x: 0, y: 0 };

    this.initParticles(220);
    this.resize();
    window.addEventListener('resize', () => this.resize());

    this.canvas.addEventListener('mousemove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.pointer.active = true;
      this.pointer.x = e.clientX - rect.left;
      this.pointer.y = e.clientY - rect.top;
    });
    this.canvas.addEventListener('mouseleave', () => {
      this.pointer.active = false;
    });
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.canvas.width = rect.width;
      this.canvas.height = rect.height;
    }
  }

  spawnParticle(geom) {
    let x = Math.random(), y = Math.random();
    if (geom === 'plate') x = 0.27 + Math.random() * 0.65;
    return { x, y, vx: 0, vy: 0, tempFrac: 0 };
  }

  initParticles(count) {
    this.particles = Array.from({ length: count }, () => this.spawnParticle('plate'));
  }

  updateState(params, results, options) {
    const geomChanged = !this.params || this.params.geometry !== params.geometry;
    this.params = params;
    this.results = results;
    this.options = options;
    if (geomChanged) {
      this.particles = Array.from({ length: 220 }, () => this.spawnParticle(params.geometry));
    }
  }

  // Profil halaju bersih pada plat menegak: gabungan paksaan + apungan
  plateVelocityProfile(eta, params, res) {
    const forcedDir = params.flowDir === 'up' ? 1 : -1;
    const buoyDir = res.dT >= 0 ? 1 : -1;
    // Profil paksaan Blasius ringkas: u_F / V_inf ~ sin(pi/2 * eta)
    const uForced = forcedDir * params.velocity * Math.sin(Math.min(1, eta) * Math.PI * 0.5);
    // Profil apungan: u_N ~ eta * (1 - eta)^2
    const uNatural = buoyDir * res.uBuoy * ((eta * Math.pow(1 - eta, 2)) / 0.148) * 1.45;
    return uForced + uNatural;
  }

  sampleField(mx, my, W, H) {
    const { params, results } = this;
    const nx = mx / W, ny = my / H;
    const isZero = Math.abs(results.dT) < 0.1;

    if (params.geometry === 'plate') {
      const px = 0.25;
      if (nx < px - 0.015) return { temp: params.Tinf, vel: 0, zone: 'Zon Penebat (Belakang Plat)' };
      if (nx >= px - 0.015 && nx <= px + 0.008 && ny >= 0.14 && ny <= 0.86) {
        return { temp: params.Ts, vel: 0, zone: 'Permukaan Plat (u = 0)' };
      }
      const dist = nx - 0.255;
      const inY = ny >= 0.14 && ny <= 0.86;
      const netUp = params.flowDir === 'up';
      const progress = netUp ? (0.86 - ny) / 0.72 : (ny - 0.14) / 0.72;
      const maxBL = results.hasReversal ? 0.23 : 0.18;
      const blW = getPlateBLFrac(progress, maxBL);

      if (inY && dist > 0 && dist < blW) {
        const eta = dist / Math.max(0.005, blW);
        const etaT = Math.min(1, eta / Math.max(0.18, results.blRatio));
        const tempFrac = isZero ? 0 : Math.pow(1 - etaT, 2);
        const uNet = this.plateVelocityProfile(eta, params, results);
        const forcedDir = params.flowDir === 'up' ? 1 : -1;
        const isReversed = (uNet * forcedDir) < -0.01;
        return {
          temp: params.Tinf + tempFrac * (params.Ts - params.Tinf),
          vel: Math.abs(uNet),
          zone: isReversed ? 'Zon Aliran Balik (Flow Reversal!)' : 'Lapisan Sempadan Campuran'
        };
      }
      return { temp: params.Tinf, vel: params.velocity, zone: 'Aliran Bebas Paksaan (V∞)' };
    } else {
      // Silinder & Sfera (aliran melintang dari kiri ke kanan)
      const cx = 0.42, cy = 0.52;
      const aspect = W / H;
      const dx = (nx - cx) * aspect, dy = ny - cy;
      const rNorm = (params.geometry === 'sphere' ? 0.115 : 0.10) * Math.min(1, aspect);
      const dist = Math.hypot(dx, dy);
      if (dist <= rNorm) {
        return { temp: params.Ts, vel: 0, zone: params.geometry === 'sphere' ? 'Pepejal Sfera (T_s)' : 'Pepejal Silinder (T_s)' };
      }

      // Lencongan kepulan di belakang objek mengikut Ri
      const deflectSlope = isZero ? 0 : (results.dT > 0 ? -1 : 1) * Math.min(0.85, Math.pow(results.Ri, 0.35) * 0.42);
      if (nx > cx) {
        const wakeY = cy + (nx - cx) * deflectSlope;
        const distWake = Math.abs(ny - wakeY);
        const wakeHalf = 0.10 + (nx - cx) * 0.18;
        if (distWake < wakeHalf && !isZero) {
          const f = Math.exp(-3 * Math.pow(distWake / wakeHalf, 2));
          return {
            temp: params.Tinf + f * 0.72 * (params.Ts - params.Tinf),
            vel: Math.hypot(params.velocity * 0.85, results.uBuoy * f),
            zone: 'Kepulan Terma Terlencong (Wake)'
          };
        }
      }
      if (dist < rNorm + 0.08 && !isZero) {
        const f = Math.pow(1 - (dist - rNorm) / 0.08, 2);
        return {
          temp: params.Tinf + f * (params.Ts - params.Tinf),
          vel: params.velocity * (0.4 + 0.6 * (1 - f)),
          zone: 'Lapisan Sempadan Permukaan'
        };
      }
      return { temp: params.Tinf, vel: params.velocity, zone: 'Aliran Melintang Bebas (V∞)' };
    }
  }

  draw() {
    const { ctx, canvas, params, results, options } = this;
    if (!params || !results || canvas.width === 0) return;
    if (!options.isPaused) this.time += 0.025;

    const W = canvas.width, H = canvas.height;

    // 1. Latar Belakang Cerah Dinamik ikut T_inf
    ctx.fillStyle = ambientBgColor(params.Tinf);
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1;
    const step = 36;
    ctx.beginPath();
    for (let gx = 0; gx < W; gx += step) { ctx.moveTo(gx, 0); ctx.lineTo(gx, H); }
    for (let gy = 0; gy < H; gy += step) { ctx.moveTo(0, gy); ctx.lineTo(W, gy); }
    ctx.stroke();

    const isHot = results.dT > 0;
    const isZero = Math.abs(results.dT) < 0.1;
    const surfRGB = tempToRGB(params.Ts);
    const surfColor = `rgb(${surfRGB.r}, ${surfRGB.g}, ${surfRGB.b})`;
    const glowColor = `rgba(${surfRGB.r}, ${surfRGB.g}, ${surfRGB.b}, ${isZero ? 0 : 0.28})`;
    const glowZero = `rgba(${surfRGB.r}, ${surfRGB.g}, ${surfRGB.b}, 0)`;

    // 2. Lukis Geometri, Kontur Haba & Lapisan Sempadan
    ctx.save();
    if (params.geometry === 'plate') {
      const px = W * 0.25, py1 = H * 0.14, py2 = H * 0.86;
      const netUp = params.flowDir === 'up';
      const startY = netUp ? py2 : py1;
      const endY = netUp ? py1 : py2;
      const maxBL = W * (results.hasReversal ? 0.23 : 0.18);

      // Penebat di belakang plat
      ctx.fillStyle = 'rgba(203, 213, 225, 0.45)';
      ctx.fillRect(0, 0, px - 10, H);

      // Kontur haba melengkung
      if (!isZero) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(px + 4, startY);
        for (let i = 0; i <= 50; i++) {
          const p = i / 50;
          const y = startY + p * (endY - startY);
          const x = px + 4 + getPlateBLFrac(p, maxBL) * 1.12;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(px + 4, endY);
        ctx.closePath();
        const grad = ctx.createLinearGradient(px + 4, 0, px + 4 + maxBL * 1.12, 0);
        grad.addColorStop(0, glowColor);
        grad.addColorStop(1, glowZero);
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.restore();
      }

      if (options.showBL) {
        ctx.strokeStyle = results.hasReversal ? '#e11d48' : '#d97706';
        ctx.setLineDash([6, 4]); ctx.lineWidth = 2.1;
        ctx.beginPath();
        for (let i = 0; i <= 60; i++) {
          const p = i / 60;
          const y = startY + p * (endY - startY);
          const x = px + 4 + getPlateBLFrac(p, maxBL);
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke(); ctx.setLineDash([]);

        const midBL = getPlateBLFrac(0.5, maxBL);
        this.drawSectionLine(px + 4, H * 0.50, px + 4 + midBL, H * 0.50, 'A', "A'");
      }

      ctx.fillStyle = surfColor;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)'; ctx.lineWidth = 1.5;
      ctx.fillRect(px - 10, py1, 14, py2 - py1);
      ctx.strokeRect(px - 10, py1, 14, py2 - py1);
    } else {
      // Silinder Mendatar atau Sfera (Aliran Melintang Kiri -> Kanan)
      const cx = W * 0.42, cy = H * 0.52;
      const r = Math.min(W, H) * (params.geometry === 'sphere' ? 0.115 : 0.10);
      const deflectSlope = isZero ? 0 : (isHot ? -1 : 1) * Math.min(0.85, Math.pow(results.Ri, 0.35) * 0.42);

      // Kontur kepulan terlencong di belakang objek
      if (!isZero) {
        const wakeLen = W * 0.42;
        const endX = cx + wakeLen;
        const endY = cy + wakeLen * deflectSlope;
        const grad = ctx.createLinearGradient(cx, cy, endX, endY);
        grad.addColorStop(0, glowColor);
        grad.addColorStop(1, glowZero);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(cx, cy - r * 1.1);
        ctx.lineTo(endX, endY - r * 2.1);
        ctx.lineTo(endX, endY + r * 2.1);
        ctx.lineTo(cx, cy + r * 1.1);
        ctx.closePath();
        ctx.fill();
      }

      if (options.showBL) {
        this.drawSectionLine(cx, cy - r, cx, cy - r - H * 0.16, 'A', "A'");
      }

      // Lukis Silinder (2D keratan dengan kilauan) atau Sfera (3D radial highlight)
      if (params.geometry === 'sphere') {
        const sGrad = ctx.createRadialGradient(cx - r * 0.32, cy - r * 0.32, r * 0.12, cx, cy, r);
        sGrad.addColorStop(0, '#ffffff');
        sGrad.addColorStop(0.28, surfColor);
        sGrad.addColorStop(1, 'rgba(15, 23, 42, 0.78)');
        ctx.fillStyle = sGrad;
      } else {
        ctx.fillStyle = surfColor;
      }
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.38)'; ctx.lineWidth = 2; ctx.stroke();

      // Label geometri di tengah objek
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.font = 'bold 10px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(params.geometry === 'sphere' ? 'SFERA' : 'PAIP', cx, cy - 6);
      ctx.fillText(`D=${params.size.toFixed(2)}m`, cx, cy + 7);
    }
    ctx.restore();

    // 3. Kemas Kini & Lukis Zarah dengan Ekor Halaju Terhad
    const deflectSlope = isZero ? 0 : (isHot ? -1 : 1) * Math.min(0.85, Math.pow(results.Ri, 0.35) * 0.42);
    for (const p of this.particles) {
      if (!options.isPaused) {
        let vx = 0, vy = 0;

        if (params.geometry === 'plate') {
          const dist = p.x - 0.255;
          const inY = p.y >= 0.14 && p.y <= 0.86;
          const netUp = params.flowDir === 'up';
          const progress = netUp ? (0.86 - p.y) / 0.72 : (p.y - 0.14) / 0.72;
          const maxBL = results.hasReversal ? 0.23 : 0.18;
          const blW = getPlateBLFrac(progress, maxBL);

          if (inY && dist > 0 && dist < blW) {
            const eta = dist / Math.max(0.005, blW);
            const uNet = this.plateVelocityProfile(eta, params, results);
            // Skala halaju ke koordinat kanvas (positif = naik = -y)
            const vScaled = Math.max(-0.009, Math.min(0.009, uNet * 0.0042));
            vy = -vScaled;
            vx = (results.hasReversal && Math.abs(uNet) < 0.08) ? Math.sin(this.time * 5 + p.y * 25) * 0.0014 : -0.0002;
            p.tempFrac += (Math.pow(1 - eta, 1.5) - p.tempFrac) * 0.14;
          } else {
            const forcedDir = params.flowDir === 'up' ? -1 : 1;
            vy = forcedDir * Math.min(0.0085, 0.0008 + params.velocity * 0.0038);
            vx = 0;
            p.tempFrac *= 0.94;
          }
          if (p.x < 0.26) p.x = 0.262;
        } else {
          // Silinder & Sfera: aliran melintang (kiri -> kanan) + lencongan apungan
          const cx = 0.42, cy = 0.52;
          const aspect = W / H;
          const dx = (p.x - cx) * aspect, dy = p.y - cy;
          const rNorm = (params.geometry === 'sphere' ? 0.115 : 0.10) * Math.min(1, aspect);
          const dist = Math.hypot(dx, dy);

          const baseVx = Math.min(0.0085, 0.0007 + params.velocity * 0.0036);
          vx = baseVx;
          vy = 0;

          if (dist < rNorm + 0.09) {
            p.tempFrac += (1 - p.tempFrac) * 0.16;
          } else {
            p.tempFrac *= 0.975;
          }

          // Lencongan apungan dalam kepulan belakang objek
          if (p.x > cx && !isZero) {
            vy = baseVx * deflectSlope * (0.25 + p.tempFrac * 1.1);
            if (results.Re > 2000 && p.tempFrac > 0.2) {
              vy += Math.sin(this.time * 5 + p.x * 24) * 0.0012;
            }
          }

          // Halangan pepejal (gelongsor mengelilingi bulatan)
          const minR = rNorm + 0.016;
          if (dist < minR && dist > 0.0001) {
            const nx = dx / dist, ny = dy / dist;
            p.x = cx + (nx * minR) / aspect;
            p.y = cy + ny * minR;
            vy += (dy >= 0 ? 1 : -1) * baseVx * 0.85;
          }
        }

        p.vx = vx; p.vy = vy;
        p.x += vx; p.y += vy;

        // Kitar semula zarah
        if (p.y < 0.02 || p.y > 0.98 || p.x < 0.02 || p.x > 0.93) {
          if (params.geometry === 'plate') {
            p.x = 0.265 + Math.random() * 0.64;
            p.y = params.flowDir === 'up' ? (0.88 + Math.random() * 0.09) : (0.03 + Math.random() * 0.09);
          } else {
            p.x = 0.03 + Math.random() * 0.08;
            p.y = 0.08 + Math.random() * 0.84;
          }
          p.tempFrac = 0; p.vx = 0; p.vy = 0;
        }
      }

      const localT = params.Tinf + p.tempFrac * (params.Ts - params.Tinf);
      const pRGB = tempToRGB(localT);
      const pColor = `rgba(${pRGB.r}, ${pRGB.g}, ${pRGB.b}, ${0.48 + p.tempFrac * 0.52})`;
      const px = p.x * W, py = p.y * H;

      let dxPx = p.vx * W * 10, dyPx = p.vy * H * 10;
      const len = Math.hypot(dxPx, dyPx);
      if (len > 18) { dxPx = (dxPx / len) * 18; dyPx = (dyPx / len) * 18; }

      ctx.strokeStyle = pColor; ctx.lineWidth = 2.1; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(px - dxPx, py - dyPx); ctx.lineTo(px, py); ctx.stroke();
      ctx.fillStyle = pColor;
      ctx.beginPath(); ctx.arc(px, py, 2.0, 0, Math.PI * 2); ctx.fill();
    }

    this.drawColorBar(W, H, params);
    this.drawForceVectors(W, H, params, results, isHot, isZero);
    if (options.showCallouts) this.drawFloatingCards(W, H, params, results, isHot, isZero, options.quizMode);
    if (this.pointer.active) this.drawProbe(this.pointer.x, this.pointer.y, W, H);
  }

  drawSectionLine(x1, y1, x2, y2, labelA, labelB) {
    const { ctx } = this;
    ctx.save();
    ctx.strokeStyle = '#4f46e5'; ctx.lineWidth = 1.6; ctx.setLineDash([5, 3]);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#4f46e5'; ctx.font = 'bold 10px Inter, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(labelA, x1, y1 - 6);
    ctx.fillText(labelB, x2, y2 - 6);
    ctx.restore();
  }

  drawProbe(mx, my, W, H) {
    const { ctx } = this;
    const sample = this.sampleField(mx, my, W, H);
    ctx.save();
    ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(mx, my, 6, 0, Math.PI * 2);
    ctx.moveTo(mx - 10, my); ctx.lineTo(mx + 10, my);
    ctx.moveTo(mx, my - 10); ctx.lineTo(mx, my + 10);
    ctx.stroke();

    const boxW = 178, boxH = 52;
    const bx = mx + 14 + boxW > W - 40 ? mx - boxW - 14 : mx + 14;
    const by = my - boxH - 10 < 8 ? my + 14 : my - boxH - 10;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
    ctx.beginPath(); ctx.roundRect(bx, by, boxW, boxH, 7); ctx.fill(); ctx.stroke();

    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillStyle = '#38bdf8'; ctx.font = 'bold 9.5px Inter, sans-serif';
    ctx.fillText('PROB PENGUKUR MAYA', bx + 9, by + 6);
    ctx.fillStyle = '#f8fafc'; ctx.font = 'bold 11px ui-monospace, monospace';
    ctx.fillText(`T = ${sample.temp.toFixed(1)}°C | V ≈ ${sample.vel.toFixed(2)} m/s`, bx + 9, by + 20);
    ctx.fillStyle = '#cbd5e1'; ctx.font = '9.5px Inter, sans-serif';
    ctx.fillText(sample.zone, bx + 9, by + 36);
    ctx.restore();
  }

  drawColorBar(W, H, params) {
    const { ctx } = this;
    const barW = 10, barH = 140;
    const x = W - 26, y = H / 2 - barH / 2;
    const grad = ctx.createLinearGradient(0, y, 0, y + barH);
    grad.addColorStop(0.0, 'rgb(220, 38, 38)');
    grad.addColorStop(0.38, 'rgb(249, 115, 22)');
    grad.addColorStop(0.65, 'rgb(234, 179, 8)');
    grad.addColorStop(0.86, 'rgb(100, 116, 139)');
    grad.addColorStop(1.0, 'rgb(37, 99, 235)');

    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.strokeStyle = 'rgba(148,163,184,0.4)';
    ctx.beginPath(); ctx.roundRect(x - 16, y - 20, 38, barH + 40, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = grad; ctx.fillRect(x, y, barW, barH);
    ctx.strokeStyle = 'rgba(15,23,42,0.25)'; ctx.strokeRect(x, y, barW, barH);

    ctx.fillStyle = '#334155'; ctx.font = 'bold 9px Inter, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('150°C', x + 3, y - 7);
    ctx.fillText('5°C', x + 3, y + barH + 13);

    const markY = (temp) => y + barH * (1 - (Math.max(5, Math.min(150, temp)) - 5) / 145);
    ctx.fillStyle = '#dc2626'; ctx.fillRect(x - 4, markY(params.Ts) - 1.5, barW + 8, 3);
    ctx.fillStyle = '#2563eb'; ctx.fillRect(x - 4, markY(params.Tinf) - 1.5, barW + 8, 3);
    ctx.restore();
  }

  drawForceVectors(W, H, params, res, isHot, isZero) {
    const { ctx } = this;
    const bx = 12, by = 12, bw = 152, bh = 58;
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 8); ctx.fill(); ctx.stroke();

    ctx.font = 'bold 9px Inter, sans-serif'; ctx.fillStyle = '#475569'; ctx.textAlign = 'left';
    ctx.fillText('VEKTOR ALIRAN & DAYA', bx + 8, by + 13);

    // 1. V_inf (Paksaan)
    if (params.geometry === 'plate') {
      if (params.flowDir === 'up') this.drawMiniArrow(bx + 18, by + 46, bx + 18, by + 22, '#4f46e5');
      else this.drawMiniArrow(bx + 18, by + 22, bx + 18, by + 46, '#4f46e5');
    } else {
      this.drawMiniArrow(bx + 10, by + 34, bx + 30, by + 34, '#4f46e5');
    }
    ctx.fillStyle = '#4f46e5'; ctx.font = 'bold 9.5px monospace';
    ctx.fillText('V∞', bx + 34, by + 38);

    // 2. F_b (Apungan)
    if (isZero) {
      ctx.fillStyle = '#94a3b8'; ctx.fillText('Fb=0', bx + 64, by + 38);
    } else if (isHot) {
      this.drawMiniArrow(bx + 70, by + 46, bx + 70, by + 22, '#dc2626');
      ctx.fillStyle = '#dc2626'; ctx.fillText('Fb', bx + 78, by + 38);
    } else {
      this.drawMiniArrow(bx + 70, by + 22, bx + 70, by + 46, '#2563eb');
      ctx.fillStyle = '#2563eb'; ctx.fillText('Fb', bx + 78, by + 38);
    }

    // 3. Graviti g
    this.drawMiniArrow(bx + 114, by + 22, bx + 114, by + 46, '#475569');
    ctx.fillStyle = '#334155'; ctx.fillText('g', bx + 122, by + 38);
    ctx.restore();
  }

  drawMiniArrow(x1, y1, x2, y2, color) {
    const { ctx } = this;
    const head = 5, angle = Math.atan2(y2 - y1, x2 - x1);
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - head * Math.cos(angle - Math.PI / 6), y2 - head * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(x2 - head * Math.cos(angle + Math.PI / 6), y2 - head * Math.sin(angle + Math.PI / 6));
    ctx.closePath(); ctx.fill();
  }

  drawFloatingCards(W, H, params, res, isHot, isZero, quizMode) {
    const accent = res.hasReversal ? '#e11d48' : (res.regimeLevel === 'mixed' ? '#7c3aed' : (res.regimeLevel === 'forced' ? '#0284c7' : '#d97706'));
    const riStr = quizMode ? 'Ri = ???' : `Ri = ${res.Ri.toFixed(2)} | Nu = ${res.Nu_mixed.toFixed(1)}`;
    const hStr = quizMode ? 'h̄ = ??? | q" = ???' : `h̄ = ${res.h.toFixed(1)} W/m²K | q" = ${Math.abs(res.qFlux).toFixed(0)} W/m²`;

    if (params.geometry === 'plate') {
      this.drawCard(
        W * 0.66, H * 0.16, W * 0.36, H * 0.28,
        res.hasReversal ? 'ALIRAN BALIK (FLOW REVERSAL)' : `MOD ${res.flowMode.toUpperCase()} (${res.regimeLevel.toUpperCase()})`,
        riStr,
        res.hasReversal ? 'Apungan di dinding melawan arah V∞' : (res.flowMode === 'Assisting' ? 'Apungan & paksaan searah (overshoot)' : 'Apungan menentang aliran paksaan'),
        accent
      );
      this.drawCard(
        W * 0.66, H * 0.82, W * 0.28, H * 0.66,
        'PRESTASI PEMINDAHAN HABA',
        hStr,
        `V∞ = ${params.velocity.toFixed(2)} m/s (${params.flowDir === 'up' ? 'Naik' : 'Turun'})`,
        '#d97706'
      );
    } else {
      const targetY = H * (0.52 + (isZero ? 0 : (isHot ? -0.14 : 0.14)));
      this.drawCard(
        W * 0.70, H * 0.16, W * 0.62, targetY,
        'KEPULAN TERLENCONG (TRANSVERSE)',
        riStr,
        isZero ? 'Aliran simetri (ΔT = 0)' : (isHot ? 'Kepulan panas melencong ke atas' : 'Kepulan sejuk melencong ke bawah'),
        accent
      );
      this.drawCard(
        W * 0.26, H * 0.84, W * 0.40, H * 0.60,
        params.geometry === 'sphere' ? 'SFERA ALIRAN MELINTANG' : 'SILINDER ALIRAN MELINTANG',
        hStr,
        'Korelasi gabungan kuasa tiga (n = 3)',
        '#d97706'
      );
    }
  }

  drawCard(cx, cy, tx, ty, title, metric, subtitle, accentColor) {
    const { ctx, canvas } = this;
    const cardW = 220, cardH = 56;
    const x = Math.max(12, Math.min(canvas.width - cardW - 46, cx - cardW / 2));
    const y = Math.max(12, Math.min(canvas.height - cardH - 12, cy - cardH / 2));

    ctx.save();
    ctx.strokeStyle = accentColor; ctx.lineWidth = 1.4; ctx.setLineDash([4, 3]);
    ctx.beginPath(); ctx.moveTo(x + cardW / 2, y + cardH / 2); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = accentColor; ctx.beginPath(); ctx.arc(tx, ty, 3.8, 0, Math.PI * 2); ctx.fill();

    ctx.shadowColor = 'rgba(15, 23, 42, 0.12)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 3;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(x, y, cardW, cardH, 8); ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.stroke();

    ctx.fillStyle = accentColor;
    ctx.beginPath(); ctx.roundRect(x, y, 4, cardH, [8, 0, 0, 8]); ctx.fill();

    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillStyle = accentColor; ctx.font = 'bold 9.5px Inter, sans-serif';
    ctx.fillText(title, x + 12, y + 7);
    ctx.fillStyle = '#0f172a'; ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(metric, x + 12, y + 21);
    ctx.fillStyle = '#475569'; ctx.font = '10px Inter, sans-serif';
    ctx.fillText(subtitle, x + 12, y + 38);
    ctx.restore();
  }
}
