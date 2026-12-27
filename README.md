# AgentTrace Visualizer

**AgentTrace Visualizer** is a client-side web application and diagnostic profiler for AI coding agent tool-call trajectories (Claude Code, Pi Coding Agent, OpenAI Assistants, and MCP servers).

## Features
- **Waterfall Timeline:** Interactive visual timeline displaying execution duration, offset, and token burn per tool call.
- **Execution DAG:** Canvas-rendered workflow dependency tree mapping tool sequence and subagent forks.
- **Token Flamegraph:** Proportional token spend distribution across filesystem, terminal, subagent, and network operations.
- **Runaway Loop Detection:** Flags cyclic tool repetition (e.g., oscillating `bash` -> `edit` test thrashing) as reported on `r/ClaudeAI`.
- **Zero-Dependency & Client-Side:** Runs completely in-browser with zero tracking or telemetry leakage.

## Testing
Run unit tests locally:
```bash
node --test test/engine.test.mjs
```
