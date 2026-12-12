export class ToolRegistry {
  constructor({
    trace = async () => {},
    maxCalls = 200,
    deadline = Date.now() + 300000,
  } = {}) {
    this.tools = new Map();
    this.trace = trace;
    this.calls = 0;
    this.maxCalls = maxCalls;
    this.deadline = deadline;
  }
  register(spec) {
    if (this.tools.has(spec.name)) throw new Error("DUPLICATE_TOOL");
    this.tools.set(spec.name, spec);
    return this;
  }
  async invoke(name, input, agent) {
    const spec = this.tools.get(name);
    if (!spec || !spec.permissions.includes(agent))
      throw new Error("TOOL_PERMISSION_DENIED");
    if (++this.calls > this.maxCalls || Date.now() > this.deadline)
      throw new Error("EXECUTION_BUDGET_EXCEEDED");
    const validated = spec.input.parse(input),
      start = performance.now(),
      controller = new AbortController();
    let timeout;
    try {
      const result = await Promise.race([
        spec.execute(validated, controller.signal),
        new Promise((_, reject) => {
          timeout = setTimeout(
            () => {
              controller.abort();
              reject(new Error("TOOL_TIMEOUT"));
            },
            Math.min(spec.timeout, this.deadline - Date.now()),
          );
        }),
      ]);
      const output = spec.output.parse(result);
      await this.trace({
        agent,
        tool: name,
        status: "ok",
        duration_ms: performance.now() - start,
      });
      return output;
    } catch (error) {
      await this.trace({
        agent,
        tool: name,
        status: "failed",
        duration_ms: performance.now() - start,
      });
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }
}
