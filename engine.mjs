/**
 * AgentTrace Visualizer - Trace Parser & Metrics Engine
 * Supports Claude Code, Pi Coding Agent, and OpenAI tool trace formats.
 */

export function parseTrace(rawInput) {
  let entries = [];
  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (!trimmed) throw new Error('Empty trace input');
    
    // Check if JSON array or JSON object
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      entries = JSON.parse(trimmed);
    } else if (trimmed.startsWith('{') && trimmed.endsWith('}') && !trimmed.includes('\n{')) {
      const obj = JSON.parse(trimmed);
      if (Array.isArray(obj.spans)) entries = obj.spans;
      else if (Array.isArray(obj.events)) entries = obj.events;
      else if (Array.isArray(obj.steps)) entries = obj.steps;
      else if (Array.isArray(obj.tools)) entries = obj.tools;
      else entries = [obj];
    } else {
      // Try JSONL
      const lines = trimmed.split('\n').filter(l => l.trim().length > 0);
      entries = lines.map((line, idx) => {
        try {
          return JSON.parse(line);
        } catch (e) {
          throw new Error(`Invalid JSON on line ${idx + 1}: ${e.message}`);
        }
      });
    }
  } else if (Array.isArray(rawInput)) {
    entries = rawInput;
  } else {
    throw new Error('Unsupported trace input type');
  }

  return normalizeTrace(entries);
}

export function normalizeTrace(rawEntries) {
  let currentTime = 0;
  const nodes = [];

  rawEntries.forEach((raw, idx) => {
    const id = raw.id || raw.tool_call_id || raw.call_id || `step-${idx + 1}`;
    const name = raw.tool || raw.tool_name || raw.name || raw.type || 'unknown_tool';
    const duration = Number(raw.duration_ms || raw.duration || raw.latency_ms || 120);
    const start_time = Number(raw.start_time || raw.start || currentTime);
    currentTime = start_time + duration;
    
    const input_tokens = Number(raw.input_tokens || raw.prompt_tokens || (raw.tokens && raw.tokens.input) || 0);
    const output_tokens = Number(raw.output_tokens || raw.completion_tokens || (raw.tokens && raw.tokens.output) || 0);
    const total_tokens = Number(raw.total_tokens || (raw.tokens && raw.tokens.total) || (input_tokens + output_tokens));
    const cost_usd = Number(raw.cost_usd || (total_tokens * 0.000003));

    const status = raw.status || (raw.error ? 'error' : (raw.failed ? 'failed' : 'success'));
    const parent_id = raw.parent_id || raw.parent || null;
    const args = raw.args || raw.parameters || raw.params || raw.input || {};
    const result = raw.result || raw.output || (raw.error ? { error: raw.error } : null);

    nodes.push({
      id: String(id),
      name: String(name),
      category: categorizeTool(String(name)),
      start_time,
      duration_ms: duration,
      end_time: start_time + duration,
      input_tokens,
      output_tokens,
      total_tokens,
      cost_usd,
      status,
      parent_id: parent_id ? String(parent_id) : null,
      args,
      result,
      is_loop: false
    });
  });

  // Flag cyclic / looping tool calls (identical consecutive or periodic tool calls)
  flagLoops(nodes);

  return {
    nodes,
    summary: computeSummary(nodes)
  };
}

export function categorizeTool(name) {
  const lower = name.toLowerCase();
  if (lower.includes('bash') || lower.includes('terminal') || lower.includes('exec') || lower.includes('cmd')) return 'terminal';
  if (lower.includes('read') || lower.includes('cat') || lower.includes('view') || lower.includes('fetch')) return 'filesystem-read';
  if (lower.includes('edit') || lower.includes('write') || lower.includes('patch') || lower.includes('save')) return 'filesystem-write';
  if (lower.includes('subagent') || lower.includes('spawn') || lower.includes('delegate') || lower.includes('workflow')) return 'subagent';
  if (lower.includes('web') || lower.includes('search') || lower.includes('curl') || lower.includes('http') || lower.includes('monid')) return 'network';
  return 'generic';
}

export function flagLoops(nodes) {
  const seenHashes = new Map();
  nodes.forEach((node, idx) => {
    const signature = `${node.name}:${JSON.stringify(node.args)}`;
    if (seenHashes.has(signature)) {
      const prevIdx = seenHashes.get(signature);
      // If repeated within 4 steps, flag as loop hazard
      if (idx - prevIdx <= 4) {
        node.is_loop = true;
        nodes[prevIdx].is_loop = true;
      }
    }
    seenHashes.set(signature, idx);
  });
}

export function computeSummary(nodes) {
  let totalDuration = 0;
  let totalTokens = 0;
  let totalCostUsd = 0;
  let loopCount = 0;
  let errorCount = 0;
  const toolCounts = {};

  nodes.forEach(n => {
    totalTokens += n.total_tokens;
    totalCostUsd += n.cost_usd;
    if (n.is_loop) loopCount++;
    if (n.status === 'error' || n.status === 'failed') errorCount++;
    toolCounts[n.name] = (toolCounts[n.name] || 0) + 1;
    if (n.end_time > totalDuration) totalDuration = n.end_time;
  });

  return {
    total_steps: nodes.length,
    total_duration_ms: totalDuration,
    total_tokens: totalTokens,
    total_cost_usd: Number(totalCostUsd.toFixed(6)),
    loop_hazard_steps: loopCount,
    error_steps: errorCount,
    tool_counts: toolCounts
  };
}
