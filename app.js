import { parseTrace } from './engine.mjs';

// Sample Traces
const SAMPLES = {
  'claude-loop': [
    { id: '1', tool: 'read', args: { path: 'server.js' }, duration_ms: 120, tokens: { input: 2400, output: 80 } },
    { id: '2', tool: 'bash', args: { command: 'node test.js' }, duration_ms: 450, tokens: { input: 3100, output: 120 }, status: 'error', error: 'TypeError: undefined at line 42' },
    { id: '3', tool: 'edit', args: { path: 'server.js', line: 42 }, duration_ms: 220, tokens: { input: 3500, output: 250 } },
    { id: '4', tool: 'bash', args: { command: 'node test.js' }, duration_ms: 480, tokens: { input: 3800, output: 130 }, status: 'error', error: 'TypeError: undefined at line 42' },
    { id: '5', tool: 'read', args: { path: 'server.js' }, duration_ms: 110, tokens: { input: 4000, output: 90 } },
    { id: '6', tool: 'bash', args: { command: 'node test.js' }, duration_ms: 470, tokens: { input: 4200, output: 130 }, status: 'error', error: 'TypeError: undefined at line 42' },
    { id: '7', tool: 'read', args: { path: 'server.js' }, duration_ms: 110, tokens: { input: 4400, output: 90 } },
    { id: '8', tool: 'bash', args: { command: 'node test.js' }, duration_ms: 460, tokens: { input: 4600, output: 130 }, status: 'error', error: 'TypeError: undefined at line 42' },
    { id: '9', tool: 'subagent', args: { task: 'Investigate test failure' }, duration_ms: 1200, tokens: { input: 6000, output: 400 } },
    { id: '10', tool: 'edit', args: { path: 'server.js', fix: 'Null guard' }, duration_ms: 210, tokens: { input: 6800, output: 280 } },
    { id: '11', tool: 'bash', args: { command: 'node test.js' }, duration_ms: 380, tokens: { input: 7100, output: 120 }, status: 'success' }
  ],
  'pi-audit': [
    { id: '1', tool: 'read', args: { path: 'AGENTS.md' }, duration_ms: 80, tokens: { input: 1200, output: 40 } },
    { id: '2', tool: 'web_search', args: { query: 'site:github.com mcp-doctor' }, duration_ms: 650, tokens: { input: 2100, output: 180 } },
    { id: '3', tool: 'subagent', args: { agent: 'social-scout', task: 'Scan forum' }, duration_ms: 820, tokens: { input: 3400, output: 210 } },
    { id: '4', tool: 'subagent', args: { agent: 'reviewer', task: 'Audit diff' }, duration_ms: 910, tokens: { input: 4200, output: 350 } },
    { id: '5', tool: 'write', args: { path: 'AUDIT.md' }, duration_ms: 150, tokens: { input: 4800, output: 520 } },
    { id: '6', tool: 'bash', args: { command: 'git status' }, duration_ms: 90, tokens: { input: 5400, output: 60 } }
  ],
  'mcp-doctor': [
    { id: 'step-1', tool: 'bash', args: { command: 'mcp-doctor run --stdio' }, duration_ms: 340, tokens: { input: 1800, output: 150 } },
    { id: 'step-2', tool: 'read', args: { path: 'mcp.json' }, duration_ms: 95, tokens: { input: 2200, output: 80 } },
    { id: 'step-3', tool: 'edit', args: { path: 'mcp.json', patch: 'add timeout' }, duration_ms: 190, tokens: { input: 2500, output: 120 } },
    { id: 'step-4', tool: 'bash', args: { command: 'mcp-doctor test-fuzz' }, duration_ms: 780, tokens: { input: 3600, output: 420 } },
    { id: 'step-5', tool: 'web_search', args: { query: 'mcp token bloat heuristics' }, duration_ms: 410, tokens: { input: 4100, output: 220 } }
  ]
};

// State
let currentTrace = null;
let selectedNode = null;
let currentTab = 'waterfall';

// DOM Elements
const rawInputEl = document.getElementById('raw-trace-input');
const sampleSelectEl = document.getElementById('sample-select');
const btnLoadSampleEl = document.getElementById('btn-load-sample');
const btnParseEl = document.getElementById('btn-parse');
const btnClearEl = document.getElementById('btn-clear');
const btnExportJsonEl = document.getElementById('btn-export-json');

const valStepsEl = document.getElementById('val-steps');
const valLatencyEl = document.getElementById('val-latency');
const valTokensEl = document.getElementById('val-tokens');
const valCostEl = document.getElementById('val-cost');
const valLoopsEl = document.getElementById('val-loops');

const filterLoopsEl = document.getElementById('filter-loops-only');
const filterErrorsEl = document.getElementById('filter-errors-only');

const toolTagsEl = document.getElementById('tool-tags-container');
const waterfallEl = document.getElementById('waterfall-container');
const flamegraphEl = document.getElementById('flamegraph-container');
const dagCanvas = document.getElementById('dag-canvas');
const btnResetZoomEl = document.getElementById('btn-reset-zoom');

// Detail Elements
const stepDetailContent = document.getElementById('step-detail-content');
const stepDetailPlaceholder = document.getElementById('step-detail-placeholder');
const detailToolName = document.getElementById('detail-tool-name');
const detailDuration = document.getElementById('detail-duration');
const detailTokens = document.getElementById('detail-tokens');
const detailLoop = document.getElementById('detail-loop');
const detailArgs = document.getElementById('detail-args');
const detailResult = document.getElementById('detail-result');

// Tab Buttons
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    btn.classList.add('active');
    currentTab = btn.getAttribute('data-tab');
    document.getElementById(`tab-${currentTab}`).classList.add('active');
    if (currentTab === 'dag') renderDag();
  });
});

// Load Sample
function loadSample(key) {
  const sample = SAMPLES[key] || SAMPLES['claude-loop'];
  rawInputEl.value = JSON.stringify(sample, null, 2);
  parseAndRender();
}

btnLoadSampleEl.addEventListener('click', () => loadSample(sampleSelectEl.value));
sampleSelectEl.addEventListener('change', () => loadSample(sampleSelectEl.value));

btnParseEl.addEventListener('click', parseAndRender);
btnClearEl.addEventListener('click', () => {
  rawInputEl.value = '';
  currentTrace = null;
  selectedNode = null;
  updateUI();
});

btnExportJsonEl.addEventListener('click', () => {
  if (!currentTrace) return alert('No active trace to export');
  const blob = new Blob([JSON.stringify(currentTrace, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `agent-trace-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

filterLoopsEl.addEventListener('change', updateUI);
filterErrorsEl.addEventListener('change', updateUI);

function parseAndRender() {
  const raw = rawInputEl.value.trim();
  if (!raw) return;
  try {
    currentTrace = parseTrace(raw);
    selectedNode = currentTrace.nodes[0] || null;
    updateUI();
  } catch (err) {
    alert('Trace Parse Error: ' + err.message);
  }
}

function updateUI() {
  if (!currentTrace) {
    valStepsEl.innerText = '0';
    valLatencyEl.innerText = '0 ms';
    valTokensEl.innerText = '0';
    valCostEl.innerText = '$0.0000';
    valLoopsEl.innerText = '0';
    toolTagsEl.innerHTML = '';
    waterfallEl.innerHTML = '';
    flamegraphEl.innerHTML = '';
    clearDetail();
    return;
  }

  const { summary, nodes } = currentTrace;

  // Filter nodes
  let filteredNodes = nodes;
  if (filterLoopsEl.checked) {
    filteredNodes = filteredNodes.filter(n => n.is_loop);
  }
  if (filterErrorsEl.checked) {
    filteredNodes = filteredNodes.filter(n => n.status === 'error' || n.status === 'failed');
  }

  // Update top metrics
  valStepsEl.innerText = summary.total_steps;
  valLatencyEl.innerText = `${summary.total_duration_ms} ms`;
  valTokensEl.innerText = summary.total_tokens.toLocaleString();
  valCostEl.innerText = `$${summary.total_cost_usd.toFixed(4)}`;
  valLoopsEl.innerText = summary.loop_hazard_steps;

  // Tool tags
  toolTagsEl.innerHTML = '';
  Object.entries(summary.tool_counts).forEach(([tool, count]) => {
    const tag = document.createElement('div');
    tag.className = 'tool-tag';
    tag.innerHTML = `<span>${tool}</span><span class="count">${count}</span>`;
    toolTagsEl.appendChild(tag);
  });

  // Render Visualizers
  renderWaterfall(filteredNodes, summary.total_duration_ms);
  renderFlamegraph(filteredNodes, summary.total_tokens);
  if (currentTab === 'dag') renderDag();

  // Render Selected Detail
  if (selectedNode) renderDetail(selectedNode);
}

function renderWaterfall(nodes, maxDuration) {
  waterfallEl.innerHTML = '';
  const safeMax = maxDuration > 0 ? maxDuration : 1000;

  nodes.forEach(node => {
    const row = document.createElement('div');
    row.className = `waterfall-row ${node.is_loop ? 'loop-hazard' : ''} ${selectedNode && selectedNode.id === node.id ? 'selected' : ''}`;
    row.onclick = () => {
      selectedNode = node;
      updateUI();
    };

    const leftPct = Math.min(100, Math.max(0, (node.start_time / safeMax) * 100));
    const widthPct = Math.min(100 - leftPct, Math.max(2, (node.duration_ms / safeMax) * 100));

    row.innerHTML = `
      <div class="tool-name-col">
        <span class="tool-dot cat-${node.category}"></span>
        <span>${node.name}</span>
      </div>
      <div class="tool-duration-col">${node.duration_ms}ms</div>
      <div class="tool-timeline-bar-bg">
        <div class="tool-timeline-bar cat-${node.category}" style="left:${leftPct}%; width:${widthPct}%;">
          ${node.total_tokens ? node.total_tokens + ' tok' : ''}
        </div>
      </div>
    `;

    waterfallEl.appendChild(row);
  });
}

function renderFlamegraph(nodes, totalTokens) {
  flamegraphEl.innerHTML = '';
  const safeTokens = totalTokens > 0 ? totalTokens : 1;

  const bar = document.createElement('div');
  bar.className = 'flame-bar-container';

  nodes.forEach(node => {
    const pct = Math.max(1.5, ((node.total_tokens || 100) / safeTokens) * 100);
    const seg = document.createElement('div');
    seg.className = `flame-segment cat-${node.category}`;
    seg.style.width = `${pct}%`;
    seg.title = `${node.name}: ${node.total_tokens} tokens (${pct.toFixed(1)}%)`;
    seg.innerText = `${node.name} (${node.total_tokens}t)`;
    seg.onclick = () => {
      selectedNode = node;
      updateUI();
    };
    bar.appendChild(seg);
  });

  flamegraphEl.appendChild(bar);
}

function renderDetail(node) {
  stepDetailPlaceholder.classList.add('hidden');
  stepDetailContent.classList.remove('hidden');

  detailToolName.textContent = `${node.name} (${node.category})`;
  detailDuration.textContent = `${node.duration_ms} ms (Offset: ${node.start_time} ms)`;
  detailTokens.textContent = `${node.total_tokens.toLocaleString()} tokens ($${node.cost_usd.toFixed(5)})`;
  detailLoop.innerHTML = node.is_loop ? '<span class="highlight-red">⚠️ Loop Hazard Detected</span>' : 'None (Healthy)';
  detailArgs.textContent = JSON.stringify(node.args, null, 2);
  detailResult.textContent = JSON.stringify(node.result || 'No return recorded', null, 2);
}

function clearDetail() {
  stepDetailPlaceholder.classList.remove('hidden');
  stepDetailContent.classList.add('hidden');
}

// DAG Canvas Renderer
function renderDag() {
  if (!currentTrace || !dagCanvas) return;
  const ctx = dagCanvas.getContext('2d');
  const width = dagCanvas.width;
  const height = dagCanvas.height;
  ctx.clearRect(0, 0, width, height);

  const nodes = currentTrace.nodes;
  if (!nodes.length) return;

  const nodeRadius = 24;
  const cols = Math.min(6, Math.ceil(Math.sqrt(nodes.length * 1.5)));
  const rows = Math.ceil(nodes.length / cols);
  const colSpacing = width / (cols + 1);
  const rowSpacing = height / (rows + 1);

  // Position nodes
  const positions = nodes.map((node, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    return {
      x: colSpacing * (col + 1),
      y: rowSpacing * (row + 1),
      node
    };
  });

  // Draw Edges (sequential workflow)
  ctx.lineWidth = 2;
  for (let i = 0; i < positions.length - 1; i++) {
    const p1 = positions[i];
    const p2 = positions[i + 1];

    ctx.strokeStyle = p2.node.is_loop ? '#ef4444' : '#27354f';
    ctx.setLineDash(p2.node.is_loop ? [4, 4] : []);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Draw Nodes
  positions.forEach(p => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, nodeRadius, 0, 2 * Math.PI);
    
    // Category fill color
    let fill = '#64748b';
    if (p.node.category === 'terminal') fill = '#f59e0b';
    else if (p.node.category === 'filesystem-read') fill = '#3b82f6';
    else if (p.node.category === 'filesystem-write') fill = '#10b981';
    else if (p.node.category === 'subagent') fill = '#8b5cf6';
    else if (p.node.category === 'network') fill = '#06b6d4';

    ctx.fillStyle = fill;
    ctx.fill();

    if (p.node.is_loop) {
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#ef4444';
      ctx.stroke();
    } else if (selectedNode && selectedNode.id === p.node.id) {
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }

    // Label
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.node.name.slice(0, 7), p.x, p.y);
  });
}

btnResetZoomEl.addEventListener('click', renderDag);

// Boot
loadSample('claude-loop');
