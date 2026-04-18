let weeks = [];
const updatedAt = "2026-04-18 14:30";
const feedbackStorageKey = "hainan_webgis_feedback_v1";
const apiBase = window.location.protocol === "file:" ? "http://127.0.0.1:8000" : "";

const REGION_NAMES = {
  460100: "海口市",
  460200: "三亚市",
  460300: "三沙市",
  460400: "儋州市",
  469001: "五指山市",
  469002: "琼海市",
  469005: "文昌市",
  469006: "万宁市",
  469007: "东方市",
  469021: "定安县",
  469022: "屯昌县",
  469023: "澄迈县",
  469024: "临高县",
  469025: "白沙黎族自治县",
  469026: "昌江黎族自治县",
  469027: "乐东黎族自治县",
  469028: "陵水黎族自治县",
  469029: "保亭黎族苗族自治县",
  469030: "琼中黎族苗族自治县"
};

let riskSeed = {};
let focusListCache = [];
let feedbackHistoryCache = {};

const state = {
  weekIndex: weeks.length - 1,
  compareWeekIndex: weeks.length - 2,
  selectedAdcode: 460100,
  riskFilter: "全部",
  feedbackFilter: "全部",
  search: "",
  focusOnly: false,
  activeLayer: "risk",
  scale: 1,
  panX: 0,
  panY: 0,
  playbackTimer: null,
  projectedFeatures: []
};

const elements = {
  weekSelect: document.getElementById("weekSelect"),
  regionSearch: document.getElementById("regionSearch"),
  riskSelect: document.getElementById("riskSelect"),
  feedbackFilter: document.getElementById("feedbackFilter"),
  focusOnly: document.getElementById("focusOnly"),
  currentWeekLabel: document.getElementById("currentWeekLabel"),
  playbackStatus: document.getElementById("playbackStatus"),
  playbackWeek: document.getElementById("playbackWeek"),
  weekRange: document.getElementById("weekRange"),
  compareWeekSelect: document.getElementById("compareWeekSelect"),
  comparisonSummary: document.getElementById("comparisonSummary"),
  rangeStart: document.getElementById("rangeStart"),
  rangeEnd: document.getElementById("rangeEnd"),
  updatedAt: document.getElementById("updatedAt"),
  mapFrame: document.getElementById("mapFrame"),
  riskMap: document.getElementById("riskMap"),
  mapViewport: document.getElementById("mapViewport"),
  mapStatus: document.getElementById("mapStatus"),
  layerDescription: document.getElementById("layerDescription"),
  regionsLayer: document.getElementById("regionsLayer"),
  labelsLayer: document.getElementById("labelsLayer"),
  insetLayer: document.getElementById("insetLayer"),
  tooltip: document.getElementById("tooltip"),
  legend: document.getElementById("legend"),
  factorBars: document.getElementById("factorBars"),
  focusList: document.getElementById("focusList"),
  trendChart: document.getElementById("trendChart"),
  trendSummary: document.getElementById("trendSummary"),
  feedbackSelect: document.getElementById("feedbackSelect"),
  feedbackText: document.getElementById("feedbackText"),
  feedbackRegion: document.getElementById("feedbackRegion"),
  feedbackHistory: document.getElementById("feedbackHistory"),
  feedbackMessage: document.getElementById("feedbackMessage")
};

function getBaseRecord(adcode) {
  const seed = riskSeed[adcode] || makeDefaultSeed(adcode);
  const savedFeedback = getSavedFeedback(adcode);
  return {
    adcode,
    region_name: REGION_NAMES[adcode],
    trend_series: seed.trend.map((risk_score, index) => ({ week: weeks[index]?.week, week_label: weeks[index]?.week_label, risk_score })),
    A_score: seed.A,
    E_score: seed.E,
    C_score: seed.C,
    G_score: seed.G,
    focus_flag: seed.focus,
    focus_rank: seed.rank,
    focus_status: seed.status,
    feedback_status: savedFeedback?.feedback_status || seed.feedback,
    feedback_note: savedFeedback?.feedback_note || seed.feedback_note || "",
    feedback_time: savedFeedback?.feedback_time || seed.feedback_time || "",
    updated_at: updatedAt
  };
}

function getSavedFeedback(adcode) {
  try {
    return JSON.parse(localStorage.getItem(feedbackStorageKey) || "{}")[`${adcode}_${currentWeek().week}`];
  } catch {
    return null;
  }
}

function setSavedFeedback(adcode, payload) {
  const raw = localStorage.getItem(feedbackStorageKey) || "{}";
  const data = JSON.parse(raw);
  data[`${adcode}_${currentWeek().week}`] = payload;
  localStorage.setItem(feedbackStorageKey, JSON.stringify(data));
}

function currentWeek() {
  return weeks[state.weekIndex] || { week: "2026-W15", week_label: "2026年第15周" };
}

async function loadWeeksData() {
  const payload = await apiGet("/api/weeks");
  weeks = payload.weeks;
  const currentIndex = weeks.findIndex((item) => item.week === payload.current_week);
  state.weekIndex = currentIndex >= 0 ? currentIndex : weeks.length - 1;
  state.compareWeekIndex = Math.max(0, state.weekIndex - 1);
}

async function apiGet(path, params = {}) {
  const query = new URLSearchParams(params).toString();
  const response = await fetch(`${apiBase}${path}${query ? `?${query}` : ""}`);
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  return response.json();
}

async function apiPost(path, payload) {
  const response = await fetch(`${apiBase}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  if (!response.ok) throw new Error(`${path} ${response.status}`);
  return response.json();
}

async function loadRiskMapData() {
  const [payload, focusPayload] = await Promise.all([
    apiGet("/api/risk-map", { week: currentWeek().week, layer: state.activeLayer }),
    apiGet("/api/focus-list", { week: currentWeek().week })
  ]);
  riskSeed = Object.fromEntries(payload.regions.map((record) => [record.region_code, apiRecordToSeed(record)]));
  focusListCache = focusPayload.regions || [];
  elements.updatedAt.textContent = payload.updated_at || updatedAt;
}

async function loadRegionDetailData(adcode) {
  const [record, trendPayload, historyPayload] = await Promise.all([
    apiGet("/api/region-detail", {
      region_code: adcode,
      week: currentWeek().week
    }),
    apiGet("/api/trend", { region_code: adcode }),
    apiGet("/api/feedback-history", { region_code: adcode })
  ]);
  record.trend_series = trendPayload.trend_series;
  feedbackHistoryCache[adcode] = historyPayload.records || [];
  riskSeed[adcode] = apiRecordToSeed(record);
}

function apiRecordToSeed(record) {
  return {
    trend: record.trend_series.map((item) => item.risk_score),
    A: record.A_score,
    E: record.E_score,
    C: record.C_score,
    G: record.G_score,
    focus: record.focus_flag,
    rank: record.focus_rank,
    status: record.focus_status,
    feedback: record.feedback_status,
    feedback_note: record.feedback_note,
    feedback_time: record.feedback_time,
    focus_reason: record.focus_reason
  };
}

function makeDefaultSeed(adcode) {
  const offset = (Number(String(adcode).slice(-2)) % 7) * 0.025;
  const trend = [0.31 + offset, 0.35 + offset, 0.39 + offset, 0.43 + offset, 0.47 + offset].map((value) => Math.min(value, 0.61));
  return {
    trend,
    A: Math.min(0.38 + offset, 0.58),
    E: Math.min(0.42 + offset, 0.62),
    C: Math.min(0.45 + offset, 0.64),
    G: Math.min(0.37 + offset, 0.58),
    focus: false,
    rank: 99,
    status: "风险回落",
    feedback: "待进一步核查"
  };
}

function getSnapshot(adcode, weekIndex = state.weekIndex) {
  const base = getBaseRecord(adcode);
  const risk_score = base.trend_series[weekIndex].risk_score;
  const previousScore = base.trend_series[Math.max(0, weekIndex - 1)].risk_score;
  const week_delta = risk_score - previousScore;
  const main_drivers = getMainDrivers(base);
  return {
    ...base,
    week: weeks[weekIndex]?.week,
    week_label: weeks[weekIndex]?.week_label,
    risk_score,
    risk_level: risk_score >= 0.7 ? "高" : risk_score >= 0.55 ? "中" : "低",
    focus_reason: base.focus_reason || getFocusReason(base),
    main_drivers: main_drivers.map((item) => item[0]),
    change_direction: week_delta > 0.04 ? "上升" : week_delta < -0.04 ? "下降" : "平稳",
    week_delta
  };
}

function riskClass(level) {
  return { 高: "high", 中: "medium", 低: "low" }[level] || "low";
}

function formatScore(value) {
  return Number(value).toFixed(2);
}

function initControls() {
  weeks.forEach((week, index) => {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = week.week_label;
    elements.weekSelect.appendChild(option);

    const compareOption = document.createElement("option");
    compareOption.value = String(index);
    compareOption.textContent = week.week_label;
    elements.compareWeekSelect.appendChild(compareOption);
  });
  elements.weekRange.max = String(weeks.length - 1);
  elements.compareWeekSelect.value = String(state.compareWeekIndex);
  elements.rangeStart.textContent = weeks[0].week_label;
  elements.rangeEnd.textContent = weeks[weeks.length - 1].week_label;
  elements.updatedAt.textContent = updatedAt;
}

function prepareGeoJson() {
  const features = (window.HAINAN_GEOJSON?.features || []).filter((feature) => REGION_NAMES[feature.properties.adcode]);
  const mainlandFeatures = features.filter((feature) => feature.properties.adcode !== 460300);
  const bounds = getBounds(mainlandFeatures);
  const sanshaBounds = getBounds(features.filter((feature) => feature.properties.adcode === 460300));
  const padding = 44;
  const width = 760;
  const height = 640;
  const scale = Math.min((width - padding * 2) / (bounds.maxLon - bounds.minLon), (height - padding * 2) / (bounds.maxLat - bounds.minLat));
  const offsetX = (width - (bounds.maxLon - bounds.minLon) * scale) / 2;
  const offsetY = (height - (bounds.maxLat - bounds.minLat) * scale) / 2 - 34;

  state.projectedFeatures = features.map((feature) => {
    const adcode = feature.properties.adcode;
    if (adcode === 460300) {
      const insetScale = Math.min(120 / (sanshaBounds.maxLon - sanshaBounds.minLon), 96 / (sanshaBounds.maxLat - sanshaBounds.minLat));
      return {
        adcode,
        path: geometryToPath(feature.geometry, sanshaBounds, insetScale, 574, 476),
        label: [636, 594],
        inset: true
      };
    }
    return {
      adcode,
      path: geometryToPath(feature.geometry, bounds, scale, offsetX, offsetY),
      label: projectPoint(feature.properties.centroid || feature.properties.center, bounds, scale, offsetX, offsetY)
    };
  });
}

function getBounds(features) {
  const points = [];
  features.forEach((feature) => collectCoordinates(feature.geometry.coordinates, points));
  return points.reduce(
    (acc, point) => ({
      minLon: Math.min(acc.minLon, point[0]),
      maxLon: Math.max(acc.maxLon, point[0]),
      minLat: Math.min(acc.minLat, point[1]),
      maxLat: Math.max(acc.maxLat, point[1])
    }),
    { minLon: Infinity, maxLon: -Infinity, minLat: Infinity, maxLat: -Infinity }
  );
}

function collectCoordinates(coordinates, points) {
  if (typeof coordinates[0] === "number") {
    points.push(coordinates);
    return;
  }
  coordinates.forEach((item) => collectCoordinates(item, points));
}

function projectPoint(point, bounds, scale, offsetX, offsetY) {
  const x = offsetX + (point[0] - bounds.minLon) * scale;
  const y = offsetY + (bounds.maxLat - point[1]) * scale;
  return [x, y];
}

function geometryToPath(geometry, bounds, scale, offsetX, offsetY) {
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  return polygons
    .map((polygon) =>
      polygon
        .map((ring) =>
          ring
            .map((point, index) => {
              const [x, y] = projectPoint(point, bounds, scale, offsetX, offsetY);
              return `${index === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`;
            })
            .join(" ") + " Z"
        )
        .join(" ")
    )
    .join(" ");
}

function visibleRecords() {
  return state.projectedFeatures
    .map((feature) => getSnapshot(feature.adcode))
    .filter((record) => {
      const searchMatch = !state.search || record.region_name.includes(state.search);
      const riskMatch = state.riskFilter === "全部" || record.risk_level === state.riskFilter;
      const focusMatch = !state.focusOnly || record.focus_flag;
      const feedbackMatch = state.feedbackFilter === "全部" || record.feedback_status === state.feedbackFilter;
      return searchMatch && riskMatch && focusMatch && feedbackMatch;
    });
}

function renderMap() {
  const visible = new Set(visibleRecords().map((record) => record.adcode));
  elements.regionsLayer.innerHTML = "";
  elements.labelsLayer.innerHTML = "";
  elements.insetLayer.innerHTML = "";
  renderInsetFrame();

  state.projectedFeatures.forEach((feature) => {
    const record = getSnapshot(feature.adcode);
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", feature.path);
    path.setAttribute("data-adcode", String(feature.adcode));
    path.classList.add("region");
    applyLayerClass(path, record, visible.has(feature.adcode));
    if (feature.adcode === state.selectedAdcode) path.classList.add("active");
    path.addEventListener("mouseenter", (event) => showTooltip(event, record));
    path.addEventListener("mousemove", moveTooltip);
    path.addEventListener("mouseleave", hideTooltip);
    path.addEventListener("click", () => selectRegion(feature.adcode));
    const targetLayer = feature.inset ? elements.insetLayer : elements.regionsLayer;
    targetLayer.appendChild(path);

    const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
    label.setAttribute("x", feature.label[0]);
    label.setAttribute("y", feature.label[1]);
    label.classList.add("region-label");
    if (feature.inset) label.classList.add("inset-label");
    if (feature.adcode === state.selectedAdcode) label.classList.add("selected-label");
    label.textContent = shortRegionName(record.region_name);
    (feature.inset ? elements.insetLayer : elements.labelsLayer).appendChild(label);
  });

  renderLegend();
  applyMapTransform();
}

function renderInsetFrame() {
  const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  rect.setAttribute("x", "558");
  rect.setAttribute("y", "446");
  rect.setAttribute("width", "154");
  rect.setAttribute("height", "154");
  rect.setAttribute("rx", "6");
  rect.setAttribute("fill", "#FFFFFF");
  rect.setAttribute("stroke", "#D8DEE3");
  rect.setAttribute("stroke-width", "1");
  elements.insetLayer.appendChild(rect);

  const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
  text.setAttribute("x", "635");
  text.setAttribute("y", "466");
  text.setAttribute("text-anchor", "middle");
  text.setAttribute("fill", "#6f7f87");
  text.setAttribute("font-size", "11");
  text.textContent = "三沙市离岛小图";
  elements.insetLayer.appendChild(text);
}

function shortRegionName(name) {
  return name
    .replace("黎族苗族自治县", "")
    .replace("黎族自治县", "")
    .replace("市", "")
    .replace("县", "");
}

function applyLayerClass(path, record, isVisible) {
  if (!isVisible) {
    path.classList.add("hidden");
    return;
  }
  if (state.activeLayer === "risk") {
    path.classList.add(riskClass(record.risk_level));
  } else if (state.activeLayer === "focus") {
    path.classList.add("focus-layer");
    if (record.focus_flag) path.classList.add("focus-on");
  } else if (state.activeLayer === "spatial") {
    path.classList.add("spatial-layer");
    path.style.opacity = String(Math.max(0.32, record.C_score));
  } else {
    path.classList.add("exposure-layer");
    path.style.opacity = String(Math.max(0.32, record.E_score));
  }
}

function renderLegend() {
  const legends = {
    risk: [
      ["高风险", "#BD786F"],
      ["中风险", "#C9B57B"],
      ["低风险", "#95AB98"],
      ["筛选隐藏", "#E4E8E8"]
    ],
    focus: [
      ["重点关注", "#BD786F"],
      ["非重点关注", "#FFFFFF"],
      ["筛选隐藏", "#E4E8E8"]
    ],
    spatial: [
      ["空间支持较强", "#6F8FA3"],
      ["透明度表示 C_score", "#B8C8D0"],
      ["筛选隐藏", "#E4E8E8"]
    ],
    exposure: [
      ["输入暴露较高", "#B9A06B"],
      ["透明度表示 E_score", "#D8CDBA"],
      ["筛选隐藏", "#E4E8E8"]
    ]
  }[state.activeLayer];
  elements.legend.innerHTML = legends.map(([label, color]) => `<span><i class="legend-chip" style="background:${color}"></i>${label}</span>`).join("");
}

async function selectRegion(adcode) {
  state.selectedAdcode = adcode;
  await loadRegionDetailData(adcode);
  centerMapOnFeature(adcode, true);
  renderAll();
  const activeItem = elements.focusList.querySelector(`[data-adcode="${adcode}"]`);
  if (activeItem) activeItem.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function centerMapOnFeature(adcode, zoomToRegion = false) {
  const feature = state.projectedFeatures.find((item) => item.adcode === adcode);
  if (!feature) return;
  if (feature.inset) {
    resetMap();
    return;
  }
  if (zoomToRegion) state.scale = Math.max(state.scale, 1.55);
  state.panX = 380 / state.scale - feature.label[0];
  state.panY = 320 / state.scale - feature.label[1];
  applyMapTransform();
}

function showTooltip(event, record) {
  elements.tooltip.hidden = false;
  elements.tooltip.innerHTML = getTooltipContent(record);
  moveTooltip(event);
}

function getTooltipContent(record) {
  const common = `<strong>${record.region_name}</strong><br>`;
  if (state.activeLayer === "focus") {
    return `${common}重点关注：${record.focus_flag ? "是" : "否"}<br>关注原因：${getFocusReason(record)}<br>风险得分：${formatScore(record.risk_score)}`;
  }
  if (state.activeLayer === "spatial") {
    return `${common}空间支持 C：${formatScore(record.C_score)}<br>空间邻近支撑：${record.C_score >= 0.65 ? "较强" : "一般"}<br>当前风险：${record.risk_level}`;
  }
  if (state.activeLayer === "exposure") {
    return `${common}输入暴露 E：${formatScore(record.E_score)}<br>外部输入暴露：${record.E_score >= 0.65 ? "较高" : "一般"}<br>当前风险：${record.risk_level}`;
  }
  return `${common}当前风险等级：${record.risk_level}<br>风险得分：${formatScore(record.risk_score)}<br>重点关注：${record.focus_flag ? "是" : "否"}`;
}

function moveTooltip(event) {
  const rect = elements.mapFrame.getBoundingClientRect();
  elements.tooltip.style.left = `${event.clientX - rect.left + 14}px`;
  elements.tooltip.style.top = `${event.clientY - rect.top + 14}px`;
}

function hideTooltip() {
  elements.tooltip.hidden = true;
}

function renderStats() {
  const records = visibleRecords();
  document.getElementById("highCount").textContent = records.filter((item) => item.risk_level === "高").length;
  document.getElementById("mediumCount").textContent = records.filter((item) => item.risk_level === "中").length;
  document.getElementById("lowCount").textContent = records.filter((item) => item.risk_level === "低").length;
  document.getElementById("focusCount").textContent = records.filter((item) => item.focus_flag).length;
}

function renderDetails() {
  const record = getSnapshot(state.selectedAdcode);
  document.getElementById("detailName").textContent = record.region_name;
  document.getElementById("detailScore").textContent = formatScore(record.risk_score);
  document.getElementById("detailDrivers").textContent = record.main_drivers.join("+");
  document.getElementById("detailDirection").textContent = record.change_direction;
  document.getElementById("detailDelta").textContent = `${record.week_delta >= 0 ? "+" : ""}${record.week_delta.toFixed(2)}`;
  const risk = document.getElementById("detailRisk");
  risk.textContent = `${record.risk_level}风险`;
  risk.className = `risk-pill ${riskClass(record.risk_level)}`;
  document.getElementById("detailFocusTag").textContent = record.focus_flag ? "已进入重点关注" : "未进入重点关注";
  elements.feedbackRegion.textContent = record.region_name;
  elements.feedbackSelect.value = record.feedback_status;
  elements.feedbackText.value = record.feedback_note;
  const history = feedbackHistoryCache[state.selectedAdcode] || [];
  const latest = history[history.length - 1];
  elements.feedbackHistory.textContent = latest ? `${latest.week_label} / ${latest.feedback_status} / ${latest.feedback_time || "未记录时间"} / ${latest.feedback_note || "无备注"}` : "暂无记录";
  renderFactorBars(record);
  renderDiagnosis(record);
}

function renderFactorBars(record) {
  const factors = [
    ["A 异常信号", record.A_score],
    ["E 暴露强度", record.E_score],
    ["C 空间支持", record.C_score],
    ["G 增长趋势", record.G_score]
  ];
  elements.factorBars.innerHTML = factors
    .map(
      ([label, value]) => `
        <div class="factor-row">
          <span>${label}</span>
          <div class="bar-track"><div class="bar-fill" style="width:${Math.round(value * 100)}%"></div></div>
          <strong>${formatScore(value)}</strong>
        </div>`
    )
    .join("");
}

function renderDiagnosis(record) {
  const direction = `风险${record.change_direction}`;
  const focusText = record.focus_flag ? `已进入下一周重点关注名单，原因是${record.focus_reason}` : "暂未进入下一周重点关注名单";
  const layerText = {
    risk: `当前图层按综合风险得分分级，${record.region_name}本周为${record.risk_level}风险地区。`,
    focus: `当前图层突出下一周重点关注地区，${focusText}。`,
    spatial: `当前图层按 C 空间支持强弱表达，${record.region_name}的空间支持得分为 ${formatScore(record.C_score)}。`,
    exposure: `当前图层按 E 输入暴露强弱表达，${record.region_name}的输入暴露得分为 ${formatScore(record.E_score)}。`
  }[state.activeLayer];
  document.getElementById("diagnosisText").textContent = `${layerText}${direction}，较上周变化 ${record.week_delta >= 0 ? "+" : ""}${record.week_delta.toFixed(2)}，主要驱动因素为 ${record.main_drivers.join("、")}。`;
}

function getFocusReason(record) {
  return `${getMainDrivers(record).map((item) => item[0]).join("+")}驱动`;
}

function getMainDrivers(record) {
  const drivers = [
    ["A", record.A_score, "异常信号"],
    ["E", record.E_score, "输入暴露"],
    ["C", record.C_score, "空间联动"],
    ["G", record.G_score, "增长趋势"]
  ]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2);
  return drivers;
}

function focusRecords() {
  const focusCodes = new Set(focusListCache.map((record) => record.region_code));
  return visibleRecords()
    .filter((record) => focusCodes.has(record.adcode) || record.focus_flag)
    .sort((a, b) => {
      const levelWeight = { 高: 3, 中: 2, 低: 1 };
      return levelWeight[b.risk_level] - levelWeight[a.risk_level] || b.risk_score - a.risk_score || (a.focus_status === "新进入" ? -1 : 1);
    });
}

function renderFocusList() {
  const records = focusRecords();
  elements.focusList.innerHTML = records.length
    ? records
        .map(
          (record) => `
          <button class="focus-item ${record.adcode === state.selectedAdcode ? "active" : ""}" type="button" data-adcode="${record.adcode}">
            <strong>${record.focus_rank}. ${record.region_name}</strong>
            <span class="focus-status ${record.focus_status === "新进入" ? "new" : record.focus_status === "持续关注" ? "keep" : "down"}">${record.focus_status}</span>
            <small>${record.risk_level}风险 / ${formatScore(record.risk_score)}</small>
            <span class="focus-reason">${getFocusReason(record)}</span>
          </button>`
        )
        .join("")
    : `<div class="diagnosis-text">当前筛选条件下暂无重点关注地区。</div>`;
  elements.focusList.querySelectorAll(".focus-item").forEach((item) => {
    item.addEventListener("click", () => selectRegion(Number(item.dataset.adcode)));
  });
}

function renderTrendChart() {
  const record = getSnapshot(state.selectedAdcode);
  const width = 360;
  const height = 170;
  const padding = 28;
  const chartWidth = width - padding * 2;
  const chartHeight = height - padding * 2;
  const values = record.trend_series.map((item) => item.risk_score);
  const min = 0.25;
  const max = 0.9;
  const points = values.map((value, index) => {
    const x = padding + (chartWidth / (values.length - 1)) * index;
    const y = padding + chartHeight - ((value - min) / (max - min)) * chartHeight;
    return [x, y, value];
  });
  const grid = [0.4, 0.6, 0.8]
    .map((tick) => {
      const y = padding + chartHeight - ((tick - min) / (max - min)) * chartHeight;
      return `<line class="trend-grid" x1="${padding}" y1="${y}" x2="${width - padding}" y2="${y}"></line><text x="6" y="${y + 4}" fill="#6f7f87" font-size="10">${tick.toFixed(1)}</text>`;
    })
    .join("");
  const line = points.map(([x, y]) => `${x},${y}`).join(" ");
  const circles = points
    .map(([x, y, value], index) => `<circle class="trend-point ${index === state.weekIndex ? "current" : ""}" cx="${x}" cy="${y}" r="${index === state.weekIndex ? 5 : 4}"><title>${weeks[index]?.week_label}：${formatScore(value)}</title></circle>`)
    .join("");
  elements.trendChart.innerHTML = `${grid}<polyline class="trend-line" points="${line}"></polyline>${circles}`;

  const prevIndex = Math.max(0, state.weekIndex - 1);
  const delta = record.risk_score - values[prevIndex];
  const twoWeekUp = state.weekIndex >= 2 && values[state.weekIndex] > values[state.weekIndex - 1] && values[state.weekIndex - 1] > values[state.weekIndex - 2];
  elements.trendSummary.textContent = `本周较上周${delta >= 0 ? "上升" : "下降"} ${Math.abs(delta).toFixed(2)}；${twoWeekUp ? "连续两周上升；" : ""}${record.focus_flag ? "已列入下一周重点关注名单。" : "未列入下一周重点关注名单。"}`;
}

function renderTimeState() {
  elements.currentWeekLabel.textContent = currentWeek().week_label;
  elements.playbackWeek.textContent = `当前回放周次：${currentWeek().week_label}`;
  elements.weekSelect.value = String(state.weekIndex);
  elements.weekRange.value = String(state.weekIndex);
  elements.compareWeekSelect.value = String(state.compareWeekIndex);
}

function renderComparison() {
  const current = getSnapshot(state.selectedAdcode, state.weekIndex);
  const baseline = getSnapshot(state.selectedAdcode, state.compareWeekIndex);
  const delta = current.risk_score - baseline.risk_score;
  const direction = delta > 0.04 ? "上升" : delta < -0.04 ? "下降" : "基本持平";
  elements.comparisonSummary.textContent = `${current.region_name}当前周较${baseline.week_label}风险${direction}，变化幅度 ${delta >= 0 ? "+" : ""}${delta.toFixed(2)}；当前等级为${current.risk_level}风险。`;
}

function renderAll() {
  renderTimeState();
  renderStats();
  renderMap();
  renderDetails();
  renderFocusList();
  renderTrendChart();
  renderComparison();
  renderMapStatus();
}

function applyMapTransform() {
  elements.mapViewport.setAttribute("transform", `translate(${state.panX} ${state.panY}) scale(${state.scale})`);
  renderMapStatus();
}

function bindEvents() {
  elements.weekSelect.addEventListener("change", async (event) => {
    state.weekIndex = Number(event.target.value);
    await loadRiskMapData();
    await loadRegionDetailData(state.selectedAdcode);
    renderAll();
  });
  elements.weekRange.addEventListener("input", async (event) => {
    state.weekIndex = Number(event.target.value);
    await loadRiskMapData();
    await loadRegionDetailData(state.selectedAdcode);
    renderAll();
  });
  elements.compareWeekSelect.addEventListener("change", (event) => {
    state.compareWeekIndex = Number(event.target.value);
    renderAll();
  });
  elements.regionSearch.addEventListener("input", (event) => {
    state.search = event.target.value.trim();
    const matched = state.projectedFeatures
      .map((feature) => getSnapshot(feature.adcode))
      .find((record) => state.search && record.region_name.includes(state.search));
    if (matched) {
      selectRegion(matched.adcode);
    } else {
      renderAll();
    }
  });
  elements.riskSelect.addEventListener("change", (event) => {
    state.riskFilter = event.target.value;
    renderAll();
  });
  elements.feedbackFilter.addEventListener("change", (event) => {
    state.feedbackFilter = event.target.value;
    renderAll();
  });
  elements.focusOnly.addEventListener("change", (event) => {
    state.focusOnly = event.target.checked;
    if (state.activeLayer === "risk") setLayer("focus");
    renderAll();
  });
  document.querySelectorAll(".layer-btn").forEach((button) => {
    button.addEventListener("click", () => setLayer(button.dataset.layer));
  });
  document.getElementById("zoomInBtn").addEventListener("click", () => {
    zoomAt(1.16, 380, 320, true);
  });
  document.getElementById("zoomOutBtn").addEventListener("click", () => {
    zoomAt(0.86, 380, 320, true);
  });
  document.getElementById("resetMapBtn").addEventListener("click", resetMap);
  document.getElementById("playbackBtn").addEventListener("click", togglePlayback);
  document.getElementById("resetPlaybackBtn").addEventListener("click", resetPlayback);
  document.getElementById("saveFeedbackBtn").addEventListener("click", saveFeedback);
  document.getElementById("exportCsvBtn").addEventListener("click", exportFocusCsv);
  bindMapDrag();
  bindWheelZoom();
}

async function setLayer(layer) {
  state.activeLayer = layer;
  document.querySelectorAll(".layer-btn").forEach((button) => button.classList.toggle("active", button.dataset.layer === layer));
  await loadRiskMapData();
  renderAll();
  renderMapStatus();
}

function resetMap() {
  state.scale = 1;
  state.panX = 0;
  state.panY = 0;
  applyMapTransform();
}

function getLayerName() {
  return {
    risk: "风险分级图",
    focus: "下一周重点关注图",
    spatial: "空间支持图",
    exposure: "输入暴露图"
  }[state.activeLayer];
}

function getLayerDescription() {
  return {
    risk: "风险分级：展示当前周高、中、低风险识别结果。",
    focus: "重点关注：展示下一周优先监测地区，并突出关注原因。",
    spatial: "空间支持：展示空间聚集与邻近支撑强弱，透明度对应 C_score。",
    exposure: "输入暴露：展示外部输入风险强弱，透明度对应 E_score。"
  }[state.activeLayer];
}

function renderMapStatus() {
  const record = getSnapshot(state.selectedAdcode);
  elements.layerDescription.textContent = getLayerDescription();
  elements.mapStatus.textContent = `图层：${getLayerName()} / 缩放：${Math.round(state.scale * 100)}% / 选中：${record.region_name} / 操作：点击市县定位放大，滚轮或 +/- 缩放，拖拽平移`;
}

function zoomAt(factor, clientX, clientY, useSvgPoint = false) {
  const rect = elements.riskMap.getBoundingClientRect();
  const svgX = useSvgPoint ? clientX : ((clientX - rect.left) / rect.width) * 760;
  const svgY = useSvgPoint ? clientY : ((clientY - rect.top) / rect.height) * 640;
  const nextScale = Math.max(0.78, Math.min(3.2, state.scale * factor));
  const mapX = (svgX - state.panX) / state.scale;
  const mapY = (svgY - state.panY) / state.scale;
  state.panX = svgX - mapX * nextScale;
  state.panY = svgY - mapY * nextScale;
  state.scale = nextScale;
  applyMapTransform();
}

function togglePlayback() {
  const button = document.getElementById("playbackBtn");
  if (state.playbackTimer) {
    clearInterval(state.playbackTimer);
    state.playbackTimer = null;
    button.textContent = "播放";
    elements.playbackStatus.textContent = "回放已暂停";
    return;
  }
  button.textContent = "暂停";
  elements.playbackStatus.textContent = `当前播放：${currentWeek().week_label}`;
  state.playbackTimer = setInterval(() => {
    state.weekIndex = state.weekIndex >= weeks.length - 1 ? 0 : state.weekIndex + 1;
    elements.playbackStatus.textContent = `当前播放：${currentWeek().week_label}`;
    loadRiskMapData().then(() => loadRegionDetailData(state.selectedAdcode)).then(renderAll);
  }, 1200);
}

function resetPlayback() {
  if (state.playbackTimer) togglePlayback();
  state.weekIndex = weeks.length - 1;
  elements.playbackStatus.textContent = "回放已复位";
  loadRiskMapData().then(() => loadRegionDetailData(state.selectedAdcode)).then(renderAll);
}

async function saveFeedback() {
  const seed = riskSeed[state.selectedAdcode] || (riskSeed[state.selectedAdcode] = makeDefaultSeed(state.selectedAdcode));
  seed.feedback = elements.feedbackSelect.value;
  const record = getSnapshot(state.selectedAdcode);
  record.feedback_note = elements.feedbackText.value.trim();
  record.feedback_time = new Date().toLocaleString("zh-CN", { hour12: false });
  seed.feedback_note = record.feedback_note;
  seed.feedback_time = record.feedback_time;
  setSavedFeedback(state.selectedAdcode, {
    feedback_status: seed.feedback,
    feedback_note: seed.feedback_note,
    feedback_time: seed.feedback_time
  });
  await apiPost("/api/feedback", {
    week: currentWeek().week,
    region_code: state.selectedAdcode,
    week_label: record.week_label,
    feedback_status: seed.feedback,
    feedback_note: seed.feedback_note,
    feedback_time: seed.feedback_time
  });
  elements.feedbackMessage.textContent = `${record.region_name}反馈已保存，保存时间：${record.feedback_time}。反馈结果将用于下一轮规则修正与重点关注名单优化。`;
  await loadRiskMapData();
  await loadRegionDetailData(state.selectedAdcode);
  renderDetails();
}

function exportFocusCsv() {
  const rows = [["region_name", "week_label", "risk_level", "risk_score", "focus_rank", "focus_reason", "feedback_status"], ...focusRecords().map((record) => [record.region_name, record.week_label, record.risk_level, formatScore(record.risk_score), record.focus_rank, record.focus_reason, record.feedback_status])];
  const csv = rows.map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",")).join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `hainan_focus_${currentWeek().week}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

function bindMapDrag() {
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let originX = 0;
  let originY = 0;

  elements.mapFrame.addEventListener("pointerdown", (event) => {
    dragging = true;
    startX = event.clientX;
    startY = event.clientY;
    originX = state.panX;
    originY = state.panY;
    elements.mapFrame.classList.add("dragging");
    elements.mapFrame.setPointerCapture(event.pointerId);
  });

  elements.mapFrame.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    state.panX = originX + (event.clientX - startX) / state.scale;
    state.panY = originY + (event.clientY - startY) / state.scale;
    applyMapTransform();
  });

  elements.mapFrame.addEventListener("pointerup", (event) => {
    dragging = false;
    elements.mapFrame.classList.remove("dragging");
    elements.mapFrame.releasePointerCapture(event.pointerId);
  });

  elements.mapFrame.addEventListener("pointerleave", () => {
    dragging = false;
    elements.mapFrame.classList.remove("dragging");
  });
}

function bindWheelZoom() {
  elements.mapFrame.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      zoomAt(event.deltaY < 0 ? 1.12 : 0.9, event.clientX, event.clientY);
    },
    { passive: false }
  );
}

async function bootstrap() {
  await loadWeeksData();
  initControls();
  prepareGeoJson();
  bindEvents();
  try {
    await loadRiskMapData();
    await loadRegionDetailData(state.selectedAdcode);
    renderAll();
  } catch (error) {
    elements.mapStatus.textContent = "接口数据加载失败，请确认后端服务已启动。";
    console.error(error);
  }
}

bootstrap();
