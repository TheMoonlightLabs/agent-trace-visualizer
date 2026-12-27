import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTrace, computeSummary, categorizeTool } from '../engine.mjs';

test('categorizeTool properly categorizes common AI agent tool names', () => {
  assert.equal(categorizeTool('bash'), 'terminal');
  assert.equal(categorizeTool('read'), 'filesystem-read');
  assert.equal(categorizeTool('edit'), 'filesystem-write');
  assert.equal(categorizeTool('subagent'), 'subagent');
  assert.equal(categorizeTool('web_search'), 'network');
  assert.equal(categorizeTool('custom_math'), 'generic');
});

test('parseTrace handles JSON array format', () => {
  const jsonInput = JSON.stringify([
    { id: '1', tool: 'read', duration_ms: 100, tokens: { input: 500, output: 50 } },
    { id: '2', tool: 'edit', duration_ms: 250, tokens: { input: 1200, output: 200 } }
  ]);

  const parsed = parseTrace(jsonInput);
  assert.equal(parsed.nodes.length, 2);
  assert.equal(parsed.summary.total_steps, 2);
  assert.equal(parsed.summary.total_tokens, 1950);
  assert.equal(parsed.nodes[0].category, 'filesystem-read');
  assert.equal(parsed.nodes[1].category, 'filesystem-write');
});

test('parseTrace detects and flags loop hazards in repetitive calls', () => {
  const trace = [
    { tool: 'bash', args: { command: 'npm test' }, duration_ms: 100 },
    { tool: 'edit', args: { path: 'index.js' }, duration_ms: 50 },
    { tool: 'bash', args: { command: 'npm test' }, duration_ms: 100 } // loop!
  ];

  const parsed = parseTrace(trace);
  assert.equal(parsed.nodes[0].is_loop, true);
  assert.equal(parsed.nodes[2].is_loop, true);
  assert.equal(parsed.summary.loop_hazard_steps, 2);
});

test('parseTrace handles JSONL formatted strings and nested spans', () => {
  const jsonl = `{"tool":"web_search","args":{"q":"test"}}\n{"tool":"read","args":{"p":"doc.txt"}}`;
  const parsed = parseTrace(jsonl);
  assert.equal(parsed.nodes.length, 2);
  assert.equal(parsed.nodes[0].category, 'network');
  assert.equal(parsed.nodes[1].category, 'filesystem-read');
});

test('parseTrace throws error on empty or invalid payload', () => {
  assert.throws(() => parseTrace(''), /Empty trace input/);
  assert.throws(() => parseTrace('{badjson'), /Invalid JSON/);
});
