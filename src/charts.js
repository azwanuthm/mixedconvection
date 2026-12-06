// Enjin Graf Adaptif bagi Mixed Convection Studio

function initCanvas(canvas) {
  const ctx = canvas.getContext('2d');
  const W = canvas.width = Math.max(200, canvas.parentElement.clientWidth - 24);
  const H = canvas.height = 128;
  ctx.clearRect(0, 0, W, H);
  return { ctx, W, H, padL: 40, padR: 14, padT: 16, padB: 22 };
}

function drawAxes(ctx, W, H, padL, padR, padT, padB) {
  ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padL, padT); ctx.lineTo(padL, H - padB); ctx.lineTo(W - padR, H - padB);
  ctx.stroke();
}

export function renderMixedCharts(els, params, res, quizMode) {
  if (params.geometry === 'plate') {
    els.chart1Title.textContent = "Profil Halaju Gabungan u(y) [A–A']";
    els.chart1Meta.textContent = res.flowMode === 'Assisting' ? 'Assisting (Overshoot)' : (res.hasReversal ? 'Opposing (Aliran Balik)' : 'Opposing (Melendut)');
    els.chart1Caption.textContent = "Garis putus kelabu = Paksaan tulen (0 → V∞); lengkung penuh = Gabungan dengan apungan.";
    drawMixedPlateVelocity(els.chart1, params, res);

    els.chart2Title.textContent = "Profil Suhu T(y) [Keratan A–A']";
    els.chart2Meta.textContent = `δ_t/δ ≈ ${res.blRatio.toFixed(2)}`;
    els.chart2Caption.textContent = "Garis putus hitam = kecerunan dinding (-dT/dy); lebih curam = h̄ lebih tinggi.";
    drawTempDecay(els.chart2, params, res, 'y=0', 'y=δ');
  } else {
    els.chart1Title.textContent = "Sumbangan Nusselt (Nu_F vs Nu_N vs Nu_mix)";
    els.chart1Meta.textContent = quizMode ? 'Mod Uji Aktif' : `Nu_mix = ${res.Nu_mixed.toFixed(1)}`;
    els.chart1Caption.textContent = "Gabungan kuasa tiga (Nu³ = Nu_F³ + Nu_N³) menentukan pekali olakan bersih.";
    drawNusseltBars(els.chart1, res, quizMode);

    els.chart2Title.textContent = "Profil Suhu Radial T(r) [Keratan A–A']";
    els.chart2Meta.textContent = `ΔT = ${res.dT.toFixed(0)}°C`;
    els.chart2Caption.textContent = "Penurunan suhu dari permukaan objek (r = R) keluar ke aliran melintang.";
    drawTempDecay(els.chart2, params, res, 'r=R', 'r=R+δ');
  }
}

function drawMixedPlateVelocity(canvas, params, res) {
  const { ctx, W, H, padL, padR, padT, padB } = initCanvas(canvas);
  const plotW = W - padL - padR, plotH = H - padT - padB;

  const isOpposing = res.flowMode === 'Opposing';
  // Paksi sifar diletakkan sedikit ke atas jika Opposing supaya aliran balik negatif kelihatan jelas
  const zeroY = isOpposing ? (H - padB - plotH * 0.28) : (H - padB);
  const posH = zeroY - padT;

  ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padL, padT); ctx.lineTo(padL, H - padB);
  ctx.moveTo(padL, zeroY); ctx.lineTo(W - padR, zeroY);
  ctx.stroke();

  const V = Math.max(0.05, params.velocity);
  const buoySign = isOpposing ? -1 : 1;
  const buoyStrength = Math.abs(res.dT) < 0.1 ? 0 : Math.min(1.8, res.uBuoy / V);

  // Skala paksi Y (maksimum = max(V, overshoot))
  const vScaleMax = Math.max(1.25, 1 + (isOpposing ? 0.1 : buoyStrength * 0.95));
  const mapU = (uNorm) => zeroY - (uNorm / vScaleMax) * posH;

  // Garis rujukan V_inf
  const yVinf = mapU(1.0);
  ctx.strokeStyle = '#94a3b8'; ctx.setLineDash([2, 3]);
  ctx.beginPath(); ctx.moveTo(padL, yVinf); ctx.lineTo(W - padR, yVinf); ctx.stroke();
  ctx.setLineDash([]);

  // 1. Lengkung Paksaan Tulen (putus-putus kelabu)
  ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1.6; ctx.setLineDash([4, 3]);
  ctx.beginPath();
  for (let i = 0; i <= 60; i++) {
    const eta = i / 60;
    const uF = Math.sin(eta * Math.PI * 0.5);
    const x = padL + eta * plotW, y = mapU(uF);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke(); ctx.setLineDash([]);

  // 2. Lengkung Gabungan Mixed Convection
  const color = res.hasReversal ? '#e11d48' : (isOpposing ? '#d97706' : '#2563eb');
  ctx.strokeStyle = color; ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let i = 0; i <= 60; i++) {
    const eta = i / 60;
    const uF = Math.sin(eta * Math.PI * 0.5);
    const uN = buoySign * buoyStrength * ((eta * Math.pow(1 - eta, 2)) / 0.148) * 1.15;
    const uTot = uF + uN;
    const x = padL + eta * plotW;
    const y = Math.max(padT + 2, Math.min(H - padB - 2, mapU(uTot)));
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Label
  ctx.fillStyle = '#334155'; ctx.font = 'bold 9px monospace';
  ctx.fillText('V∞', 18, yVinf + 3);
  ctx.fillText('0', 26, zeroY + 3);
  ctx.fillStyle = '#64748b'; ctx.font = '9px sans-serif';
  ctx.fillText('y=0', padL - 4, H - 6);
  ctx.fillText('y=δ', W - padR - 18, H - 6);
  if (res.hasReversal) {
    ctx.fillStyle = '#e11d48'; ctx.font = 'bold 8.5px sans-serif';
    ctx.fillText('u < 0 (Balik)', padL + 6, H - padB - 3);
  }
}

function drawNusseltBars(canvas, res, quizMode) {
  const { ctx, W, H, padL, padR, padT, padB } = initCanvas(canvas);
  const plotW = W - padL - padR, plotH = H - padT - padB;
  drawAxes(ctx, W, H, padL, padR, padT, padB);

  if (quizMode) {
    ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('Graf Nu disembunyikan (Mod Uji)', padL + plotW / 2, padT + plotH / 2);
    return;
  }

  const items = [
    { label: 'Nu_F (Paksa)', val: res.Nu_F, color: '#3b82f6' },
    { label: 'Nu_N (Alami)', val: res.Nu_N, color: '#f97316' },
    { label: 'Nu_mixed',     val: res.Nu_mixed, color: '#7c3aed' }
  ];
  const maxVal = Math.max(5, ...items.map(i => i.val)) * 1.15;
  const barW = Math.min(44, plotW / 4.8);
  const gap = (plotW - barW * 3) / 4;

  items.forEach((item, idx) => {
    const x = padL + gap * (idx + 1) + barW * idx;
    const bh = (item.val / maxVal) * plotH;
    const y = (H - padB) - bh;

    ctx.fillStyle = item.color;
    ctx.beginPath(); ctx.roundRect(x, y, barW, bh, [4, 4, 0, 0]); ctx.fill();

    ctx.fillStyle = '#0f172a'; ctx.font = 'bold 9.5px monospace'; ctx.textAlign = 'center';
    ctx.fillText(item.val.toFixed(1), x + barW / 2, Math.max(padT + 2, y - 4));

    ctx.fillStyle = '#475569'; ctx.font = '9px sans-serif';
    ctx.fillText(item.label, x + barW / 2, H - 7);
  });
}

function drawTempDecay(canvas, params, res, labelLeft, labelRight) {
  const { ctx, W, H, padL, padR, padT, padB } = initCanvas(canvas);
  const plotW = W - padL - padR, plotH = H - padT - padB;
  drawAxes(ctx, W, H, padL, padR, padT, padB);

  const minT = Math.min(params.Ts, params.Tinf, 0);
  const maxT = Math.max(params.Ts, params.Tinf, 100);
  const mapY = (T) => (H - padB) - ((T - minT) / Math.max(1, maxT - minT)) * plotH;

  const dtX = padL + Math.min(1, res.blRatio) * plotW;
  ctx.strokeStyle = '#f59e0b'; ctx.setLineDash([3, 3]);
  ctx.beginPath(); ctx.moveTo(dtX, padT); ctx.lineTo(dtX, H - padB); ctx.stroke();
  ctx.setLineDash([]);

  const yInf = mapY(params.Tinf);
  ctx.strokeStyle = '#94a3b8'; ctx.setLineDash([2, 3]);
  ctx.beginPath(); ctx.moveTo(padL, yInf); ctx.lineTo(W - padR, yInf); ctx.stroke();
  ctx.setLineDash([]);

  const isHot = res.dT >= 0;
  const curveColor = isHot ? '#dc2626' : '#2563eb';
  ctx.strokeStyle = curveColor; ctx.lineWidth = 2.4; ctx.beginPath();
  const exp = res.hasReversal ? 1.35 : (res.flowMode === 'Assisting' ? 2.6 : 2.0);
  for (let i = 0; i <= 60; i++) {
    const eta = i / 60;
    const etaT = Math.min(1, eta / Math.max(0.18, res.blRatio));
    const T = params.Tinf + (params.Ts - params.Tinf) * Math.pow(1 - etaT, exp);
    const x = padL + eta * plotW, y = mapY(T);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();

  const yWall = mapY(params.Ts);
  if (Math.abs(res.dT) >= 0.1) {
    const tangentEndX = padL + (Math.max(0.18, res.blRatio) / exp) * plotW;
    ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.2; ctx.setLineDash([4, 2]);
    ctx.beginPath(); ctx.moveTo(padL, yWall); ctx.lineTo(Math.min(W - padR, tangentEndX), yInf); ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.fillStyle = curveColor; ctx.beginPath(); ctx.arc(padL, yWall, 3.2, 0, Math.PI * 2); ctx.fill();
  ctx.font = 'bold 9.5px monospace';
  ctx.fillText(`${params.Ts}°C`, padL + 6, yWall + (isHot ? -6 : 11));

  ctx.fillStyle = '#475569'; ctx.beginPath(); ctx.arc(W - padR, yInf, 3.0, 0, Math.PI * 2); ctx.fill();
  ctx.fillText(`${params.Tinf}°C`, W - padR - 32, yInf + (isHot ? -6 : 11));

  ctx.fillStyle = '#64748b'; ctx.font = '9px monospace';
  ctx.fillText(`${Math.round(maxT)}°`, 6, padT + 4);
  ctx.fillText(`${Math.round(minT)}°`, 10, H - padB + 3);
  ctx.font = '9px sans-serif';
  ctx.fillText(labelLeft, padL - 4, H - 7);
  ctx.fillText(labelRight, W - padR - 36, H - 7);
}
