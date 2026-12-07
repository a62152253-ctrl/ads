import type { CanvasTool, ToolContext, ToolId } from '../core/types';

export class ToolRegistry {
  private tools = new Map<string, CanvasTool>();
  private activeTool: CanvasTool | null = null;
  private context: ToolContext | null = null;

  setContext(context: ToolContext): void {
    this.context = context;
  }

  register(tool: CanvasTool): void {
    this.tools.set(tool.id, tool);
  }

  registerMany(tools: CanvasTool[]): void {
    for (const tool of tools) {
      this.register(tool);
    }
  }

  get(id: string): CanvasTool | undefined {
    return this.tools.get(id);
  }

  getAll(): CanvasTool[] {
    return Array.from(this.tools.values());
  }

  activate(id: ToolId): CanvasTool | null {
    const next = this.tools.get(id);
    if (!next || !this.context) return null;

    if (this.activeTool && this.activeTool.id !== id) {
      this.activeTool.deactivate();
    }

    this.activeTool = next;
    next.activate(this.context);
    return next;
  }

  getActive(): CanvasTool | null {
    return this.activeTool;
  }
}
