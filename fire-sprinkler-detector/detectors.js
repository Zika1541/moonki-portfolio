// 화재감지기 7종: 단면 그림 + 물리량 기반 동작 (교육용 근사, 수치는 예시 설정값)
(function () {
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, p) => a + (b - a) * p;
  const T0 = 20, P0 = 101325, K0 = 273.15;

  /* ---------- 공통 그림 요소 ---------- */
  const defs = (id) => `<defs>
    <linearGradient id="${id}abs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".6" stop-color="#eceef1"/><stop offset="1" stop-color="#c9ced6"/></linearGradient>
    <linearGradient id="${id}absS" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#c9ced6"/><stop offset=".25" stop-color="#f7f8fa"/><stop offset=".75" stop-color="#f1f3f5"/><stop offset="1" stop-color="#bfc5cd"/></linearGradient>
    <linearGradient id="${id}slab" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9aa0a6"/><stop offset="1" stop-color="#c7cbcf"/></linearGradient>
    <linearGradient id="${id}cu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e3a777"/><stop offset=".5" stop-color="#b86f3e"/><stop offset="1" stop-color="#7d4522"/></linearGradient>
    <linearGradient id="${id}steel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef1f4"/><stop offset=".5" stop-color="#a9b1ba"/><stop offset="1" stop-color="#6f7882"/></linearGradient>
    <linearGradient id="${id}pcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f7d4f"/><stop offset="1" stop-color="#1d5535"/></linearGradient>
    <radialGradient id="${id}heat" cx=".5" cy="1" r="1"><stop offset="0" stop-color="#ff7a1a" stop-opacity=".55"/><stop offset=".6" stop-color="#ffb04a" stop-opacity=".18"/><stop offset="1" stop-color="#ffb04a" stop-opacity="0"/></radialGradient>
    <radialGradient id="${id}led" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffd2d2"/><stop offset=".4" stop-color="#ff2a2a"/><stop offset="1" stop-color="#ff2a2a" stop-opacity="0"/></radialGradient>
    <filter id="${id}sh" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="2" stdDeviation="2" flood-opacity=".25"/></filter>
  </defs>`;
  const slab = (id, w = 360) => `<rect x="0" y="0" width="${w}" height="18" fill="url(#${id}slab)"/><line x1="0" y1="18" x2="${w}" y2="18" stroke="#7b8187"/>`;
  const led = (id, x, y, on) => on ? `<circle cx="${x}" cy="${y}" r="9" fill="url(#${id}led)"/><circle cx="${x}" cy="${y}" r="2.6" fill="#ff4040"/>` : `<circle cx="${x}" cy="${y}" r="2.6" fill="#7a1d1d"/>`;
  const contact = (x, y, closed) => `<g stroke-linecap="round"><line x1="${x}" y1="${y}" x2="${x + 14}" y2="${y}" stroke="#b08d3a" stroke-width="3"/><line x1="${x + 28}" y1="${y}" x2="${x + 42}" y2="${y}" stroke="#b08d3a" stroke-width="3"/>
    <line x1="${x + 14}" y1="${y}" x2="${x + 28}" y2="${y - (closed ? 0 : 7)}" stroke="${closed ? '#dc2626' : '#b08d3a'}" stroke-width="3"/><circle cx="${x + 14}" cy="${y}" r="2.5" fill="#6b5420"/><circle cx="${x + 28}" cy="${y}" r="2.5" fill="#6b5420"/></g>`;
  const heatGlow = (id, x, y, w, h, a) => a > 0 ? `<ellipse cx="${x}" cy="${y}" rx="${w}" ry="${h}" fill="url(#${id}heat)" opacity="${a}"/>` : '';
  const flame = (x, y, s) => s <= .02 ? '' : `<g transform="translate(${x},${y}) scale(${s})" opacity=".95"><path d="M-13 0 C-19 -14 -9 -24 -6 -36 C-3 -26 2 -27 3 -20 C5 -31 10 -38 9 -47 C21 -33 22 -14 14 0 Z" fill="#f26b1d"/><path d="M-7 0 C-10 -9 -3 -15 0 -24 C4 -15 9 -10 7 0 Z" fill="#ffd34d"/></g>`;
  const waves = (x, y, a, n = 3, sp = 20) => { if (a <= 0) return ''; let o = ''; const t = performance.now() / 700; for (let i = 0; i < n; i++) { const ox = x + (i - (n - 1) / 2) * sp, ph = (t + i * .37) % 1; o += `<path d="M${ox} ${y - ph * 26} q5 -5 0 -10 q-5 -5 0 -10" fill="none" stroke="#f08a3c" stroke-width="1.8" opacity="${a * (1 - ph)}"/>`; } return o; };
  // 미니 그래프: hist = [[t, v]], thr = 기준선
  function plot(x, y, w, h, hist, vmax, thr, color, label, unit) {
    let o = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="#fff" stroke="#d5d9df"/>`;
    o += `<text x="${x + 6}" y="${y + 12}" font-size="9.5" fill="#475569">${label}</text>`;
    const X = (i) => x + 4 + i / Math.max(1, 59) * (w - 8), Y = (v) => y + h - 5 - clamp(v / vmax) * (h - 22);
    if (thr != null) o += `<line x1="${x + 3}" y1="${Y(thr)}" x2="${x + w - 3}" y2="${Y(thr)}" stroke="#dc2626" stroke-dasharray="3 2"/><text x="${x + w - 4}" y="${Y(thr) - 2}" font-size="8.5" text-anchor="end" fill="#dc2626">작동 기준</text>`;
    const pts = hist.slice(-60).map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
    if (pts) o += `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2"/>`;
    const last = hist.length ? hist[hist.length - 1] : 0;
    o += `<text x="${x + w - 6}" y="${y + 12}" font-size="10" text-anchor="end" font-weight="700" fill="${color}">${unit(last)}</text>`;
    return o;
  }

  /* ---------- 물리 모델 ---------- */
  // mode: fast = 화재(15℃/분 상승), slow = 난방(1℃/분 상승)
  const rate = (m) => m === 'slow' ? 1 / 60 : 15 / 60;   // K/s
  const M = {
    tube: { speed: { fast: 2, slow: 20 }, init: () => ({ dP: 0, T: T0 }),
      step(s, dt, m) { // 공기관 전체 길이 중 25%가 가열, 이상기체 + 리크(τ=40s)
        const f = m === 'slow' ? 1 : .25; const dTdt = rate(m); s.T = T0 + dTdt * s.t;
        s.dP += (P0 * f * dTdt / (K0 + s.T) - s.dP / 40) * dt; s.v = s.dP; s.alarm = s.alarm || s.dP >= 250; } },
    tc: { speed: { fast: 5, slow: 20 }, init: () => ({ Th: T0, Tc: T0 }),
      step(s, dt, m) { // K형 열전대 41µV/K, 가열부 2개 직렬, 기준접점은 실온
        const dTdt = rate(m); s.Th = T0 + dTdt * s.t; s.Tc = m === 'slow' ? s.Th : T0;
        s.v = 2 * 0.041 * (s.Th - s.Tc); s.alarm = s.alarm || s.v >= 3; } },
    semi: { speed: { fast: 4, slow: 20 }, init: () => ({ Tc: T0, Th: T0 }),
      step(s, dt, m) { // 열반도체(Bi₂Te₃계) 2mV/K, 냉접면은 τ=60s로 뒤따라옴 → 빠른 상승에서만 온도차
        const dTdt = rate(m); s.Th = T0 + dTdt * s.t; s.Tc += (s.Th - s.Tc) / 60 * dt;
        s.v = 2.0 * (s.Th - s.Tc); s.alarm = s.alarm || s.v >= 20; } },
    spot: { speed: { fast: 2, slow: 20 }, init: () => ({ dP: 0, Ti: T0, T: T0 }),
      step(s, dt, m) { // 공기실(τ_열=12s) + 리크 구멍(τ=8s)
        const dTdt = rate(m); s.T = T0 + dTdt * s.t; const prev = s.Ti; s.Ti += (s.T - s.Ti) / 12 * dt;
        s.dP += (P0 * (s.Ti - prev) / (K0 + s.Ti) - s.dP / 8 * dt); s.v = s.dP; s.alarm = s.alarm || s.dP >= 300; } },
    fixed: { speed: { fast: 6, slow: 40 }, init: () => ({ Te: T0, T: T0 }),
      step(s, dt, m) { // 바이메탈 열지연 τ=30s, 공칭작동온도 70℃(예시)
        const dTdt = rate(m); s.T = T0 + dTdt * s.t; s.Te += (s.T - s.Te) / 30 * dt; s.v = s.Te; s.alarm = s.alarm || s.Te >= 70; } },
    ion: { speed: { fast: 1, slow: 1 }, init: () => ({ ob: 0, v: 30 }),
      step(s, dt, m) { // 감광률 0→15 %/m (60초), 작은 입자일수록 이온 전류 감소가 큼
        s.ob = Math.min(15, s.t / 4); const k = m === 'slow' ? .02 : .06; s.v = 30 * Math.exp(-k * s.ob); s.alarm = s.alarm || s.v <= 24; } },
    photo: { speed: { fast: 1, slow: 1 }, init: () => ({ ob: 0 }),
      step(s, dt, m) { // 산란광은 큰 입자(훈소 연기)에 강하게 반응
        s.ob = Math.min(15, s.t / 4); const k = m === 'slow' ? 1.0 : .35; s.v = k * s.ob; s.alarm = s.alarm || s.v >= 5; } },
  };

  /* ---------- 그림 ---------- */
  const R = {
    tube(id, s, m) {
      const heat = clamp((s.T - T0) / 40), slow = m === 'slow';
      let o = slab(id);
      o += heatGlow(id, slow ? 180 : 205, 30, slow ? 200 : 60, 40, heat);
      // 동관(외경 2mm) 루프
      o += `<path d="M30 30 H330 V44 H30 Z" fill="none" stroke="url(#${id}cu)" stroke-width="4" stroke-linejoin="round"/>`;
      if (!slow) o += `<rect x="168" y="25" width="76" height="24" fill="none" stroke="#ff6a00" stroke-width="${2 + heat * 4}" opacity="${heat * .6}" rx="3"/>`;
      // 공기 흐름(압력 전달)
      const n = 7, t = performance.now() / 900; for (let i = 0; i < n && s.dP > 5; i++) { const ph = (t + i / n) % 1; o += `<circle cx="${lerp(205, 30, ph)}" cy="${ph < .5 ? 30 : 44}" r="2" fill="#38bdf8" opacity="${clamp(s.dP / 300)}"/>`; }
      o += `<path d="M30 37 H18 V96" fill="none" stroke="url(#${id}cu)" stroke-width="4"/>`;
      // 검출부(벽면 함)
      o += `<g filter="url(#${id}sh)"><rect x="4" y="96" width="120" height="96" rx="8" fill="url(#${id}abs)" stroke="#9aa3ad"/></g>`;
      const b = clamp(s.dP / 400) * 13;
      o += `<rect x="18" y="150" width="92" height="26" rx="3" fill="#e0f2fe" stroke="#64748b"/><path d="M18 150 Q64 ${150 - b} 110 150" fill="#bae6fd" stroke="#0369a1" stroke-width="2"/>`;
      o += `<text x="64" y="168" text-anchor="middle" font-size="9.5" fill="#0c4a6e">다이어프램</text>`;
      o += contact(43, 128, s.alarm) + led(id, 112, 106, s.alarm);
      o += `<text x="64" y="206" text-anchor="middle" font-size="10" fill="#475569">검출부(벽면)</text>`;
      o += waves(206, 110, heat) + (slow ? '' : flame(206, 150, .4 + heat * .6));
      o += plot(232, 96, 122, 96, s.hist, 450, 250, '#0369a1', '관 내 압력 상승', v => Math.round(v) + ' Pa');
      return o;
    },
    tc(id, s, m) {
      const slow = m === 'slow', heat = clamp((s.Th - T0) / 50);
      let o = slab(id) + heatGlow(id, slow ? 180 : 130, 30, slow ? 200 : 70, 40, heat);
      o += `<path d="M14 40 H340 V104" fill="none" stroke="#475569" stroke-width="1.5"/>`;
      [50, 100, 150, 200, 250, 300].forEach((x, i) => {
        const hot = slow || (i === 1 || i === 2);
        o += `<path d="M${x - 11} 40 L${x} 24" stroke="url(#${id}cu)" stroke-width="3" fill="none"/><path d="M${x} 24 L${x + 11} 40" stroke="url(#${id}steel)" stroke-width="3" fill="none"/>`;
        o += `<circle cx="${x}" cy="24" r="3.6" fill="${hot && heat > 0 ? `rgb(${Math.round(lerp(160, 255, heat))},${Math.round(lerp(160, 70, heat))},60)` : '#9ca3af'}" stroke="#4b5563" stroke-width=".8"/>`;
      });
      o += `<text x="12" y="58" font-size="9.5" fill="#475569">열전대부: 구리 + 콘스탄탄 접점, 직렬 연결</text>`;
      o += waves(125, 110, slow ? 0 : heat) + (slow ? '' : flame(125, 150, .4 + heat * .6));
      o += `<g filter="url(#${id}sh)"><rect x="248" y="104" width="106" height="62" rx="8" fill="url(#${id}abs)" stroke="#9aa3ad"/></g>`;
      o += meter(301, 150, s.v / 6, 3 / 6, id) + led(id, 344, 114, s.alarm);
      o += plot(8, 120, 200, 80, s.hist, 6, 3, '#b45309', slow ? '실내 전체가 같이 데워짐 → 온도차 없음' : '열기전력(가열부 − 기준접점)', v => v.toFixed(2) + ' mV');
      return o;
    },
    semi(id, s, m) {
      const slow = m === 'slow', heat = clamp((s.Th - T0) / 50);
      let o = slab(id) + heatGlow(id, 150, 30, slow ? 200 : 80, 40, heat);
      o += `<rect x="100" y="18" width="100" height="9" fill="url(#${id}steel)"/><text x="150" y="13" text-anchor="middle" font-size="9" fill="#f8fafc">수열판</text>`;
      for (let i = 0; i < 8; i++) o += `<rect x="${118 + i * 8}" y="27" width="6" height="14" fill="${i % 2 ? '#3b4a6b' : '#6b4a3b'}"/>`;
      o += `<rect x="114" y="41" width="72" height="5" fill="url(#${id}steel)"/>`;
      o += `<text x="150" y="58" text-anchor="middle" font-size="9.5" fill="#475569">열반도체 소자(P·N형 교대)</text>`;
      o += `<text x="150" y="70" text-anchor="middle" font-size="9.5" fill="#475569">위 ${s.Th.toFixed(1)}℃ · 아래 ${s.Tc.toFixed(1)}℃</text>`;
      o += `<path d="M186 34 H340 V104" fill="none" stroke="#475569" stroke-width="1.5"/>`;
      o += waves(150, 112, slow ? 0 : heat) + (slow ? '' : flame(150, 150, .4 + heat * .6));
      o += `<g filter="url(#${id}sh)"><rect x="248" y="104" width="106" height="62" rx="8" fill="url(#${id}abs)" stroke="#9aa3ad"/></g>`;
      o += meter(301, 150, s.v / 40, 20 / 40, id) + led(id, 344, 114, s.alarm);
      o += plot(8, 120, 200, 80, s.hist, 40, 20, '#7c3aed', '열기전력(위·아래 온도차 × 2 mV/℃)', v => v.toFixed(1) + ' mV');
      return o;
    },
    spot(id, s, m) {
      const slow = m === 'slow', heat = clamp((s.T - T0) / 40);
      let o = slab(id) + heatGlow(id, 120, 120, 140, 90, heat * (slow ? .5 : 1));
      // 감지기 본체(천장 부착 원형 하우징 단면)
      o += `<g filter="url(#${id}sh)"><path d="M30 18 H210 V34 C210 92 178 112 120 112 C62 112 30 92 30 34 Z" fill="url(#${id}absS)" stroke="#9aa3ad"/></g>`;
      o += `<path d="M36 34 H204" stroke="#c9ced6"/>`;
      for (let i = 0; i < 6; i++) o += `<rect x="${52 + i * 24}" y="92" width="12" height="4" rx="2" fill="#aab1b9"/>`;
      // 감열실(얇은 금속 공기실) + 다이어프램
      o += `<path d="M66 84 C66 66 174 66 174 84 Z" fill="url(#${id}steel)" opacity=".9"/><rect x="72" y="58" width="96" height="22" fill="#e0f2fe" stroke="#64748b"/>`;
      const b = clamp(s.dP / 450) * 12;
      o += `<path d="M72 58 Q120 ${58 - b} 168 58" fill="#bae6fd" stroke="#0369a1" stroke-width="2"/><text x="120" y="74" text-anchor="middle" font-size="9" fill="#0c4a6e">공기실</text>`;
      o += contact(99, 44, s.alarm) + led(id, 196, 104, s.alarm);
      o += `<circle cx="168" cy="76" r="2.2" fill="#0f172a"/><text x="174" y="91" font-size="9" fill="#475569">리크 구멍</text>`;
      if (slow && heat > 0) for (let i = 0; i < 3; i++) { const ph = (performance.now() / 900 + i / 3) % 1; o += `<circle cx="${168 + ph * 26}" cy="${76 + ph * 8}" r="1.8" fill="#38bdf8" opacity="${1 - ph}"/>`; }
      o += waves(120, 150, heat, slow ? 2 : 3) + (slow ? '' : flame(120, 205, .35 + heat * .6));
      o += plot(232, 26, 122, 96, s.hist, 600, 300, '#0369a1', '공기실 압력 상승', v => Math.round(v) + ' Pa');
      o += `<text x="232" y="140" font-size="10" fill="#475569">실내 ${s.T.toFixed(1)}℃</text><text x="232" y="154" font-size="10" fill="#475569">상승률 ${slow ? '1' : '15'}℃/분</text>`;
      return o;
    },
    fixed(id, s, m) {
      const heat = clamp((s.T - T0) / 60), k = clamp((s.Te - T0) / 50);
      let o = slab(id) + heatGlow(id, 120, 120, 140, 90, heat);
      o += `<g filter="url(#${id}sh)"><path d="M30 18 H210 V34 C210 92 178 112 120 112 C62 112 30 92 30 34 Z" fill="url(#${id}absS)" stroke="#9aa3ad"/></g>`;
      for (let i = 0; i < 6; i++) o += `<rect x="${52 + i * 24}" y="92" width="12" height="4" rx="2" fill="#aab1b9"/>`;
      const bend = lerp(0, 22, k);
      o += `<path d="M70 70 Q125 ${70 - bend * .5} 165 ${70 - bend}" fill="none" stroke="url(#${id}cu)" stroke-width="5" stroke-linecap="round"/><path d="M70 75 Q125 ${75 - bend * .5} 165 ${75 - bend}" fill="none" stroke="url(#${id}steel)" stroke-width="5" stroke-linecap="round"/>`;
      o += `<circle cx="168" cy="46" r="3.5" fill="${s.alarm ? '#dc2626' : '#6b5420'}"/><text x="174" y="44" font-size="9" fill="#475569">접점</text><text x="72" y="92" font-size="9" fill="#475569">바이메탈(구리합금 + 철니켈)</text>`;
      o += led(id, 196, 104, s.alarm) + waves(120, 150, heat) + (m === 'slow' ? '' : flame(120, 205, .35 + heat * .6));
      o += plot(232, 26, 122, 96, s.hist, 90, 70, '#b91c1c', '바이메탈 온도', v => v.toFixed(1) + '℃');
      o += `<text x="232" y="140" font-size="10" fill="#475569">실내 ${s.T.toFixed(1)}℃</text><text x="232" y="154" font-size="10" fill="#475569">경과 ${fmt(s.t)}</text>`;
      return o;
    },
    ion(id, s, m) {
      const ob = s.ob || 0;
      let o = `<g filter="url(#${id}sh)"><rect x="18" y="14" width="200" height="150" rx="12" fill="url(#${id}abs)" stroke="#9aa3ad"/></g>`;
      o += `<rect x="34" y="30" width="168" height="112" rx="6" fill="#f8fafc" stroke="#cbd5e1"/>`;
      o += `<rect x="38" y="34" width="7" height="104" fill="url(#${id}steel)"/><rect x="191" y="34" width="7" height="104" fill="url(#${id}steel)"/>`;
      o += `<text x="41" y="152" font-size="10" text-anchor="middle">+</text><text x="195" y="152" font-size="10" text-anchor="middle">−</text>`;
      o += `<circle cx="118" cy="128" r="6" fill="#facc15" stroke="#a16207"/><text x="118" y="178" text-anchor="middle" font-size="9.5" fill="#475569">방사선원(Am-241, 극미량)</text>`;
      const now = performance.now() / 1000, small = m !== 'slow';
      const nIon = 22, stuck = Math.round(nIon * clamp(ob / 15 * (small ? .85 : .35)));
      for (let i = 0; i < nIon; i++) {
        const sp = .25 + ((i * 37) % 10) / 40, ph = (now * sp + i * .13) % 1, y = 42 + ((i * 53) % 90);
        const st = i < stuck, x = st ? 60 + ((i * 71) % 116) : (i % 2 ? lerp(50, 186, ph) : lerp(186, 50, ph));
        o += `<circle cx="${x}" cy="${y}" r="3.2" fill="${st ? '#9ca3af' : (i % 2 ? '#ef4444' : '#3b82f6')}"/>`;
      }
      const nS = Math.round(ob * 2.4);
      for (let i = 0; i < nS; i++) o += `<circle cx="${56 + ((i * 47) % 128) + Math.sin(now + i) * 3}" cy="${40 + ((i * 29) % 96)}" r="${small ? 2.5 + (i % 2) : 5 + (i % 3)}" fill="#52525b" opacity=".35"/>`;
      o += led(id, 204, 26, s.alarm);
      o += plot(230, 20, 124, 96, s.hist, 32, 24, '#2563eb', '이온 전류', v => v.toFixed(1) + ' pA');
      o += `<text x="230" y="136" font-size="10" fill="#475569">감광률 ${ob.toFixed(1)} %/m</text><text x="230" y="150" font-size="10" fill="#475569">${small ? '불꽃 화재(작은 입자)' : '훈소(큰 입자)'}</text>`;
      return o;
    },
    photo(id, s, m) {
      const ob = s.ob || 0, now = performance.now() / 1000, big = m === 'slow';
      let o = `<g filter="url(#${id}sh)"><rect x="18" y="14" width="200" height="150" rx="12" fill="url(#${id}abs)" stroke="#9aa3ad"/></g>`;
      // 미로형 차광벽(래버린스) 안의 어두운 감지실
      o += `<rect x="34" y="30" width="168" height="118" rx="8" fill="#111827"/>`;
      for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; const x = 118 + Math.cos(a) * 70, y = 89 + Math.sin(a) * 50; o += `<path d="M${x} ${y} l${Math.cos(a + 1.2) * 14} ${Math.sin(a + 1.2) * 14}" stroke="#374151" stroke-width="5" stroke-linecap="round"/>`; }
      o += `<rect x="44" y="81" width="22" height="16" rx="3" fill="#fde68a"/><text x="55" y="112" text-anchor="middle" font-size="9" fill="#e5e7eb">적외선 LED</text>`;
      o += `<line x1="66" y1="89" x2="196" y2="89" stroke="#fde68a" stroke-width="2.5" opacity=".55"/><rect x="190" y="80" width="8" height="18" fill="#1f2937"/>`;
      const sig = s.v || 0;
      o += `<rect x="106" y="36" width="24" height="16" rx="3" fill="${s.alarm ? '#ef4444' : '#6b7280'}"/><text x="134" y="48" font-size="9" fill="#e5e7eb">포토다이오드</text>`;
      const n = Math.round(ob * 2.2);
      for (let i = 0; i < n; i++) {
        const x = 78 + ((i * 41) % 110) + Math.sin(now + i) * 4, y = 66 + ((i * 23) % 46) + Math.cos(now * .8 + i) * 4;
        o += `<circle cx="${x}" cy="${y}" r="${big ? 4 + (i % 3) : 2 + (i % 2)}" fill="#9ca3af" opacity=".55"/>`;
        if (Math.abs(y - 89) < 12 && (big || i % 3 === 0)) o += `<line x1="${x}" y1="${y}" x2="118" y2="52" stroke="#fde68a" stroke-width="1" opacity=".75"/>`;
      }
      o += led(id, 204, 26, s.alarm);
      o += plot(230, 20, 124, 96, s.hist, 12, 5, '#d97706', '산란광 신호', v => v.toFixed(1));
      o += `<text x="230" y="136" font-size="10" fill="#475569">감광률 ${ob.toFixed(1)} %/m</text><text x="230" y="150" font-size="10" fill="#475569">${big ? '훈소(큰 입자)' : '불꽃 화재(작은 입자)'}</text>`;
      return o;
    }
  };
  function meter(x, y, v, th, id) {
    const a = lerp(-55, 55, clamp(v)), ta = lerp(-55, 55, th), r = 32;
    const P = (ang, rr) => [x + Math.sin(ang * Math.PI / 180) * rr, y - Math.cos(ang * Math.PI / 180) * rr];
    let o = `<path d="M${P(-55, r)[0]} ${P(-55, r)[1]} A${r} ${r} 0 0 1 ${P(55, r)[0]} ${P(55, r)[1]}" fill="none" stroke="#94a3b8" stroke-width="2"/>`;
    for (let i = 0; i <= 10; i++) { const g = lerp(-55, 55, i / 10); const [a1, b1] = P(g, r), [a2, b2] = P(g, r - (i % 5 ? 4 : 7)); o += `<line x1="${a1}" y1="${b1}" x2="${a2}" y2="${b2}" stroke="#64748b"/>`; }
    const [tx, ty] = P(ta, r + 3), [tx2, ty2] = P(ta, r - 9), [nx, ny] = P(a, r - 3);
    o += `<line x1="${tx}" y1="${ty}" x2="${tx2}" y2="${ty2}" stroke="#dc2626" stroke-width="3"/><line x1="${x}" y1="${y}" x2="${nx}" y2="${ny}" stroke="#111827" stroke-width="2"/><circle cx="${x}" cy="${y}" r="3.5" fill="#111827"/>`;
    o += `<text x="${x}" y="${y + 12}" text-anchor="middle" font-size="9" fill="#475569">미터릴레이</text>`;
    return o;
  }
  const fmt = (t) => Math.floor(t / 60) + '분 ' + String(Math.floor(t % 60)).padStart(2, '0') + '초';

  /* ---------- 카드 ---------- */
  const cards = [...document.querySelectorAll('.det')].map((el, n) => {
    const key = el.dataset.det, svg = el.querySelector('svg');
    svg.setAttribute('viewBox', '0 0 360 212');
    const c = { el, key, svg, id: 'd' + n, on: false, mode: 'fast', stateEl: el.querySelector('.state') };
    const reset = () => { c.s = Object.assign({ t: 0, v: 0, alarm: false, hist: [], acc: 0 }, M[key].init()); c.on = false; c.s.hist.push(c.s.v); };
    reset();
    const [play, rst] = el.querySelectorAll('.btn');
    play.onclick = () => { c.on = !c.on; };
    rst.onclick = reset;
    const sel = el.querySelector('.mode'); if (sel) sel.onchange = () => { c.mode = sel.value; reset(); };
    svg.innerHTML = defs(c.id) + '<g class="body"></g>'; c.g = svg.querySelector('.body');
    return c;
  });
  let last = performance.now();
  function loop(now) {
    const dt = Math.min(.1, (now - last) / 1000); last = now;
    for (const c of cards) {
      const mod = M[c.key], s = c.s;
      if (c.on && s.t < (c.mode === 'slow' && c.key !== 'ion' && c.key !== 'photo' ? 3600 : 400)) {
        const sd = dt * mod.speed[c.mode], n = Math.ceil(sd / .1);
        for (let i = 0; i < n; i++) { s.t += sd / n; mod.step(s, sd / n, c.mode); }
        s.acc += sd; const iv = c.mode === 'slow' && !['ion', 'photo'].includes(c.key) ? 20 : 1;
        if (s.acc >= iv) { s.acc = 0; s.hist.push(s.v); }
      }
      c.g.innerHTML = R[c.key](c.id, s, c.mode);
      const st = s.alarm ? ['alarm', '경보'] : (s.t > 0 ? (c.mode === 'slow' && ['tube', 'tc', 'semi', 'spot'].includes(c.key) ? ['safe', '작동 안 함(정상)'] : ['idle', c.on ? '진행 중' : '일시정지']) : ['idle', '대기']);
      c.stateEl.className = 'state ' + st[0]; c.stateEl.textContent = st[1];
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
