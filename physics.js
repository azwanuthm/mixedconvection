const G = 9.81;

export const GEOM_META = {
  plate:    { name: 'Plat Menegak', short: 'Plat Menegak', dimLabel: 'L', sizeLabel: 'Panjang Plat (L)', qUnit: 'W/m', qLbl: 'Kadar Haba (Q̇/W)' },
  cylinder: { name: 'Silinder Mendatar', short: 'Silinder', dimLabel: 'D', sizeLabel: 'Diameter Silinder (D)', qUnit: 'W/m', qLbl: 'Kadar Haba (Q̇/L)' },
  sphere:   { name: 'Sfera', short: 'Sfera', dimLabel: 'D', sizeLabel: 'Diameter Sfera (D)', qUnit: 'W', qLbl: 'Kadar Haba (Q̇)' }
};

function getFluidProps(fluid, Tf_C) {
  const Tf_K = Tf_C + 273.15;
  const t = Math.max(0, Math.min(150, Tf_C));

  if (fluid === 'air') {
    const nu = (13.3 + 0.095 * t) * 1e-6;
    const k = 0.0241 + 0.000075 * t;
    const Pr = 0.715 - 0.0002 * t;
    const beta = 1 / Tf_K;
    return { nu, k, Pr, beta, name: 'Udara', isGas: true };
  }
  if (fluid === 'water') {
    const nu = (1.52 - 0.011 * Math.min(t, 95)) * 1e-6;
    const k = 0.569 + 0.0014 * Math.min(t, 95);
    const Pr = Math.max(1.75, 11.2 - 0.11 * Math.min(t, 95));
    const beta = (0.15 + 0.0065 * Math.min(t, 95)) * 1e-3;
    return { nu: Math.max(0.29e-6, nu), k, Pr, beta, name: 'Air', isGas: false };
  }
  const nu = Math.max(15e-6, (450 - 3.2 * Math.min(t, 120)) * 1e-6);
  const k = 0.145 - 0.0001 * t;
  const Pr = Math.max(150, 4500 - 35 * Math.min(t, 120));
  const beta = 0.70e-3;
  return { nu, k, Pr, beta, name: 'Minyak Enjin', isGas: false };
}

export function calculateMixedConvection({ geometry, fluid, Ts, Tinf, velocity, size, flowDir = 'up' }) {
  const dT = Ts - Tinf;
  const absDT = Math.abs(dT);
  const Tf = (Ts + Tinf) / 2;
  const props = getFluidProps(fluid, Tf);
  const blRatio = Math.max(0.18, Math.min(1.12, Math.pow(props.Pr, -1 / 3)));

  const Re = (velocity * size) / props.nu;
  const Gr = (G * props.beta * absDT * Math.pow(size, 3)) / Math.pow(props.nu, 2);
  const Ra = Gr * props.Pr;
  const Ri = Re > 1e-4 ? Gr / Math.pow(Re, 2) : 1e4;

  const buoyancyUp = dT >= 0;
  let flowMode = 'Transverse';
  if (geometry === 'plate') {
    const forcedUp = flowDir === 'up';
    flowMode = (buoyancyUp === forcedUp) ? 'Assisting' : 'Opposing';
  }

  let regime = 'Olakan Campuran (Mixed)';
  let regimeLevel = 'mixed';
  if (absDT < 0.1) {
    regime = 'Paksaan Tulen (ΔT = 0)';
    regimeLevel = 'forced';
  } else if (Ri < 0.1) {
    regime = 'Paksaan Dominan';
    regimeLevel = 'forced';
  } else if (Ri > 10) {
    regime = 'Semulajadi Dominan';
    regimeLevel = 'natural';
  }

  // Korelasi Nu_F (Paksaan) & Nu_N (Semulajadi)
  let Nu_F = 0, Nu_N = 0;
  let forcedFormulaName = '', forcedFormulaText = '', forcedRegime = '';
  let naturalFormulaName = '', naturalFormulaText = '', naturalRegime = '';

  if (geometry === 'plate') {
    if (Re < 5e5) {
      Nu_F = 0.664 * Math.pow(Re, 0.5) * Math.pow(props.Pr, 1 / 3);
      forcedFormulaName = 'Blasius Laminar';
      forcedFormulaText = 'Nu_F = 0.664 · Re^0.5 · Pr^(1/3)';
      forcedRegime = 'Laminar (Re < 5×10⁵)';
    } else {
      Nu_F = Math.max(1, (0.037 * Math.pow(Re, 0.8) - 871) * Math.pow(props.Pr, 1 / 3));
      forcedFormulaName = 'Campuran Laminar-Turbulen';
      forcedFormulaText = 'Nu_F = (0.037·Re^0.8 − 871) · Pr^(1/3)';
      forcedRegime = 'Turbulen (Re ≥ 5×10⁵)';
    }

    if (absDT < 0.1) {
      Nu_N = 0;
      naturalFormulaName = 'Tiada Apungan';
      naturalFormulaText = 'Nu_N = 0 (ΔT = 0)';
      naturalRegime = 'Tiada Aliran';
    } else {
      const term = Math.pow(1 + Math.pow(0.492 / props.Pr, 9 / 16), 8 / 27);
      Nu_N = Math.pow(0.825 + (0.387 * Math.pow(Ra, 1 / 6)) / term, 2);
      naturalFormulaName = 'Churchill & Chu (Plat)';
      naturalFormulaText = 'Nu_N = [0.825 + 0.387·Ra^(1/6) / (1+(0.492/Pr)^(9/16))^(8/27)]²';
      naturalRegime = Ra >= 1e9 ? 'Turbulen (Ra ≥ 10⁹)' : 'Laminar (Ra < 10⁹)';
    }
  } else if (geometry === 'cylinder') {
    // Churchill & Bernstein (Cross-flow silinder)
    const denom = Math.pow(1 + Math.pow(0.4 / props.Pr, 2 / 3), 0.25);
    const factor = Math.pow(1 + Math.pow(Re / 282000, 5 / 8), 4 / 5);
    Nu_F = 0.3 + (0.62 * Math.pow(Re, 0.5) * Math.pow(props.Pr, 1 / 3) / denom) * factor;
    forcedFormulaName = 'Churchill & Bernstein';
    forcedFormulaText = 'Nu_F = 0.3 + [0.62·Re^0.5·Pr^(1/3)/(1+(0.4/Pr)^(2/3))^(1/4)]·[1+(Re/282000)^(5/8)]^(4/5)';
    forcedRegime = Re * props.Pr >= 0.2 ? 'Sah (Pe ≥ 0.2)' : 'Pe rendah (< 0.2)';

    if (absDT < 0.1) {
      Nu_N = 0;
      naturalFormulaName = 'Tiada Apungan';
      naturalFormulaText = 'Nu_N = 0';
      naturalRegime = 'Tiada Aliran';
    } else {
      const term = Math.pow(1 + Math.pow(0.559 / props.Pr, 9 / 16), 8 / 27);
      Nu_N = Math.pow(0.60 + (0.387 * Math.pow(Ra, 1 / 6)) / term, 2);
      naturalFormulaName = 'Churchill & Chu (Silinder)';
      naturalFormulaText = 'Nu_N = [0.60 + 0.387·Ra^(1/6) / (1+(0.559/Pr)^(9/16))^(8/27)]²';
      naturalRegime = Ra >= 1e9 ? 'Turbulen (Ra ≥ 10⁹)' : 'Laminar (Ra < 10⁹)';
    }
  } else {
    // Sfera: Whitaker (Paksaan) & Churchill (Semulajadi)
    Nu_F = 2 + (0.4 * Math.pow(Re, 0.5) + 0.06 * Math.pow(Re, 2 / 3)) * Math.pow(props.Pr, 0.4);
    forcedFormulaName = 'Whitaker (Sfera)';
    forcedFormulaText = 'Nu_F = 2 + (0.4·Re^0.5 + 0.06·Re^(2/3))·Pr^0.4';
    forcedRegime = Re <= 7.6e4 ? 'Sah (Re ≤ 7.6×10⁴)' : 'Melebihi julat Whitaker';

    if (absDT < 0.1) {
      Nu_N = 0;
      naturalFormulaName = 'Tiada Apungan';
      naturalFormulaText = 'Nu_N = 0';
      naturalRegime = 'Tiada Aliran';
    } else {
      Nu_N = 2 + (0.589 * Math.pow(Ra, 0.25)) / Math.pow(1 + Math.pow(0.469 / props.Pr, 9 / 16), 4 / 9);
      naturalFormulaName = 'Churchill (Sfera)';
      naturalFormulaText = 'Nu_N = 2 + 0.589·Ra^(1/4) / [1 + (0.469/Pr)^(9/16)]^(4/9)';
      naturalRegime = Ra <= 1e11 ? 'Sah (Ra ≤ 10¹¹)' : 'Melebihi julat Ra';
    }
  }

  // Gabungan kuasa tiga (n = 3)
  const n = 3;
  const Nu_assist = Math.pow(Math.pow(Nu_F, n) + Math.pow(Nu_N, n), 1 / n);
  const Nu_oppose = Math.pow(Math.abs(Math.pow(Nu_F, n) - Math.pow(Nu_N, n)), 1 / n);
  const Nu_mixed = (flowMode === 'Opposing') ? Nu_oppose : Nu_assist;

  const h = (Nu_mixed * props.k) / size;
  const h_F = (Nu_F * props.k) / size;
  const h_N = (Nu_N * props.k) / size;

  const qFlux = h * dT;
  const area = geometry === 'sphere'
    ? Math.PI * Math.pow(size, 2)
    : (geometry === 'cylinder' ? Math.PI * size : size);
  const Q_total = qFlux * area;

  // Anggaran halaju ciri apungan u_buoy untuk visualisasi nisbah aliran balik / overshoot
  const uBuoy = absDT < 0.1 ? 0 : 0.26 * Math.sqrt(G * props.beta * absDT * size) / (0.65 + 0.35 * Math.pow(props.Pr, 0.25));
  const hasReversal = geometry === 'plate' && flowMode === 'Opposing' && Ri >= 0.45 && absDT >= 0.1;

  // Diagnosis Fizikal
  let diagnosis = { level: 'good', text: '' };
  if (absDT < 0.1) {
    diagnosis = {
      level: 'neutral',
      text: 'ΔT = 0°C. Tiada daya apungan terhasil; aliran beroperasi sebagai aliran paksaan isoterma tulen.'
    };
  } else if (hasReversal) {
    diagnosis = {
      level: 'warn',
      text: `Risiko Aliran Balik (Flow Reversal)! Dalam mod Opposing pada Ri = ${Ri.toFixed(2)}, daya apungan di dinding melawan V∞ sehingga menebalkan lapisan sempadan dan menurunkan h̄ kepada ${h.toFixed(1)} W/m²K.`
    };
  } else if (regimeLevel === 'mixed') {
    diagnosis = {
      level: 'mixed',
      text: `Zon Olakan Campuran Aktif (0.1 ≤ Ri ≤ 10). Kedua-dua paksaan (Nu_F=${Nu_F.toFixed(1)}) dan apungan (Nu_N=${Nu_N.toFixed(1)}) signifikan — mod ${flowMode} ${flowMode === 'Opposing' ? 'mengurangkan' : 'meningkatkan'} kadar haba.`
    };
  } else if (regimeLevel === 'forced') {
    diagnosis = {
      level: 'good',
      text: `Paksaan Dominan (Ri = ${Ri.toFixed(3)} < 0.1). Momentum aliran luar V∞ = ${velocity.toFixed(2)} m/s mengatasi daya apungan; ralat mengabaikan apungan sangat kecil.`
    };
  } else {
    diagnosis = {
      level: 'natural',
      text: `Semulajadi Dominan (Ri = ${Ri.toFixed(1)} > 10). Halaju luar terlalu perlahan; pemindahan haba dikawal hampir sepenuhnya oleh daya apungan terma.`
    };
  }

  return {
    Tf, props, dT, absDT, Re, Gr, Ra, Ri,
    flowMode, buoyancyUp, regime, regimeLevel,
    Nu_F, Nu_N, Nu_mixed, Nu_assist, Nu_oppose,
    h, h_F, h_N, qFlux, Q_total, area, uBuoy, blRatio, hasReversal,
    forcedFormulaName, forcedFormulaText, forcedRegime,
    naturalFormulaName, naturalFormulaText, naturalRegime,
    diagnosis
  };
}
