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

function getDynamicMaxBL(res) {
  const reFactor = Math.max(0.08, Math.min(0.24, 0.25 - 0.028 * Math.log10(Math.max(10, res.Re))));
  return res.hasReversal ? Math.min(0.26, reFactor * 1.25) : reFactor;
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
    this.particleCount = 340;
    this.params = null;
    this.results = null;
    this.options = { showCallouts: true, showBL: true, isPaused: false, quizMode: false };
    this.time = 0;
    this.pointer = { active: false, x: 0, y: 0 };

    this.initParticles(this.particleCount, 'plate');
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

  getPlateBounds(W, H, size) {
    const fracH = 0.34 + ((size - 0.05) / 0.95) * 0.42;
    const y1 = 0.50 - fracH / 2;
    const y2 = 0.50 + fracH / 2;
    return { pxNorm: 0.25, y1Norm: y1, y2Norm: y2, px: W * 0.25, py1: H * y1, py2: H * y2 };
  }

  getBodyRadius(W, H, size, isSphere) {
    const baseFrac = (isSphere ? 0.068 : 0.060) + ((size - 0.05) / 0.95) * 0.065;
    return Math.min(W, H) * baseFrac;
  }

  isPlateGrowthUp(params, res) {
    if (res.Ri > 10 && Math.abs(res.dT) >= 0.1) {
      return res.dT >= 0;
    }
    return params.flowDir === 'up';
  }

  spawnParticle(geom, biasToBL = false) {
    let x = 0.04 + Math.random() * 0.88;
    let y = 0.04 + Math.random() * 0.92;
    if (geom === 'plate') {
      // 38% zarah digalakkan berada berhampiran zon lapisan sempadan supaya profil aliran sentiasa jelas
      if (biasToBL || Math.random() < 0.38) {
        x = 0.262 + Math.random() * 0.22;
      } else {
        x = 0.265 + Math.random() * 0.65;
      }
    }
    return {
      x, y, vx: 0, vy: 0, tempFrac: 0,
      age: Math.floor(Math.random() * 240),
      maxAge: 220 + Math.floor(Math.random() * 180)
    };
  }

  initParticles(count, geom) {
    this.particles = Array.from({ length: count }, (_, i) => this.spawnParticle(geom, i % 3 === 0));
  }

  updateState(params, results, options) {
    const geomChanged = !this.params || this.params.geometry !== params.geometry;
    this.params = params;
    this.results = results;
    this.options = options;
    if (geomChanged) {
      this.initParticles(this.particleCount, params.geometry);
    }
  }

  plateVelocityProfile(eta, params, res) {
    const forcedDir = params.flowDir === 'up' ? 1 : -1;
    const buoyDir = res.dT >= 0 ? 1 : -1;
    const uForced = forcedDir * params.velocity * Math.sin(Math.min(1, eta) * Math.PI * 0.5);
    const uNatural = buoyDir * res.uBuoy * ((eta * Math.pow(1 - eta, 2)) / 0.148) * 1.45;
    return uForced + uNatural;
  }

  sampleField(mx, my, W, H) {
    const { params, results } = this;
    const nx = mx / W, ny = my / H;
    const isZero = Math.abs(results.dT) < 0.1;

    if (params.geometry === 'plate') {
      const b = this.getPlateBounds(W, H, params.size);
      if (nx < b.pxNorm - 0.015) return { temp: params.Tinf, vel: 0, zone: 'Zon Penebat (Belakang Plat)' };
      if (nx >= b.pxNorm - 0.015 && nx <= b.pxNorm + 0.008 && ny >= b.y1Norm && ny <= b.y2Norm) {
        return { temp: params.Ts, vel: 0, zone: 'Permukaan Plat (u = 0)' };
      }
      const dist = nx - (b.pxNorm + 0.005);
      const inY = ny >= b.y1Norm && ny <= b.y2Norm;
      const growthUp = this.isPlateGrowthUp(params, results);
      const progress = growthUp
        ? (b.y2Norm - ny) / (b.y2Norm - b.y1Norm)
        : (ny - b.y1Norm) / (b.y2Norm - b.y1Norm);
      const maxBL = getDynamicMaxBL(results);
      const blW = getPlateBLFrac(progress, maxBL);

      if (inY && dist > 0 && dist < blW) {
        const eta = dist / Math.max(0.005, blW);
        const etaT = Math.min(1, eta / Math.max(0.14, results.blRatio));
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
      const cx = W * 0.42, cy = H * 0.52;
      const r = this.getBodyRadius(W, H, params.size, params.geometry === 'sphere');
      const dx = mx - cx, dy = my - cy;
      const dist = Math.hypot(dx, dy);

      if (dist <= r) {
        return { temp: params.Ts, vel: 0, zone: params.geometry === 'sphere' ? 'Pepejal Sfera (T_s)' : 'Pepejal Silinder (T_s)' };
      }

      const alpha = results.plumeAngleRad;
      const dirY = results.dT >= 0 ? -1 : 1;
      const ux = Math.cos(alpha), uy = dirY * Math.sin(alpha);
      const proj = dx * ux + dy * uy;
      const perp = Math.abs(-dx * uy + dy * ux);

      if (proj > 0 && !isZero) {
        const wakeHalf = r * 0.9 + proj * 0.24 * Math.max(0.4, results.blRatio);
        if (perp < wakeHalf) {
          const f = Math.exp(-3 * Math.pow(perp / wakeHalf, 2)) * Math.max(0.2, 1 - proj / (W * 0.75));
          return {
            temp: params.Tinf + f * 0.8 * (params.Ts - params.Tinf),
            vel: Math.hypot(params.velocity * 0.85, results.uBuoy * f),
            zone: `Kepulan Terlencong (α ≈ ${Math.round(alpha * 180 / Math.PI)}°)`
          };
        }
      }
      const thermalRim = r * 0.65 * Math.max(0.3, results.blRatio);
      if (dist < r + thermalRim && !isZero) {
        const f = Math.pow(1 - (dist - r) / thermalRim, 2);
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
    const glowColor = `rgba(${surfRGB.r}, ${surfRGB.g}, ${surfRGB.b}, ${isZero ? 0 : 0.30})`;
    const glowZero = `rgba(${surfRGB.r}, ${surfRGB.g}, ${surfRGB.b}, 0)`;

    // 2. Lukis Geometri Berskala, Kontur Haba & Lapisan Sempadan
    ctx.save();
    if (params.geometry === 'plate') {
      const b = this.getPlateBounds(W, H, params.size);
      const growthUp = this.isPlateGrowthUp(params, results);
      const startY = growthUp ? b.py2 : b.py1;
      const endY = growthUp ? b.py1 : b.py2;
      const maxBL = W * getDynamicMaxBL(results);
      const maxThermalBL = maxBL * Math.max(0.22, results.blRatio);

      ctx.fillStyle = 'rgba(203, 213, 225, 0.45)';
      ctx.fillRect(0, 0, b.px - 10, H);

      if (!isZero) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(b.px + 4, startY);
        for (let i = 0; i <= 50; i++) {
          const p = i / 50;
          const y = startY + p * (endY - startY);
          const x = b.px + 4 + getPlateBLFrac(p, maxThermalBL) * 1.15;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(b.px + 4, endY);
        ctx.closePath();
        const grad = ctx.createLinearGradient(b.px + 4, 0, b.px + 4 + maxThermalBL * 1.15, 0);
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
          const x = b.px + 4 + getPlateBLFrac(p, maxBL);
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke(); ctx.setLineDash([]);

        const midBL = getPlateBLFrac(0.5, maxBL);
        this.drawSectionLine(b.px + 4, H * 0.50, b.px + 4 + midBL, H * 0.50, 'A', "A'");
      }

      ctx.fillStyle = surfColor;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)'; ctx.lineWidth = 1.5;
      ctx.fillRect(b.px - 10, b.py1, 14, b.py2 - b.py1);
      ctx.strokeRect(b.px - 10, b.py1, 14, b.py2 - b.py1);
    } else {
      const cx = W * 0.42, cy = H * 0.52;
      const r = this.getBodyRadius(W, H, params.size, params.geometry === 'sphere');
      const alpha = results.plumeAngleRad;
      const dirY = isHot ? -1 : 1;
      const ux = Math.cos(alpha), uy = dirY * Math.sin(alpha);
      const pxv = -uy, pyv = ux;

      if (!isZero) {
        const wakeLen = Math.min(W, H) * 0.62;
        const endX = cx + ux * wakeLen;
        const endY = cy + uy * wakeLen;
        const spread = r * (1.5 + 0.9 * Math.max(0.35, results.blRatio));

        const grad = ctx.createLinearGradient(cx, cy, endX, endY);
        grad.addColorStop(0, glowColor);
        grad.addColorStop(1, glowZero);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(cx + pxv * r * 0.95, cy + pyv * r * 0.95);
        ctx.lineTo(endX + pxv * spread, endY + pyv * spread);
        ctx.lineTo(endX - pxv * spread, endY - pyv * spread);
        ctx.lineTo(cx - pxv * r * 0.95, cy - pyv * r * 0.95);
        ctx.closePath();
        ctx.fill();
      }

      if (options.showBL) {
        this.drawSectionLine(cx, cy - r, cx, cy - r - H * 0.15, 'A', "A'");
      }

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

      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.font = 'bold 9.5px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(params.geometry === 'sphere' ? 'SFERA' : 'PAIP', cx, cy - 5);
      ctx.fillText(`D=${params.size.toFixed(2)}m`, cx, cy + 7);
    }
    ctx.restore();

    // 3. Kemas Kini & Lukis Zarah (Bebas Perangkap Pinggir + Kitaran Hayat Sekata)
    const alpha = results.plumeAngleRad;
    const dirY = isHot ? -1 : 1;
    const ux = Math.cos(alpha), uy = dirY * Math.sin(alpha);
    const plateBounds = params.geometry === 'plate' ? this.getPlateBounds(W, H, params.size) : null;
    const growthUp = params.geometry === 'plate' ? this.isPlateGrowthUp(params, results) : true;
    const maxBLPlate = params.geometry === 'plate' ? getDynamicMaxBL(results) : 0.18;

    for (const p of this.particles) {
      if (!options.isPaused) {
        p.age += 1;
        let vx = 0, vy = 0;

        if (params.geometry === 'plate') {
          const b = plateBounds;
          const dist = p.x - (b.pxNorm + 0.005);
          const inY = p.y >= b.y1Norm && p.y <= b.y2Norm;
          const progress = growthUp
            ? (b.y2Norm - p.y) / (b.y2Norm - b.y1Norm)
            : (p.y - b.y1Norm) / (b.y2Norm - b.y1Norm);
          const blW = getPlateBLFrac(progress, maxBLPlate);

          if (inY && dist > 0 && dist < blW) {
            const eta = dist / Math.max(0.005, blW);
            const uNet = this.plateVelocityProfile(eta, params, results);
            vy = -Math.max(-0.0095, Math.min(0.0095, uNet * 0.0068));
            vx = (results.hasReversal && Math.abs(uNet) < 0.08)
              ? Math.sin(this.time * 5 + p.y * 25) * 0.0014
              : -0.00022 * (1 - eta);
            const etaT = Math.min(1, eta / Math.max(0.14, results.blRatio));
            p.tempFrac += (Math.pow(1 - etaT, 1.7) - p.tempFrac) * 0.16;
          } else {
            const forcedDir = params.flowDir === 'up' ? -1 : 1;
            vy = forcedDir * Math.min(0.0085, 0.0005 + params.velocity * 0.0038);
            // Sedutan ambien perlahan (entrainment) ke arah lapisan sempadan
            vx = (inY && dist >= blW && dist < blW + 0.18 && !isZero) ? -0.00045 : 0;
            p.tempFrac *= 0.94;
          }
          if (p.x < b.pxNorm + 0.01) p.x = b.pxNorm + 0.012;
        } else {
          const cx = W * 0.42, cy = H * 0.52;
          const r = this.getBodyRadius(W, H, params.size, params.geometry === 'sphere');
          const px = p.x * W, py = p.y * H;
          const dx = px - cx, dy = py - cy;
          const dist = Math.hypot(dx, dy);

          const forcedSpd = Math.min(4.8, 0.15 + params.velocity * 2.1);
          const buoySpd = isZero ? 0 : Math.min(4.2, results.uBuoy * 3.8);

          if (dist < r + r * 0.75) p.tempFrac += (1 - p.tempFrac) * 0.16;
          else p.tempFrac *= 0.98;

          let vpx = forcedSpd;
          let vpy = dirY * buoySpd * (0.15 + p.tempFrac * 1.15);

          const proj = dx * ux + dy * uy;
          if (proj > 0 && p.tempFrac > 0.12 && !isZero) {
            const totalSpd = Math.hypot(forcedSpd, buoySpd * p.tempFrac);
            vpx = ux * totalSpd;
            vpy = uy * totalSpd;
            if (results.Re > 2000) vpy += Math.sin(this.time * 5 + proj * 0.06) * 0.5;
          }

          vx = vpx / W;
          vy = vpy / H;

          const minR = r + 5;
          if (dist < minR && dist > 0.1) {
            const nx = dx / dist, ny = dy / dist;
            p.x = (cx + nx * minR) / W;
            p.y = (cy + ny * minR) / H;
            vy += (dy >= 0 ? 1 : -1) * (forcedSpd * 0.7) / H;
          }
        }

        p.vx = vx; p.vy = vy;
        p.x += vx; p.y += vy;

        // Kitar semula zarah: wrap ikut pinggir BERTENTANGAN supaya tiada pengumpulan di satu pinggir!
        const outTop = p.y < 0.02;
        const outBot = p.y > 0.98;
        const outLeft = p.x < 0.02;
        const outRight = p.x > 0.93;
        const expired = p.age > p.maxAge;

        if (outTop || outBot || outLeft || outRight || expired) {
          p.age = 0;
          p.maxAge = 220 + Math.floor(Math.random() * 180);
          p.tempFrac = 0; p.vx = 0; p.vy = 0;

          if (params.geometry === 'plate') {
            if (expired) {
              // Kitaran hayat rawak di seluruh domain supaya zon halaju perlahan kekal sekata
              const fresh = this.spawnParticle('plate', Math.random() < 0.45);
              p.x = fresh.x; p.y = fresh.y;
            } else if (outTop) {
              // Keluar atas -> masuk semula dari BAWAH
              p.y = 0.91 + Math.random() * 0.06;
              p.x = Math.random() < 0.40 ? (0.262 + Math.random() * 0.22) : (0.265 + Math.random() * 0.64);
            } else if (outBot) {
              // Keluar bawah -> masuk semula dari ATAS
              p.y = 0.03 + Math.random() * 0.06;
              p.x = Math.random() < 0.40 ? (0.262 + Math.random() * 0.22) : (0.265 + Math.random() * 0.64);
            } else {
              p.x = 0.265 + Math.random() * 0.64;
              p.y = 0.05 + Math.random() * 0.90;
            }
          } else {
            if (expired) {
              p.x = 0.04 + Math.random() * 0.86;
              p.y = 0.05 + Math.random() * 0.90;
            } else if (outRight) {
              p.x = 0.03 + Math.random() * 0.06;
              p.y = 0.06 + Math.random() * 0.88;
            } else if (outTop) {
              p.y = 0.90 + Math.random() * 0.07;
              p.x = 0.08 + Math.random() * 0.72;
            } else if (outBot) {
              p.y = 0.03 + Math.random() * 0.07;
              p.x = 0.08 + Math.random() * 0.72;
            } else {
              p.x = 0.03 + Math.random() * 0.08;
              p.y = 0.06 + Math.random() * 0.88;
            }
          }
        }
      }

      const localT = params.Tinf + p.tempFrac * (params.Ts - params.Tinf);
      const pRGB = tempToRGB(localT);
      const pColor = `rgba(${pRGB.r}, ${pRGB.g}, ${pRGB.b}, ${0.50 + p.tempFrac * 0.50})`;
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

    const boxW = 186, boxH = 52;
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

    if (params.geometry === 'plate') {
      if (params.flowDir === 'up') this.drawMiniArrow(bx + 18, by + 46, bx + 18, by + 22, '#4f46e5');
      else this.drawMiniArrow(bx + 18, by + 22, bx + 18, by + 46, '#4f46e5');
    } else {
      this.drawMiniArrow(bx + 10, by + 34, bx + 30, by + 34, '#4f46e5');
    }
    ctx.fillStyle = '#4f46e5'; ctx.font = 'bold 9.5px monospace';
    ctx.fillText('V∞', bx + 34, by + 38);

    if (isZero) {
      ctx.fillStyle = '#94a3b8'; ctx.fillText('Fb=0', bx + 64, by + 38);
    } else if (isHot) {
      this.drawMiniArrow(bx + 70, by + 46, bx + 70, by + 22, '#dc2626');
      ctx.fillStyle = '#dc2626'; ctx.fillText('Fb', bx + 78, by + 38);
    } else {
      this.drawMiniArrow(bx + 70, by + 22, bx + 70, by + 46, '#2563eb');
      ctx.fillStyle = '#2563eb'; ctx.fillText('Fb', bx + 78, by + 38);
    }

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
    const accent = res.hasReversal || res.isBoilingWarning ? '#e11d48' : (res.regimeLevel === 'mixed' ? '#7c3aed' : (res.regimeLevel === 'forced' ? '#0284c7' : '#d97706'));
    const riStr = quizMode ? 'Ri = ???' : `Ri = ${res.Ri.toFixed(2)} | Nu = ${res.Nu_mixed.toFixed(1)}`;
    const hStr = quizMode ? 'h̄ = ??? | q" = ???' : `h̄ = ${res.h.toFixed(1)} W/m²K | q" = ${Math.abs(res.qFlux).toFixed(0)} W/m²`;
    const deg = Math.round((res.plumeAngleRad * 180) / Math.PI);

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
        `L = ${params.size.toFixed(2)} m | V∞ = ${params.velocity.toFixed(2)} m/s`,
        '#d97706'
      );
    } else {
      const cx = W * 0.42, cy = H * 0.52;
      const dirY = isHot ? -1 : 1;
      const tx = cx + Math.cos(res.plumeAngleRad) * (W * 0.16);
      const ty = cy + dirY * Math.sin(res.plumeAngleRad) * (H * 0.18);

      this.drawCard(
        W * 0.72, H * 0.16, tx, ty,
        `KEPULAN TERLENCONG (α ≈ ${deg}°)`,
        riStr,
        isZero ? 'Aliran simetri mendatar (ΔT = 0)' : (deg > 70 ? 'Apungan dominan: kepulan naik hampir tegak' : (deg < 15 ? 'Paksaan dominan: kepulan hampir mendatar' : 'Sudut hasil tambah vektor V∞ + F_b')),
        accent
      );
      this.drawCard(
        W * 0.25, H * 0.84, cx, cy + this.getBodyRadius(W, H, params.size, params.geometry === 'sphere'),
        params.geometry === 'sphere' ? 'SFERA ALIRAN MELINTANG' : 'SILINDER ALIRAN MELINTANG',
        hStr,
        `D = ${params.size.toFixed(2)} m | V∞ = ${params.velocity.toFixed(2)} m/s`,
        '#d97706'
      );
    }
  }

  drawCard(cx, cy, tx, ty, title, metric, subtitle, accentColor) {
    const { ctx, canvas } = this;
    const cardW = 224, cardH = 56;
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
