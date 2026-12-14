/* Live PTCI results. Type language and food visuals follow the approved 16-type mockup. */
(function (root) {
  'use strict';

  const data = root.PTCI_DATA;
  const scoring = root.PTCI_SCORING;
  const byCode = Object.fromEntries(data.types.map(type => [type.code, type]));
  const opposites = { C: 'F', F: 'C', L: 'M', M: 'L', T: 'S', S: 'T', B: 'G', G: 'B' };
  const fitLabels = ['유형 전체', '탐험', '조합', '식감', '향'];
  const submittedFeedbackIds = new Set();
  const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  function fitStorageKey(result) { return 'fooding_ptci_fit_v3_' + (result.responseId || 'unlinked'); }
  const attemptStorageKey = 'fooding_ptci_attempt_v1';
  function rememberAttempt(context, result) {
    try { localStorage.setItem(attemptStorageKey, JSON.stringify({ started: state.started, answers: result.answers.join(''), responseId: context.responseId, consentedAt: context.responsePayload.consented_at })); } catch (_) { /* Saving locally is optional. */ }
  }
  function restoreAttempt(result) {
    try {
      const saved = JSON.parse(localStorage.getItem(attemptStorageKey));
      if (saved?.started !== state.started || saved.answers !== result.answers.join('') || !/^[0-9a-f-]{36}$/i.test(saved.responseId) || !saved.consentedAt) return;
      result.responseId = saved.responseId;
      root.PTCI_PILOT_CONTEXT = {
        consented: true, responseId: saved.responseId, status: 'saved', restored: true,
        responsePayload: { id: saved.responseId, consent_version: root.PTCI_PERSISTENCE?.consentVersion || 'ptci-pilot-2026-12-v1', consented_at: saved.consentedAt, started_at: new Date(state.started).toISOString(), answers: [...result.answers], result_code: result.code, axis_means: result.axes.map(axis => Number(axis.mean.toFixed(4))), ...pilotBasics() }
      };
    } catch (_) { /* An older draft can still show its result. */ }
  }

  // Use four consistent color families based on exploration × combination.
  const typePalettes = {
    CL: { accent: '#7b3fb0', light: '#a86bd1', wash: '#f3e7fb' }, // purple
    CM: { accent: '#31845d', light: '#62ad82', wash: '#e7f5ec' }, // green
    FL: { accent: '#3474c5', light: '#6799df', wash: '#e8f0fc' }, // blue
    FM: { accent: '#c58a16', light: '#e4b743', wash: '#fbf3dd' }, // yellow
  };
  function typePalette(type) { return typePalettes[type.code.slice(0, 2)] || typePalettes.CL; }
  function typeColor(type) { return typePalette(type).accent; }
  const paletteOrder = { FL: 0, CM: 1, CL: 2, FM: 3 };
  function orderedByPalette(types) {
    return [...types].sort((a, b) => (paletteOrder[a.code.slice(0, 2)] ?? 99) - (paletteOrder[b.code.slice(0, 2)] ?? 99));
  }
  function typeLegend() {
    return `<div class="r-type-legend" aria-label="유형 색상 안내">${[['FL','파랑'],['CM','초록'],['CL','보라'],['FM','노랑']].map(([code,color]) => `<span><i style="background:${typePalettes[code].accent}"></i>${code} · ${color}</span>`).join('')}</div>`;
  }

  function itemSummary(item) { return `${item.id}번 ${item.score}점`; }
  function itemDetails(items) {
    return items.map(item => `<p><b>${item.id}번 · ${item.score}점</b> ${escapeHtml(QUESTIONS[item.id - 1].text)}</p>`).join('');
  }
  function keywordItem(facet) {
    return `<div class="r-keyword-item"><strong>${escapeHtml(facet.keywordName)}</strong><small>근거 ${facet.evidence.map(itemSummary).join(' · ')}</small>${facet.evidence.length || facet.exceptions.length ? `<details class="r-detail"><summary>내 응답 근거 보기</summary>${itemDetails(facet.evidence)}${facet.exceptions.length ? `<p><b>다르게 답한 문항</b></p>${itemDetails(facet.exceptions)}` : ''}</details>` : ''}</div>`;
  }
  function axisRow(axis) {
    const chosenName = axis.letter === axis.high ? axis.highName : axis.lowName;
    const otherLetter = axis.letter === axis.high ? axis.low : axis.high;
    const otherName = axis.letter === axis.high ? axis.lowName : axis.highName;
    const position = ((axis.mean - 1) / 4 * 100).toFixed(2);
    return `<div class="r-axis-row"><div class="r-axis-main">${axis.name} ${axis.letter}${axis.dominant ? '<span class="r-badge">대표 축</span>' : ''}${axis.near ? '<span class="r-badge">기준점 근처</span>' : ''}<small>${chosenName} · 평균 ${axis.mean.toFixed(2)}/5</small></div><div class="r-track" aria-label="${axis.name} 평균 ${axis.mean.toFixed(2)}점"><div class="r-marker" style="left:${position}%"></div></div><div class="r-opposite">${otherLetter} ${otherName}</div><div class="r-percent">${axis.percent}%</div></div>`;
  }
  function keywordPanel(result) {
    const cards = result.axes.map(axis => `<div class="r-keyword-card"><h3>${axis.name} ${axis.letter}</h3>${axis.allRounder ? `<div class="r-keyword-item"><strong>${escapeHtml(axis.allRounder)}</strong></div>` : ''}${axis.keywords.length ? axis.keywords.map(keywordItem).join('') : '<span class="r-empty">뚜렷한 세부 키워드 없음</span>'}</div>`).join('');
    const counters = result.axes.flatMap(axis => axis.counterKeywords.map(facet => `<p><b>${axis.name} · ${escapeHtml(facet.keywordName)}</b> — ${facet.evidence.map(itemSummary).join(' · ')}</p>`));
    const splits = result.axes.flatMap(axis => axis.splitFacets.map(facet => `<p><b>${axis.name} · ${escapeHtml(facet.name)}</b> — ${escapeHtml(facet.splitSentence)} 높은 응답 ${facet.splitEvidence.high.map(itemSummary).join(' · ')}, 낮은 응답 ${facet.splitEvidence.low.map(itemSummary).join(' · ')}</p>`));
    return `<section class="r-panel"><h2>나의 취향 키워드</h2><p class="r-sub">세부 항목 점수로 고르고, 직접 답한 문항을 근거로 보여 줍니다.</p><div class="r-keyword-grid">${cards}</div><div class="r-counter"><b>함께 볼 특징</b>${counters.length || splits.length ? counters.join('') + splits.join('') : '<p>축 글자와 반대로 뚜렷하게 나온 항목이 없습니다.</p>'}</div></section>`;
  }
  function descriptionPanel(result) {
    return `<section class="r-panel"><h2>나만의 설명</h2><p class="r-sub">같은 유형이라도 문항별 응답에 따라 달라지는 설명입니다.</p><div class="r-description-grid">${result.axes.map(axis => `<div class="r-description"><b>${axis.name}</b><p>${escapeHtml(axis.description)}</p></div>`).join('')}</div></section>`;
  }
  function foodPanel(type) {
    return `<section class="r-panel"><h2>어울릴 만한 한 접시</h2><p class="r-sub">유형별 메뉴 예시입니다. 실제 선호나 섭취 적합성을 보장하지는 않습니다.</p><div class="r-food-grid">${type.foods.map(food => {
      const backgroundSize = food.backgroundSize ?? (food.sheet ? '200% 200%' : 'cover');
      const photoStyle = `background-image:url('${food.src}');background-size:${backgroundSize};background-position:${food.position}`;
      return `<div class="r-food"><div class="r-food-photo" role="img" aria-label="${escapeHtml(food.name)} 사진" style="${photoStyle}"></div><div class="r-food-name">${escapeHtml(food.name)}</div>${food.description ? `<p class="r-food-description">${escapeHtml(food.description)}</p>` : ''}</div>`;
    }).join('')}</div></section>`;
  }
  function otherTypeCard(type, kind, note) {
    return `<button type="button" class="r-other" data-preview-code="${type.code}" style="--card-accent:${typeColor(type)}"><img src="${type.characterSrc}" alt=""><span><span class="kind">${kind} · ${type.code}</span><strong>${escapeHtml(type.name)}</strong><p>${escapeHtml(note)}</p></span></button>`;
  }
  function otherPanel(result, type) {
    const nearest = result.preview ? data.types.find(candidate => candidate.code === [...type.code].map((letter, index) => index === 3 ? opposites[letter] : letter).join('')) : result.nearNeighbor || result.neighbor;
    const opposite = result.preview ? byCode[[...type.code].map(letter => opposites[letter]).join('')] : result.opposite;
    const near = !result.preview && Boolean(result.nearNeighbor);
    const neighborNote = near ? `${result.nearAxis.name} 점수가 기준선 가까이라 함께 읽어 볼 수 있습니다.` : '한 글자만 다른 유형입니다. 비슷한 점과 다른 점을 비교해 보세요.';
    return `<section class="r-panel"><h2>다른 유형</h2><p class="r-sub">한 글자 차이 유형을 먼저, 정반대 유형을 다음에 보여 줍니다.</p><div class="r-other-grid">${otherTypeCard(nearest, '한 글자 차이', neighborNote)}${otherTypeCard(opposite, '정반대로 먹는 유형', '네 글자의 방향이 모두 반대입니다. 궁합을 뜻하지 않습니다.')}</div>${state.actualResult && result.preview ? '<button type="button" class="r-roster-back" id="rBackToMine">나의 실제 결과로 돌아가기</button>' : ''}</section>`;
  }
  function loadFitData(result) {
    try {
      const saved = JSON.parse(localStorage.getItem(fitStorageKey(result)));
      return saved?.answers === result.answers.join('') ? saved : { scores: Array(5).fill(null), demographics: {} };
    } catch (_) { return { scores: Array(5).fill(null), demographics: {} }; }
  }
  function loadFit(result) { return loadFitData(result).scores; }
  function feedbackSubmitted(result) { return Boolean(result && !result.preview && (submittedFeedbackIds.has(fitStorageKey(result)) || loadFitData(result).feedbackSubmitted === true)); }
  function markFeedbackSubmitted(result) {
    submittedFeedbackIds.add(fitStorageKey(result));
    const saved = loadFitData(result);
    saved.feedbackSubmitted = true;
    try { localStorage.setItem(fitStorageKey(result), JSON.stringify(saved)); } catch (_) { /* The current page still retains the submitted state. */ }
  }
  function saveFit(result, scores, demographics = loadFitData(result).demographics) {
    try { localStorage.setItem(fitStorageKey(result), JSON.stringify({ answers: result.answers.join(''), scores, demographics, feedbackSubmitted: loadFitData(result).feedbackSubmitted === true })); } catch (_) { /* Optional local feedback. */ }
  }
  function pilotBasics() {
    const values = state.demographics || {};
    const age = Number(values.age);
    const region = String(values.region || '').trim();
    if (!['여성', '남성', '기타', '응답 원치 않음'].includes(values.gender) ||
        !Number.isInteger(age) || age < 1 || age > 120 || !region || region.length > 40) return {};
    return { gender: values.gender, age, region };
  }
  function fitPanel(result) {
    const saved = loadFitData(result);
    const scores = saved.scores;
    const context = root.PTCI_PILOT_CONTEXT;
    const statusText = { saving: '검사 응답을 서버에 저장하고 있습니다…', saved: '검사 응답이 서버에 저장되었습니다.', failed: '검사 응답 저장에 실패했습니다. 인터넷 연결을 확인하고 다시 검사해 주세요.', 'not-consented': '분석 저장에 동의하지 않아 서버에는 저장되지 않았습니다.' }[context?.status] || '검사 응답은 분석 참여에 동의한 경우에만 서버에 저장됩니다.';
    const feedbackDone = feedbackSubmitted(result);
    const consentAtSubmit = !context?.consented;
    const submitDisabled = feedbackDone || (!consentAtSubmit && context?.status !== 'saved');
    return `<section class="r-panel" id="rFeedbackPanel"><h2 tabindex="-1">결과 만족도 조사</h2><p class="r-sub">결과가 얼마나 잘 맞는지 평가해 주세요. 0부에서 입력한 기본 정보와 만족도는 같은 검사 응답 ID에 연결됩니다.</p><p class="r-data-status" id="rDataStatus" aria-live="polite">${statusText}</p><button type="button" class="r-roster-back" id="rRetryResponse" hidden>검사 응답 다시 전송</button>${consentAtSubmit ? '<label class="r-feedback-consent"><input id="rFeedbackConsent" type="checkbox"><span>파일럿 분석을 위해 0부 기본 정보·검사 응답·만족도를 서버에 저장하는 데 동의합니다.</span></label>' : ''}${fitLabels.map((label, index) => `<div class="r-fit-row"><b>${label}</b><span>이 설명이 나와 잘 맞나요?</span><div class="r-fit-scale" role="group" aria-label="${label} 체감 일치도">${[1,2,3,4,5].map(value => `<button type="button" data-fit="${index}" data-value="${value}" aria-pressed="${scores[index] === value}" ${feedbackDone ? 'disabled' : ''}>${value}</button>`).join('')}</div></div>`).join('')}<button type="button" class="r-roster-back" id="rSubmitFeedback" ${submitDisabled ? 'disabled' : ''}>${feedbackDone ? '만족도 제출 완료' : '만족도 제출'}</button></section>`;
  }
  function reportBlocks(view, type) {
    const blocks = [];
    function add(kind, text) {
      const clean = text.trim().replace(/\s+/g, ' ');
      if (clean) blocks.push([kind, clean]);
    }
    function read(element) {
      // Read collapsed evidence too, and keep the visual order of the result screen.
      if (element.matches('summary, button:not(.r-other), [role="tablist"], .r-food, .r-food-photo, img')) return;
      if (element.matches('.r-interpret-body')) {
        add('h3', '이런 사람이야'); add('p', type.person);
        add('h3', '메뉴 앞에서'); add('p', type.front);
        return;
      }
      if (element.matches('.r-fit-row')) {
        const selected = element.querySelector('[aria-pressed="true"]');
        add('p', element.querySelector('b').textContent + ' · ' + (selected ? selected.textContent + '/5' : '미응답'));
        return;
      }
      if (element.matches('.r-axis-row, .r-other')) {
        const texts = [];
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) if (walker.currentNode.textContent.trim()) texts.push(walker.currentNode.textContent.trim());
        add('p', texts.join(' · '));
        return;
      }
      if (element.matches('h2,h3')) return add(element.tagName.toLowerCase(), element.textContent);
      if (element.matches('p')) return add(element.matches('.r-sub') ? 'note' : 'p', element.textContent);
      if (!element.children.length) return add(element.matches('b,strong') ? 'h3' : 'p', element.textContent);
      for (const child of element.children) read(child);
    }
    add('note', view.querySelector('.r-eyebrow').textContent);
    add('h3', '한 줄 정의');
    add('p', type.tagline);
    add('p', view.querySelector('.r-summary').textContent);
    for (const notice of view.querySelectorAll('.r-notice')) add('note', notice.textContent);
    for (const section of view.querySelectorAll('.r-panel')) read(section);
    return blocks;
  }

  function bindReportForm(view, type) {
    const form = view.querySelector('.r-report-form');
    if (!form) return;
    const field = form.elements.report;
    // A native HTTPS GET also works with mobile download managers that restart a
    // download outside the webview. Keep the report out of the URL and expire it.
    let prepared = null;
    async function prepare() {
      const value = JSON.stringify(reportBlocks(view, type));
      field.value = value;
      prepared = null;
      if (!window.CompressionStream || !window.crypto?.getRandomValues) return;
      try {
        const stream = new Blob([value]).stream().pipeThrough(new CompressionStream('gzip'));
        const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
        if (bytes.length > 4200 || field.value !== value) return;
        prepared = { value, encoded: btoa(String.fromCharCode(...bytes)) };
      } catch (_) { /* The native POST uses the same document without cookies. */ }
    }
    prepare();
    view.querySelectorAll('[data-fit]').forEach(button => button.addEventListener('click', prepare));
    form.addEventListener('submit', event => {
      if (!requireFeedbackForDownload(state.result, view)) { event.preventDefault(); return; }
      field.value = JSON.stringify(reportBlocks(view, type));
      view.querySelector('.r-report-help').hidden = false;
      if (location.protocol === 'file:') {
        event.preventDefault();
        printResult(view, type);
        return;
      }
      if (!navigator.cookieEnabled || !prepared || prepared.value !== field.value) return;
      const token = Array.from(crypto.getRandomValues(new Uint8Array(8)), n => n.toString(16).padStart(2, '0')).join('');
      const url = new URL(form.action);
      url.pathname = url.pathname.replace('/reports/', '/reports/' + token + '/');
      const options = `; Path=${url.pathname}; Max-Age=120; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`;
      const pieces = prepared.encoded.match(/.{1,3000}/g);
      pieces.forEach((piece, i) => { document.cookie = `ptci_${token}_${i}=${piece}${options}`; });
      event.preventDefault();
      location.assign(url);
    });
    view.querySelector('.r-retry-report')?.addEventListener('click', () => {
      if (!requireFeedbackForDownload(state.result, view)) return;
      field.value = JSON.stringify(reportBlocks(view, type));
      form.submit();
    });
    view.querySelector('.r-print-report').addEventListener('click', () => {
      if (requireFeedbackForDownload(state.result, view)) printResult(view, type);
    });
  }

  function requireFeedbackForDownload(result, view) {
    if (feedbackSubmitted(result)) return true;
    const message = view.querySelector('#rDownloadStatus');
    if (message) message.textContent = '결과 만족도 5개 항목을 제출하면 카드와 PDF를 저장할 수 있습니다.';
    const panel = view.querySelector('#rFeedbackPanel');
    panel?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    panel?.querySelector('h2')?.focus({ preventScroll: true });
    return false;
  }

  function printResult(view, type) {
    const blocks = reportBlocks(view, type);
    const paper = document.createElement('article');
    paper.className = 'r-print-document ptci-result';
    const title = document.createElement('h1');
    title.textContent = type.code + ' · ' + type.name;
    paper.append(title);
    for (const [kind, text] of blocks) {
      const line = document.createElement(kind === 'note' ? 'p' : kind);
      line.textContent = text;
      paper.append(line);
      if (kind === 'h2' && text === '어울릴 만한 한 접시') {
        const grid = view.querySelector('.r-food-grid')?.cloneNode(true);
        if (grid) paper.append(grid);
      }
    }
    document.querySelector('.r-print-document')?.remove();
    document.body.append(paper);
    const cleanup = () => paper.remove();
    window.addEventListener('afterprint', cleanup, { once: true });
    window.print();
  }

  function renderPTCIResult() {
    const result = state.result;
    if (!result) return;
    const type = result.type || byCode[result.code];
    if (!type) return;
    const preview = Boolean(result.preview);
    const intro = preview ? type.summary : result.summary;
    const resultView = document.getElementById('resultView');
    const localFile = location.protocol === 'file:';
    const cardId = preview ? type.code : [type.code, ...result.axes.map(axis => axis.percent), ...result.axes.map(axis => axis.mean.toFixed(2))].join('-');
    const cardUrl = `/cards/${cardId}.png`;
    const saveControl = preview ? '' : '<button type="button" class="r-action primary" id="rSaveCard">결과 카드 저장</button>';
    const palette = typePalette(type);
    resultView.innerHTML = `<div class="ptci-result" style="--type-accent:${palette.accent};--type-light:${palette.light};--type-wash:${palette.wash}"><section class="r-hero"><div><div class="r-eyebrow">${preview ? '16유형 안내 · 대표 예시' : '나의 유형 결과 · 65문항 응답 기준'}</div><div class="r-code-row"><span class="r-code">${type.code}</span><h1>${escapeHtml(type.name)}</h1>${type.underReview ? '<span class="r-review">이름 검토 중</span>' : ''}</div><p class="r-tagline"><b>한 줄 정의</b>${escapeHtml(type.tagline)}</p><div class="r-summary">${escapeHtml(intro)}</div></div><img src="${type.characterSrc}" alt="${escapeHtml(type.name)} 캐릭터"></section>${preview ? '<div class="r-notice">유형 설명을 미리 보는 화면입니다. 퍼센트와 나만의 설명은 65문항에 응답한 뒤 계산됩니다.</div>' : ''}${result.notice ? `<div class="r-notice">${escapeHtml(result.notice)}</div>` : ''}${preview ? '' : `<section class="r-panel"><h2>나의 미식 성향 분석</h2><p class="r-sub">글자는 방향, 퍼센트는 기준점에서 기운 정도입니다. 유형에 맞을 확률은 아닙니다. 가장 높은 축이 다음 축보다 10%포인트 이상 높을 때만 대표 축으로 표시합니다.</p>${result.axes.map(axisRow).join('')}</section>${keywordPanel(result)}${descriptionPanel(result)}`}<section class="r-panel"><h2>유형 해석</h2><div class="r-interpret"><div class="r-tabs" role="tablist" aria-label="유형 해석"><button type="button" class="r-tab" role="tab" aria-selected="true" data-tab="person">이런 사람이야</button><button type="button" class="r-tab" role="tab" aria-selected="false" data-tab="front">메뉴 앞에서</button></div><div class="r-interpret-body" role="tabpanel">${escapeHtml(type.person)}</div></div></section>${foodPanel(type)}${otherPanel(result,type)}${preview ? '' : fitPanel(result)}<div class="r-actions">${saveControl}${preview ? '' : `<form class="r-report-form" method="post" action="/reports/PTCI_${type.code}.pdf"><input type="hidden" name="report"><button class="r-action" type="submit">전체 결과 PDF 저장</button></form>`}<button type="button" class="r-action" id="rShare">공유하기</button><button type="button" class="r-action" id="rAllTypes">다른 유형 보기</button></div>${preview ? '' : `<p class="r-download-status" id="rDownloadStatus" aria-live="polite">${feedbackSubmitted(result) ? '만족도 제출 완료 · 카드와 PDF를 저장할 수 있습니다.' : '결과 만족도 5개 항목을 제출하면 카드와 PDF를 저장할 수 있습니다.'}</p>`}${localFile || preview ? '' : `<p id="rSaveHelp" hidden>다운로드가 막히면 <a href="${cardUrl}?view=1" target="_blank" rel="noopener">카드 이미지 열기</a>를 누른 뒤 이미지를 길게 눌러 저장하세요.</p>`}${preview ? '' : `<p class="r-report-help" hidden>${localFile ? '' : '<button type="button" class="r-retry-report">PDF 다시 받기</button> · '}<button type="button" class="r-print-report">전체 결과 인쇄</button></p>`}<div class="r-footer">${localFile ? '' : 'PDF 저장을 누르면 이 화면의 설명을 서버에서 파일로 변환합니다.<br>'}<button type="button" class="r-admin-export" id="rAdminExport">관리자 데이터 엑셀</button><br>FOODING CLUB · PTCI RESULT</div><dialog class="r-admin-dialog" id="rAdminDialog" aria-labelledby="rAdminTitle"><button type="button" class="r-admin-close" id="rAdminClose" aria-label="닫기">×</button><h2 id="rAdminTitle">관리자 데이터 엑셀</h2><p>관리자 비밀번호를 입력하면 응답 데이터를 Excel 파일로 내려받습니다.</p><form id="rAdminForm"><label for="rAdminPassword">관리자 비밀번호</label><input id="rAdminPassword" type="password" autocomplete="off" maxlength="256" required><p class="r-admin-status" id="rAdminStatus" aria-live="polite"></p><button type="submit" class="r-action primary">엑셀 다운로드</button></form></dialog></div>`;
    document.title = `PTCI ${type.code} ${type.name} 결과`;
    resultView.querySelectorAll('[data-tab]').forEach(button => button.addEventListener('click', () => {
      resultView.querySelectorAll('[data-tab]').forEach(other => other.setAttribute('aria-selected', String(other === button)));
      resultView.querySelector('.r-interpret-body').textContent = button.dataset.tab === 'front' ? type.front : type.person;
    }));
    resultView.querySelectorAll('[data-preview-code]').forEach(button => button.addEventListener('click', () => openPTCIType(button.dataset.previewCode)));
    resultView.querySelector('#rBackToMine')?.addEventListener('click', () => { state.result = state.actualResult; show('result'); });
    resultView.querySelectorAll('[data-fit]').forEach(button => button.addEventListener('click', () => {
      const scores = loadFit(result);
      scores[Number(button.dataset.fit)] = Number(button.dataset.value);
      saveFit(result, scores);
      resultView.querySelectorAll(`[data-fit="${button.dataset.fit}"]`).forEach(other => other.setAttribute('aria-pressed', String(other === button)));
    }));
    root.addEventListener('ptci:pilot-status', event => {
      const status = event.detail?.status;
      const message = { saving: '검사 응답을 서버에 저장하고 있습니다…', saved: '검사 응답이 서버에 저장되었습니다.', failed: '검사 응답 저장에 실패했습니다. 인터넷 연결을 확인하고 다시 검사해 주세요.', 'not-consented': '분석 저장에 동의하지 않아 서버에는 저장되지 않았습니다.' }[status];
      const statusElement = resultView.querySelector('#rDataStatus');
      if (statusElement && message) statusElement.textContent = message;
      const retryButton = resultView.querySelector('#rRetryResponse');
      if (retryButton) retryButton.hidden = status !== 'failed';
      const feedbackButton = resultView.querySelector('#rSubmitFeedback');
      const context = root.PTCI_PILOT_CONTEXT;
      if (feedbackButton && context?.consented && !feedbackSubmitted(result)) {
        feedbackButton.disabled = status !== 'saved';
      }
    });
    resultView.querySelector('#rRetryResponse')?.addEventListener('click', async event => {
      const button = event.currentTarget;
      const context = root.PTCI_PILOT_CONTEXT;
      if (!context?.responsePayload || !root.PTCI_PERSISTENCE) return;
      button.disabled = true;
      button.textContent = '전송 중…';
      root.dispatchEvent(new CustomEvent('ptci:pilot-status', { detail: { status: 'saving' } }));
      try {
        await root.PTCI_PERSISTENCE.saveResponse(context.responsePayload);
        context.status = 'saved';
        root.dispatchEvent(new CustomEvent('ptci:pilot-status', { detail: { status: 'saved' } }));
      } catch (error) {
        context.status = error.status === 409 ? 'saved' : 'failed';
        root.dispatchEvent(new CustomEvent('ptci:pilot-status', { detail: { status: context.status } }));
      } finally {
        button.disabled = false;
        button.textContent = '검사 응답 다시 전송';
      }
    });
    resultView.querySelector('#rSubmitFeedback')?.addEventListener('click', async event => {
      const button = event.currentTarget;
      const context = root.PTCI_PILOT_CONTEXT;
      if (!context || !root.PTCI_PERSISTENCE) { alert('검사 정보가 없어 제출할 수 없습니다. 검사를 다시 완료해 주세요.'); return; }
      if (!context.consented) {
        if (!resultView.querySelector('#rFeedbackConsent')?.checked) {
          alert('서버에 제출하려면 파일럿 분석 저장에 동의해 주세요.');
          return;
        }
        context.consented = true;
        context.responseId = result.responseId || crypto.randomUUID();
        result.responseId = context.responseId;
        root.PTCI_ANALYTICS_CONSENT = true;
        context.responsePayload = {
          id: context.responseId,
          consent_version: root.PTCI_PERSISTENCE.consentVersion,
          consented_at: new Date().toISOString(),
          started_at: state.started ? new Date(state.started).toISOString() : null,
          answers: [...result.answers],
          result_code: result.code,
          axis_means: result.axes.map(axis => Number(axis.mean.toFixed(4))),
          ...pilotBasics()
        };
      }
      const values = pilotBasics();
      const scores = loadFit(result);
      if (scores.some(value => !Number.isInteger(value) || value < 1 || value > 5)) {
        alert('만족도 5개 항목을 모두 선택해 주세요.');
        return;
      }
      button.disabled = true;
      button.textContent = '제출 중…';
      try {
        if (context.status !== 'saved' || context.restored) {
          if (context.status === 'saving') throw new Error('응답 저장이 완료될 때까지 잠시 기다려 주세요.');
          resultView.querySelector('#rDataStatus').textContent = '검사 응답을 서버에 저장하고 있습니다…';
          try {
            await root.PTCI_PERSISTENCE.saveResponse(context.responsePayload);
          } catch (error) {
            if (error.status !== 409) throw error;
          }
          context.status = 'saved';
          context.restored = false;
        }
        await root.PTCI_PERSISTENCE.saveFeedback({ response_id: context.responseId, fit_ratings: scores, ...values });
        saveFit(result, scores, values);
        markFeedbackSubmitted(result);
        resultView.querySelector('#rDownloadStatus').textContent = '만족도 제출 완료 · 카드와 PDF를 저장할 수 있습니다.';
        button.textContent = '만족도 제출 완료';
      } catch (error) {
        if (error.status === 409) {
          markFeedbackSubmitted(result);
          resultView.querySelector('#rDownloadStatus').textContent = '만족도 제출 완료 · 카드와 PDF를 저장할 수 있습니다.';
          button.textContent = '만족도 제출 완료';
          resultView.querySelector('#rDataStatus').textContent = '이 응답의 만족도는 이미 제출되었습니다.';
        } else {
          button.disabled = false;
          button.textContent = '다시 제출';
          resultView.querySelector('#rDataStatus').textContent = error.message || '제출에 실패했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.';
        }
      }
    });
    resultView.querySelector('#rSaveCard')?.addEventListener('click', () => {
      if (!requireFeedbackForDownload(result, resultView)) return;
      if (localFile) return saveResultCard(result, type);
      const link = document.createElement('a');
      link.href = cardUrl;
      link.download = `PTCI_${type.code}.png`;
      document.body.append(link);
      link.click();
      link.remove();
      resultView.querySelector('#rSaveHelp').hidden = false;
    });
    bindReportForm(resultView, type);
    resultView.querySelector('#rShare').addEventListener('click', () => shareResult(type));
    resultView.querySelector('#rAllTypes').addEventListener('click', () => show('types'));
    const adminDialog = resultView.querySelector('#rAdminDialog');
    resultView.querySelector('#rAdminExport')?.addEventListener('click', () => {
      adminDialog?.showModal();
      resultView.querySelector('#rAdminPassword')?.focus();
    });
    resultView.querySelector('#rAdminClose')?.addEventListener('click', () => adminDialog?.close());
    resultView.querySelector('#rAdminForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const passwordField = form.querySelector('#rAdminPassword');
      const submitButton = form.querySelector('button[type="submit"]');
      const status = form.querySelector('#rAdminStatus');
      const password = passwordField.value.trim();
      submitButton.disabled = true;
      submitButton.textContent = '엑셀 생성 중…';
      status.textContent = '비밀번호를 확인하고 파일을 준비하고 있습니다.';
      try {
        const response = await fetch('/api/admin-export', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password }),
          cache: 'no-store',
          credentials: 'omit'
        });
        if (!response.ok) {
          const error = await response.json().catch(() => ({}));
          throw new Error(error.error || `다운로드에 실패했습니다. 서버 응답 코드: ${response.status}`);
        }
        const url = URL.createObjectURL(await response.blob());
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = 'PTCI_파일럿_응답데이터.xlsx';
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        passwordField.value = '';
        adminDialog.close();
      } catch (error) {
        status.textContent = error.message || '엑셀 다운로드에 실패했습니다. 잠시 후 다시 시도해 주세요.';
      } finally {
        submitButton.disabled = false;
        submitButton.textContent = '엑셀 다운로드';
      }
    });
  }

  function openPTCIType(code) {
    const type = byCode[code];
    if (!type) return;
    if (state.result?.valid) state.actualResult = state.result;
    state.result = { preview: true, code, type };
    show('result');
  }
  function renderPTCIRoster() {
    const roster = document.getElementById('roster');
    roster.innerHTML = typeLegend() + orderedByPalette(data.types).map(type => `<button type="button" class="roster-card" data-code="${type.code}" style="--card-accent:${typeColor(type)}"><img src="${type.characterSrc}" alt=""><span class="id">${type.code}</span><b>${escapeHtml(type.name)}</b></button>`).join('');
    roster.querySelectorAll('[data-code]').forEach(button => button.addEventListener('click', () => openPTCIType(button.dataset.code)));
  }
  function renderPTCIHomeRoster() {
    const home = document.getElementById('homeRoster');
    home.innerHTML = typeLegend() + orderedByPalette(data.types).map(type => `<button type="button" class="mini-card" data-code="${type.code}" style="--card-accent:${typeColor(type)}" aria-label="${escapeHtml(type.name)} 유형 보기"><span class="code-pill" style="background:${typeColor(type)}">${type.code}</span><img loading="lazy" src="${type.characterSrc}" alt=""><strong>${escapeHtml(type.name)}</strong></button>`).join('');
    home.querySelectorAll('[data-code]').forEach(button => button.addEventListener('click', () => openPTCIType(button.dataset.code)));
  }
  async function shareResult(type) {
    const url = location.protocol.startsWith('http') ? new URL(location.href) : null;
    if (url) { url.search = ''; url.hash = ''; url.searchParams.set('type',type.code); url.searchParams.set('share','20261212'); }
    const text = `FOODING CLUB PTCI · ${type.name} (${type.code})\n${type.summary}${url ? '\n'+url : ''}`;
    if (navigator.share && url) {
      try {
        const probe = new File([''], 'PTCI-share.jpg', { type: 'image/jpeg' });
        if (navigator.canShare?.({ files: [probe] })) {
          const imageResponse = await fetch('/assets/fooding-club-kakao-preview.jpg');
          if (imageResponse.ok) {
            const image = new File([await imageResponse.blob()], 'FOODING_CLUB_PTCI.jpg', { type: 'image/jpeg' });
            try {
              await navigator.share({ files: [image], title: `PTCI ${type.name}`, text: `${type.summary}\n${url}`, url: String(url) });
              return;
            } catch (error) { if (error.name === 'AbortError') return; }
          }
        }
      } catch (_) { /* Fall back to sharing the result link if image sharing is unavailable. */ }
      try { await navigator.share({ title: `PTCI ${type.name}`, text: type.summary, url: String(url) }); return; }
      catch (error) { if (error.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(text); alert('유형 설명과 링크를 복사했어요.'); }
    catch (_) { window.prompt('아래 내용을 복사해 주세요.',text); }
  }
  async function saveResultCard(result, type) {
    const canvas = document.createElement('canvas'); canvas.width = 900; canvas.height = 1360;
    const context = canvas.getContext('2d');
    const palette = typePalette(type);
    const fill = context.createLinearGradient(0, 0, 900, 1360); fill.addColorStop(0, '#fff'); fill.addColorStop(1, palette.wash);
    context.fillStyle = fill; context.fillRect(0, 0, 900, 1360);
    context.textAlign = 'center'; context.fillStyle = '#35123f'; context.font = '900 42px sans-serif'; context.fillText('FOODING CLUB', 450, 62);
    const image = new Image(); image.src = type.characterSrc; await image.decode();
    const scale = Math.min(280 / image.width, 280 / image.height); context.drawImage(image, 450 - image.width * scale / 2, 90, image.width * scale, image.height * scale);
    context.fillStyle = palette.accent; context.font = '900 48px sans-serif'; context.fillText(type.code, 450, 414);
    context.fillStyle = '#35123f'; context.font = '900 38px sans-serif'; context.fillText(type.name, 450, 466);
    context.font = '21px sans-serif'; const lines = wrapCanvasText(context, type.summary, 750); lines.slice(0, 3).forEach((line, index) => context.fillText(line, 450, 510 + index * 28));
    if (result.preview) {
      context.font = '20px sans-serif'; context.fillText('유형 안내 예시 · 실제 점수는 검사 후 표시', 450, 620);
    } else {
      result.axes.forEach((axis, index) => {
        const y = 635 + index * 150;
        const chosen = axis.letter === axis.high ? axis.highName : axis.lowName;
        context.textAlign = 'left'; context.fillStyle = '#35123f'; context.font = '900 25px sans-serif'; context.fillText(`${axis.name} ${axis.letter}`, 78, y + 22);
        context.fillStyle = '#806d86'; context.font = '600 19px sans-serif'; context.fillText(`${chosen} · 평균 ${axis.mean.toFixed(2)}/5`, 78, y + 51);
        const left = 285, right = 645, trackY = y + 43, markerX = left + ((axis.mean - 1) / 4) * (right - left);
        context.lineCap = 'round'; context.lineWidth = 18; context.strokeStyle = '#eadcf0'; context.beginPath(); context.moveTo(left, trackY); context.lineTo(right, trackY); context.stroke();
        context.lineCap = 'butt'; context.lineWidth = 4; context.strokeStyle = '#c7afd4'; context.beginPath(); context.moveTo((left + right) / 2, trackY - 20); context.lineTo((left + right) / 2, trackY + 20); context.stroke();
        context.fillStyle = palette.accent; context.beginPath(); context.arc(markerX, trackY, 14, 0, Math.PI * 2); context.fill();
        context.strokeStyle = '#fff'; context.lineWidth = 5; context.stroke();
        context.fillStyle = palette.wash; context.beginPath(); context.roundRect(690, y + 10, 138, 66, 22); context.fill();
        context.textAlign = 'center'; context.fillStyle = palette.accent; context.font = '900 29px sans-serif'; context.fillText(`${axis.percent}%`, 759, y + 53);
        if (index < result.axes.length - 1) { context.strokeStyle = '#e6d9ec'; context.lineWidth = 2; context.beginPath(); context.moveTo(75, y + 112); context.lineTo(830, y + 112); context.stroke(); }
      });
    }
    context.textAlign = 'center'; context.fillStyle = '#806d86'; context.font = '17px sans-serif'; context.fillText('PTCI · 음식 취향 결과', 450, 1325);
    canvas.toBlob(blob => { if (!blob) return; const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `PTCI_${type.code}_결과.png`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }, 'image/png');
  }
  function wrapCanvasText(context, value, maxWidth) {
    const lines=[];let line='';
    for(const word of String(value).split(/\s+/)){const next=line ? `${line} ${word}` : word;if(context.measureText(next).width>maxWidth && line){lines.push(line);line=word}else line=next;}
    if(line)lines.push(line);return lines;
  }

  const landingMascot = document.querySelector('.landing-mascot');
  if (landingMascot) { landingMascot.src = 'assets/character-main.png'; landingMascot.alt = 'FOODING CLUB 미식 탐험가 캐릭터'; }

  function setPilotStatus(status) {
    const context = root.PTCI_PILOT_CONTEXT;
    if (context) context.status = status;
    root.dispatchEvent(new CustomEvent('ptci:pilot-status', { detail: { status } }));
  }
  function submitPilotResponse(context) {
    if (!context.consented) return;
    if (!root.PTCI_PERSISTENCE) { setPilotStatus('failed'); return; }
    root.PTCI_PERSISTENCE.saveResponse(context.responsePayload)
      .then(() => setPilotStatus('saved'))
      .catch(error => setPilotStatus(error.status === 409 ? 'saved' : 'failed'));
  }
  function setupPilotCollection() {
    const finePrint = document.querySelector('.landing-fine');
    if (finePrint && !document.getElementById('pilotDataConsent')) {
      finePrint.insertAdjacentHTML('beforebegin', '<div class="pilot-consent"><label><input id="pilotDataConsent" type="checkbox"><span><b>응답 분석 참여에 동의합니다</b><br>동의하면 65문항 답변과 유형·축 점수를 호주 리전 Supabase 서버에 저장해 PTCI 파일럿을 분석합니다. 0부에서 입력한 성별·나이·지역과 결과 만족도 점수도 같은 응답 ID에 연결해 저장됩니다.</span></label><p>이름과 연락처는 수집하지 않습니다. 파일럿 검증·분석이 끝나면 데이터를 삭제합니다. 파일럿 검사를 시작하려면 분석 참여에 동의해 주세요. 동의 전에는 검사 응답을 서버에 보내지 않습니다.</p></div>');
    }
    const stylesheet = document.createElement('link');
    stylesheet.rel = 'stylesheet';
    stylesheet.href = 'ptci-result.css?v=20261214-2';
    document.head.append(stylesheet);
    const persistenceScript = document.createElement('script');
    persistenceScript.src = 'ptci-persistence.js?v=20261211-1';
    persistenceScript.async = false;
    document.head.append(persistenceScript);

    const consentBox = document.getElementById('pilotDataConsent');
    const entryButtons = ['startBtn', 'dashboardStart'].map(id => document.getElementById(id)).filter(Boolean);
    const syncConsentGate = () => entryButtons.forEach(button => { button.disabled = !consentBox?.checked; });
    consentBox?.addEventListener('change', syncConsentGate);
    syncConsentGate();
    const startButton = document.getElementById('startBtn');
    if (startButton && typeof startButton.onclick === 'function') {
      const originalStart = startButton.onclick;
      startButton.onclick = function (event) {
        const consent = Boolean(document.getElementById('pilotDataConsent')?.checked);
        root.PTCI_ANALYTICS_CONSENT = consent;
        root.PTCI_CONSENTED_AT = consent ? new Date().toISOString() : null;
        return originalStart.call(this, event);
      };
    }
    const nextButton = document.getElementById('nextBtn');
    const originalAdvance = nextButton?.onclick;
    if (typeof originalAdvance === 'function') {
      nextButton.onclick = function (...args) {
        const hadCompleted = state.completed;
        const value = originalAdvance.apply(this, args);
        if (!hadCompleted && state.completed && state.result) {
          const result = state.result;
          const responseId = crypto.randomUUID();
          result.responseId = responseId;
          const consented = root.PTCI_ANALYTICS_CONSENT === true;
          const context = {
            consented,
            responseId: consented ? responseId : null,
            localAttemptId: responseId,
            status: consented ? 'saving' : 'not-consented',
            responsePayload: {
              id: consented ? responseId : null,
              consent_version: root.PTCI_PERSISTENCE?.consentVersion,
              consented_at: consented ? root.PTCI_CONSENTED_AT : null,
              started_at: state.started ? new Date(state.started).toISOString() : null,
              answers: [...state.answers],
              result_code: result.code,
              axis_means: result.axes.map(axis => Number(axis.mean.toFixed(4))),
              ...pilotBasics()
            }
          };
          root.PTCI_PILOT_CONTEXT = context;
          rememberAttempt(context, result);
          renderPTCIResult();
          submitPilotResponse(context);
        }
        return value;
      };
    }
    const originalReset = root.reset;
    if (typeof originalReset === 'function') {
      root.reset = function (...args) {
        root.PTCI_PILOT_CONTEXT = null;
        root.PTCI_ANALYTICS_CONSENT = false;
        root.PTCI_CONSENTED_AT = null;
        const checkbox = document.getElementById('pilotDataConsent');
        if (checkbox) checkbox.checked = false;
        syncConsentGate();
        return originalReset.apply(this, args);
      };
    }
  }

  root.renderResult = renderPTCIResult;
  root.renderRoster = renderPTCIRoster;
  root.renderHomeRoster = renderPTCIHomeRoster;
  root.openType = openPTCIType;
  renderPTCIHomeRoster();
  if (state.completed && state.answers.every(answer => answer !== null)) {
    const restored = scoring.score(state.answers);
    if (restored.valid) { restoreAttempt(restored); state.result = restored; state.actualResult = restored; }
  }
  const shared = new URLSearchParams(location.search).get('type');
  if (shared) { if (byCode[shared]) openPTCIType(shared); else show('intro'); }
  const navResult = document.querySelector('.navlinks [data-go="result"]');
  if (navResult) navResult.onclick = () => { if (state.actualResult) state.result=state.actualResult; show(state.result ? 'result' : 'intro'); };
  setupPilotCollection();
})(globalThis);
