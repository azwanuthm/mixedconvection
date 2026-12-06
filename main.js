import { calculateMixedConvection, GEOM_META } from './physics.js';
import { MixedConvectionSim } from './simulation.js';
import { renderMixedCharts } from './charts.js';

const PRESETS = {
  pcb:      { geometry: 'plate',    fluid: 'air',   Ts: 85,  Tinf: 25, velocity: 0.45, size: 0.25, flowDir: 'up' },
  opposing: { geometry: 'plate',    fluid: 'air',   Ts: 110, Tinf: 25, velocity: 0.55, size: 0.30, flowDir: 'down' },
  pipe:     { geometry: 'cylinder', fluid: 'air',   Ts: 100, Tinf: 25, velocity: 0.35, size: 0.15, flowDir: 'up' },
  sphere:   { geometry: 'sphere',   fluid: 'air',   Ts: 120, Tinf: 20, velocity: 0.40, size: 0.15, flowDir: 'up' },
  forced:   { geometry: 'cylinder', fluid: 'water', Ts: 60,  Tinf: 25, velocity: 1.80, size: 0.10, flowDir: 'up' },
  natural:  { geometry: 'plate',    fluid: 'air',   Ts: 130, Tinf: 20, velocity: 0.05, size: 0.50, flowDir: 'up' }
};

const els = {
  geometry: document.getElementById('geometry'),
  fluid: document.getElementById('fluid'),
  flowDirBox: document.getElementById('flowDirBox'),
  sliderTs: document.getElementById('sliderTs'),
  sliderTinf: document.getElementById('sliderTinf'),
  sliderVel: document.getElementById('sliderVel'),
  sliderSize: document.getElementById('sliderSize'),
  valTs: document.getElementById('valTs'),
  valTinf: document.getElementById('valTinf'),
  valVel: document.getElementById('valVel'),
  valSize: document.getElementById('valSize'),
  lblSize: document.getElementById('lblSize'),
  toggleCallouts: document.getElementById('toggleCallouts'),
  toggleBL: document.getElementById('toggleBL'),
  customBadge: document.getElementById('customBadge'),
  diagnosisBox: document.getElementById('diagnosisBox'),
  modeBadge: document.getElementById('modeBadge'),
  regimeBadge: document.getElementById('regimeBadge'),
  corrLabel: document.getElementById('corrLabel'),
  activeContextPill: document.getElementById('activeContextPill'),
  metricTf: document.getElementById('metricTf'),
  quizMetricsBox: document.getElementById('quizMetricsBox'),
  liveMetricsBox: document.getElementById('liveMetricsBox'),
  mRe: document.getElementById('mRe'),
  mGr: document.getElementById('mGr'),
  mRi: document.getElementById('mRi'),
  riMarker: document.getElementById('riMarker'),
  mNuSplit: document.getElementById('mNuSplit'),
  mNuMix: document.getElementById('mNuMix'),
  mH: document.getElementById('mH'),
  mQflux: document.getElementById('mQflux'),
  mQTotalLbl: document.getElementById('mQTotalLbl'),
  mQTotal: document.getElementById('mQTotal'),
  chart1: document.getElementById('chart1'),
  chart1Title: document.getElementById('chart1Title'),
  chart1Meta: document.getElementById('chart1Meta'),
  chart1Caption: document.getElementById('chart1Caption'),
  chart2: document.getElementById('chart2'),
  chart2Title: document.getElementById('chart2Title'),
  chart2Meta: document.getElementById('chart2Meta'),
  chart2Caption: document.getElementById('chart2Caption'),
  btnPause: document.getElementById('btnPause'),
  btnQuiz: document.getElementById('btnQuiz'),
  btnRevealQuick: document.getElementById('btnRevealQuick'),
  btnFlipTemp: document.getElementById('btnFlipTemp'),
  btnFlipTempCompare: document.getElementById('btnFlipTempCompare'),
  calcContent: document.getElementById('calcContent'),
  compareContent: document.getElementById('compareContent')
};

let activePreset = 'pcb';
let activeTab = 'sim';
let flowDir = 'up';
let isPaused = false;
let quizMode = false;

const sim = new MixedConvectionSim(document.getElementById('simCanvas'));

function formatSci(num) {
  if (num === 0) return '0';
  if (Math.abs(num) >= 1e4 || Math.abs(num) < 0.01) return num.toExponential(2);
  return num.toFixed(2);
}

function syncPresetButtons() {
  document.querySelectorAll('.preset-btn').forEach(btn => {
    const isActive = btn.dataset.preset === activePreset;
    btn.className = isActive
      ? 'preset-btn text-left text-xs p-2 rounded-lg border border-blue-500 bg-blue-50 font-semibold text-blue-800 shadow-xs transition'
      : 'preset-btn text-left text-xs p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 font-medium text-slate-700 transition';
  });
  els.customBadge.classList.toggle('hidden', activePreset !== null);
}

function syncFlowDirButtons() {
  document.querySelectorAll('.dir-btn').forEach(btn => {
    const active = btn.dataset.dir === flowDir;
    btn.className = active
      ? 'dir-btn py-1 text-xs font-bold rounded-md border border-indigo-600 bg-indigo-600 text-white transition'
      : 'dir-btn py-1 text-xs font-semibold rounded-md border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50 transition';
  });
}

function syncQuizUI() {
  els.btnQuiz.textContent = quizMode ? '🙈 Mod Uji: AKTIF' : '👁 Mod Uji Pemahaman';
  els.btnQuiz.className = quizMode
    ? 'text-xs font-bold bg-amber-500 text-white border border-amber-600 px-2.5 py-1.5 rounded-lg shadow-xs transition'
    : 'text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-300 px-2.5 py-1.5 rounded-lg hover:bg-amber-50 hover:border-amber-300 transition';
  els.quizMetricsBox.classList.toggle('hidden', !quizMode);
  els.liveMetricsBox.classList.toggle('hidden', quizMode);
}

function switchTab(tabName) {
  activeTab = tabName;
  ['sim', 'calc', 'compare', 'notes'].forEach(t => {
    document.getElementById(`tab-${t}`).classList.toggle('hidden', t !== tabName);
  });
  document.querySelectorAll('.tab-btn').forEach(btn => {
    const active = btn.dataset.tab === tabName;
    btn.className = active
      ? 'tab-btn px-3.5 py-1.5 text-xs font-bold rounded-lg transition bg-blue-600 text-white shadow-xs'
      : 'tab-btn px-3.5 py-1.5 text-xs font-semibold rounded-lg transition text-slate-600 hover:bg-slate-100';
  });
  if (tabName === 'sim') {
    setTimeout(() => { sim.resize(); update(); }, 20);
  } else {
    update();
  }
}

function renderCalculationTab(params, res) {
  if (quizMode) {
    els.calcContent.innerHTML = `
      <div class="p-8 rounded-2xl bg-amber-50/70 border border-amber-200 text-center space-y-3">
        <div class="text-sm font-bold text-amber-900 uppercase">Mod Uji Pemahaman Sedang Aktif</div>
        <p class="text-xs text-amber-900/90 max-w-md mx-auto">
          Langkah pengiraan dan jawapan akhir disembunyikan. Cuba kira <strong>T<sub>f</sub>, Re, Gr, Ri, Nu<sub>F</sub>, Nu<sub>N</sub>, Nu<sub>mixed</sub>, h̄</strong> dan <strong>q"</strong> secara manual menggunakan parameter pada bar atas dahulu.
        </p>
        <button id="btnRevealCalc" class="text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg shadow-xs transition">
          👁 Dedah Jalan Kerja &amp; Jawapan
        </button>
      </div>
    `;
    document.getElementById('btnRevealCalc').addEventListener('click', () => {
      quizMode = false;
      update();
    });
    return;
  }

  const gMeta = GEOM_META[params.geometry];
  const d = gMeta.dimLabel;
  const signSym = res.flowMode === 'Opposing' ? '−' : '+';
  const wrapL = res.flowMode === 'Opposing' ? '|' : '(';
  const wrapR = res.flowMode === 'Opposing' ? '|' : ')';

  els.calcContent.innerHTML = `
    <div class="grid grid-cols-1 lg:grid-cols-3 gap-3">
      <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
        <h3 class="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">1. Andaian Fizikal</h3>
        <ul class="text-xs text-slate-700 space-y-1.5 list-disc pl-4">
          <li>Aliran dalam keadaan <strong>mantap (steady-state)</strong> dan permukaan isoterma (T<sub>s</sub> = ${params.Ts}°C).</li>
          <li>Bendalir tak boleh mampat dengan penghampiran Boussinesq; sinaran haba diabaikan.</li>
          <li>Semua sifat termofizikal dinilai pada suhu filem <strong>T<sub>f</sub> = ${res.Tf.toFixed(1)}°C</strong>.</li>
        </ul>
      </div>

      <div class="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200">
        <h3 class="text-xs font-bold uppercase tracking-wider text-blue-800 mb-2">2. Sifat ${res.props.name} pada T<sub>f</sub> = ${res.Tf.toFixed(1)}°C</h3>
        <div class="space-y-1.5 text-xs font-mono text-slate-800">
          <div class="flex justify-between"><span>Kelikatan Kinematik (ν)</span><strong>${res.props.nu.toExponential(2)} m²/s</strong></div>
          <div class="flex justify-between"><span>Kekonduksian Terma (k)</span><strong>${res.props.k.toFixed(4)} W/m·K</strong></div>
          <div class="flex justify-between"><span>Nombor Prandtl (Pr)</span><strong>${res.props.Pr.toFixed(2)}</strong></div>
          <div class="flex justify-between"><span>Pekali Pengembangan (β)</span><strong>${res.props.beta.toExponential(2)} K⁻¹</strong></div>
        </div>
      </div>

      <div class="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
        <h3 class="text-xs font-bold uppercase tracking-wider text-emerald-800 mb-2">3. Semakan Julat Sah &amp; Rejim</h3>
        <div class="text-xs text-emerald-950 space-y-1.5">
          <p><strong>Geometri:</strong> ${gMeta.name} (${d} = ${params.size.toFixed(2)} m)</p>
          <p><strong>Paksaan:</strong> ${res.forcedFormulaName} (${res.forcedRegime})</p>
          <p><strong>Semulajadi:</strong> ${res.naturalFormulaName} (${res.naturalRegime})</p>
          <p><strong>Rejim Ri:</strong> <strong>${res.regime} (${res.flowMode})</strong></p>
        </div>
      </div>
    </div>

    <div class="border border-slate-200 rounded-xl overflow-hidden">
      <div class="bg-slate-900 text-white px-4 py-2 text-xs font-bold uppercase tracking-wider">
        Langkah Pengiraan Berangka (Unit SI)
      </div>
      <div class="divide-y divide-slate-100 text-xs">
        <div class="p-3.5 grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
          <div class="md:col-span-3 font-bold text-slate-800">Langkah 1: Reynolds (Re)</div>
          <div class="md:col-span-6 font-mono text-slate-600">Re = (V<sub>∞</sub> · ${d}) / ν = (${params.velocity.toFixed(2)} · ${params.size.toFixed(2)}) / ${res.props.nu.toExponential(2)}</div>
          <div class="md:col-span-3 md:text-right font-mono font-bold text-blue-700">${formatSci(res.Re)}</div>
        </div>
        <div class="p-3.5 grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
          <div class="md:col-span-3 font-bold text-slate-800">Langkah 2: Grashof &amp; Rayleigh</div>
          <div class="md:col-span-6 font-mono text-slate-600">Gr = g·β·|ΔT|·${d}³/ν² = ${formatSci(res.Gr)} &nbsp;|&nbsp; Ra = Gr·Pr</div>
          <div class="md:col-span-3 md:text-right font-mono font-bold text-slate-900">Ra = ${formatSci(res.Ra)}</div>
        </div>
        <div class="p-3.5 grid grid-cols-1 md:grid-cols-12 gap-2 items-center bg-indigo-50/50">
          <div class="md:col-span-3 font-bold text-indigo-900">Langkah 3: Nisbah Richardson</div>
          <div class="md:col-span-6 font-mono text-indigo-800">Ri = Gr / Re² = ${formatSci(res.Gr)} / (${formatSci(res.Re)})²</div>
          <div class="md:col-span-3 md:text-right font-mono font-bold text-indigo-700">Ri = ${res.Ri.toFixed(3)}</div>
        </div>
        <div class="p-3.5 grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
          <div class="md:col-span-3 font-bold text-slate-800">Langkah 4: Nu Paksaan &amp; Alami</div>
          <div class="md:col-span-6 font-mono text-slate-600">${res.forcedFormulaText}<br/>${res.naturalFormulaText}</div>
          <div class="md:col-span-3 md:text-right font-mono font-bold text-slate-900">Nu<sub>F</sub>=${res.Nu_F.toFixed(1)} | Nu<sub>N</sub>=${res.Nu_N.toFixed(1)}</div>
        </div>
        <div class="p-3.5 grid grid-cols-1 md:grid-cols-12 gap-2 items-center bg-purple-50/40">
          <div class="md:col-span-3 font-bold text-purple-900">Langkah 5: Nu Campuran (${res.flowMode})</div>
          <div class="md:col-span-6 font-mono text-purple-800">Nu<sub>mixed</sub> = ${wrapL}Nu<sub>F</sub>³ ${signSym} Nu<sub>N</sub>³${wrapR}<sup>1/3</sup> = ${wrapL}${res.Nu_F.toFixed(1)}³ ${signSym} ${res.Nu_N.toFixed(1)}³${wrapR}<sup>1/3</sup></div>
          <div class="md:col-span-3 md:text-right font-mono font-bold text-purple-700">${res.Nu_mixed.toFixed(2)}</div>
        </div>
        <div class="p-3.5 grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
          <div class="md:col-span-3 font-bold text-slate-800">Langkah 6: Pekali Haba (h̄)</div>
          <div class="md:col-span-6 font-mono text-slate-600">h̄ = (Nu<sub>mixed</sub> · k) / ${d} = (${res.Nu_mixed.toFixed(2)} · ${res.props.k.toFixed(4)}) / ${params.size.toFixed(2)}</div>
          <div class="md:col-span-3 md:text-right font-mono font-bold text-cyan-700">${res.h.toFixed(2)} W/m²·K</div>
        </div>
        <div class="p-3.5 grid grid-cols-1 md:grid-cols-12 gap-2 items-center bg-rose-50/40">
          <div class="md:col-span-3 font-bold text-slate-800">Langkah 7: Fluks &amp; Kadar Haba</div>
          <div class="md:col-span-6 font-mono text-slate-600">q" = h̄·(T<sub>s</sub>−T<sub>∞</sub>) = ${Math.abs(res.qFlux).toFixed(0)} W/m² &nbsp;|&nbsp; ${gMeta.qLbl} = q"·A</div>
          <div class="md:col-span-3 md:text-right font-mono font-bold text-rose-700">${Math.abs(res.Q_total).toFixed(1)} ${gMeta.qUnit}</div>
        </div>
      </div>
    </div>
  `;
}

function renderCompareTab(params, res) {
  const hAssist = (res.Nu_assist * res.props.k) / params.size;
  const hOppose = (res.Nu_oppose * res.props.k) / params.size;
  const errIgnoreBuoy = res.h > 0.01 ? (Math.abs(res.h - res.h_F) / res.h) * 100 : 0;
  const errIgnoreForced = res.h > 0.01 ? (Math.abs(res.h - res.h_N) / res.h) * 100 : 0;

  const cards = [
    {
      title: 'Paksaan Sahaja (Nu_F)',
      h: res.h_F, nu: res.Nu_F, color: 'bg-blue-500',
      note: 'Jika pelajar mengabaikan daya apungan sepenuhnya.',
      active: false
    },
    {
      title: 'Semulajadi Sahaja (Nu_N)',
      h: res.h_N, nu: res.Nu_N, color: 'bg-orange-500',
      note: 'Jika kipas / aliran paksaan dimatikan (V∞ = 0).',
      active: false
    },
    {
      title: params.geometry === 'plate' ? 'Campuran Assisting (+)' : 'Campuran Transverse (+)',
      h: hAssist, nu: res.Nu_assist, color: 'bg-emerald-500',
      note: 'Apungan membantu/melintang aliran paksaan (Nu³ = Nu_F³ + Nu_N³).',
      active: res.flowMode !== 'Opposing'
    },
    {
      title: 'Campuran Opposing (−)',
      h: hOppose, nu: res.Nu_oppose, color: 'bg-rose-500',
      note: params.geometry === 'plate'
        ? 'Apungan menentang aliran paksaan (Nu³ = |Nu_F³ − Nu_N³|).'
        : 'Hanya berlaku pada aliran selari bertentangan (cth: Plat Menegak).',
      active: res.flowMode === 'Opposing'
    }
  ];

  const maxH = Math.max(0.1, ...cards.map(c => c.h));

  els.compareContent.innerHTML = `
    <div class="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 text-xs leading-relaxed">
      <strong class="text-indigo-950">Analisis Ralat Kejuruteraan (Ri = ${res.Ri.toFixed(3)} — ${res.regime}):</strong>
      Jika anda <strong>mengabaikan kesan apungan</strong> (mengira paksaan sahaja), ralat anggaran pekali h̄ ialah <strong>${errIgnoreBuoy.toFixed(1)}%</strong>.
      Sebaliknya, jika anda <strong>mengabaikan aliran paksaan</strong> (mengira semulajadi sahaja), ralat anggaran ialah <strong>${errIgnoreForced.toFixed(1)}%</strong>.
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
      ${cards.map(c => {
        const pct = Math.round((c.h / maxH) * 100);
        return `
          <div class="p-4 rounded-xl border ${c.active ? 'border-indigo-500 bg-indigo-50/40 ring-1 ring-indigo-200' : 'border-slate-200 bg-white'}">
            <div class="flex items-center justify-between mb-1.5">
              <span class="text-xs font-bold text-slate-900">${c.title} ${c.active ? '<span class="text-[9px] bg-indigo-600 text-white px-1.5 py-0.5 rounded ml-1">Aktif</span>' : ''}</span>
              <span class="text-xs font-mono font-bold text-slate-700">Nu = ${c.nu.toFixed(1)}</span>
            </div>
            <div class="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden mb-2">
              <div class="h-full ${c.color} rounded-full" style="width:${pct}%"></div>
            </div>
            <div class="flex justify-between text-xs font-mono text-slate-700 mb-1.5">
              <span>h̄ = <strong>${c.h.toFixed(2)}</strong> W/m²·K</span>
              <span>|q"| = <strong>${(c.h * res.absDT).toFixed(0)}</strong> W/m²</span>
            </div>
            <p class="text-[11px] text-slate-600">${c.note}</p>
          </div>
        `;
      }).join('')}
    </div>

    <div class="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
      <div class="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs leading-relaxed">
        <h3 class="font-bold text-amber-900 mb-1">❌ Salah Faham Lazim Pelajar</h3>
        <p class="text-amber-950">"Menambah kipas kecil sentiasa meningkatkan penyejukan komponen panas." — <strong>Salah!</strong> Jika kipas ditiup ke <strong>bawah</strong> (Opposing) pada halaju rendah (Ri ≈ 1), ia melawan udara panas yang sedang naik dan boleh menyebabkan penyejukan menjadi <strong>lebih teruk</strong> daripada tiada kipas!</p>
      </div>
      <div class="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs leading-relaxed">
        <h3 class="font-bold text-emerald-900 mb-1">✅ Prinsip Reka Bentuk Jurutera</h3>
        <p class="text-emerald-950">Sentiasa halakan aliran kipas penyejuk komponen elektronik panas <strong>ke atas (Assisting)</strong> supaya selari dengan daya apungan semula jadi. Ini meminimumkan kuasa kipas dan mengelakkan zon udara panas terperangkap (*hot spots*).</p>
      </div>
    </div>
  `;
}

function update() {
  const geom = els.geometry.value;
  const gMeta = GEOM_META[geom];
  els.flowDirBox.classList.toggle('hidden', geom !== 'plate');
  els.lblSize.textContent = gMeta.sizeLabel;
  els.mQTotalLbl.textContent = gMeta.qLbl;

  const params = {
    geometry: geom,
    fluid: els.fluid.value,
    Ts: Number(els.sliderTs.value),
    Tinf: Number(els.sliderTinf.value),
    velocity: Number(els.sliderVel.value),
    size: Number(els.sliderSize.value),
    flowDir
  };

  els.valTs.textContent = `${params.Ts} °C`;
  els.valTinf.textContent = `${params.Tinf} °C`;
  els.valVel.textContent = `${params.velocity.toFixed(2)} m/s`;
  els.valSize.textContent = `${params.size.toFixed(2)} m`;

  const res = calculateMixedConvection(params);

  els.activeContextPill.textContent = `${gMeta.short} (${res.flowMode}) | ${res.props.name} | Ts=${params.Ts}°C, T∞=${params.Tinf}°C, V∞=${params.velocity.toFixed(2)} m/s`;
  els.metricTf.textContent = `T_f = ${res.Tf.toFixed(1)} °C`;
  els.mRe.textContent = formatSci(res.Re);
  els.mGr.textContent = formatSci(res.Gr);
  els.mRi.textContent = res.Ri.toFixed(3);
  els.mNuSplit.textContent = `${res.Nu_F.toFixed(1)} | ${res.Nu_N.toFixed(1)}`;
  els.mNuMix.textContent = res.Nu_mixed.toFixed(1);
  els.mH.textContent = `${res.h.toFixed(2)} W/m²·K`;
  els.mQflux.textContent = `${Math.abs(res.qFlux).toFixed(0)} W/m²`;
  els.mQTotal.textContent = `${Math.abs(res.Q_total).toFixed(1)} ${gMeta.qUnit}`;
  els.corrLabel.textContent = `${res.forcedFormulaName} + ${res.naturalFormulaName}`;

  // Kemas kini penanda Skala Logaritma Ri (0.01 .. 100)
  const clampedRi = Math.max(0.01, Math.min(100, res.Ri));
  const riPct = ((Math.log10(clampedRi) + 2) / 4) * 100;
  els.riMarker.style.left = `${riPct}%`;

  // Lencana Mod & Rejim
  els.modeBadge.textContent = res.flowMode;
  els.modeBadge.className = res.flowMode === 'Assisting'
    ? 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800'
    : (res.flowMode === 'Opposing'
      ? 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800'
      : 'text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-800');

  els.regimeBadge.textContent = quizMode ? 'Rejim: ???' : res.regime;
  const regStyles = {
    forced: 'bg-blue-100 text-blue-800',
    mixed: 'bg-purple-100 text-purple-800',
    natural: 'bg-orange-100 text-orange-800'
  };
  els.regimeBadge.className = `text-[11px] font-bold px-2.5 py-0.5 rounded-full ${quizMode ? 'bg-amber-100 text-amber-800' : regStyles[res.regimeLevel]}`;

  const diagStyles = {
    good: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    mixed: 'bg-purple-50 border-purple-200 text-purple-900',
    natural: 'bg-orange-50 border-orange-200 text-orange-900',
    warn: 'bg-rose-50 border-rose-200 text-rose-900',
    neutral: 'bg-slate-100 border-slate-200 text-slate-700'
  };
  els.diagnosisBox.className = `mt-auto p-3 rounded-lg border text-xs leading-relaxed ${diagStyles[res.diagnosis.level]}`;
  els.diagnosisBox.innerHTML = `<strong class="block mb-0.5">Diagnosis Fizikal:</strong>${quizMode ? 'Mod Uji Pemahaman aktif — analisis kesan arah aliran dan nisbah Ri secara manual dahulu.' : res.diagnosis.text}`;

  syncPresetButtons();
  syncFlowDirButtons();
  syncQuizUI();

  if (activeTab === 'sim') {
    renderMixedCharts(els, params, res, quizMode);
  } else if (activeTab === 'calc') {
    renderCalculationTab(params, res);
  } else if (activeTab === 'compare') {
    renderCompareTab(params, res);
  }

  sim.updateState(params, res, {
    showCallouts: els.toggleCallouts.checked,
    showBL: els.toggleBL.checked,
    isPaused,
    quizMode
  });
}

function flipTemperatures() {
  const oldTs = els.sliderTs.value;
  els.sliderTs.value = els.sliderTinf.value;
  els.sliderTinf.value = oldTs;
  activePreset = null;
  update();
}

['geometry', 'fluid', 'sliderTs', 'sliderTinf', 'sliderVel', 'sliderSize'].forEach(id => {
  els[id].addEventListener('input', () => {
    activePreset = null;
    update();
  });
});

['toggleCallouts', 'toggleBL'].forEach(id => {
  els[id].addEventListener('input', update);
});

document.querySelectorAll('.dir-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    flowDir = btn.dataset.dir;
    activePreset = null;
    update();
  });
});

document.querySelectorAll('.preset-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    activePreset = btn.dataset.preset;
    const p = PRESETS[activePreset];
    els.geometry.value = p.geometry;
    els.fluid.value = p.fluid;
    els.sliderTs.value = p.Ts;
    els.sliderTinf.value = p.Tinf;
    els.sliderVel.value = p.velocity;
    els.sliderSize.value = p.size;
    flowDir = p.flowDir;
    update();
  });
});

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

document.querySelectorAll('.goto-btn').forEach(btn => {
  btn.addEventListener('click', () => switchTab(btn.dataset.goto));
});

els.btnFlipTemp.addEventListener('click', flipTemperatures);
els.btnFlipTempCompare.addEventListener('click', flipTemperatures);

els.btnQuiz.addEventListener('click', () => {
  quizMode = !quizMode;
  update();
});

els.btnRevealQuick.addEventListener('click', () => {
  quizMode = false;
  update();
});

els.btnPause.addEventListener('click', () => {
  isPaused = !isPaused;
  els.btnPause.textContent = isPaused ? '▶ Main' : '⏸ Jeda';
  els.btnPause.className = isPaused
    ? 'text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-300 px-2.5 py-1.5 rounded-lg hover:bg-emerald-200 transition'
    : 'text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300 px-2.5 py-1.5 rounded-lg hover:bg-amber-200 transition';
  update();
});

document.getElementById('btnFullscreen').addEventListener('click', () => {
  window.open(window.location.href, '_blank');
});

function loop() {
  if (activeTab === 'sim') sim.draw();
  requestAnimationFrame(loop);
}

update();
loop();
