import type { CanvasCommand, CommandResult, CommandSource } from './types';

export type CommandHandler = (command: CanvasCommand) => CommandResult;
export type CommandMiddleware = (
  command: CanvasCommand,
  next: (cmd: CanvasCommand) => CommandResult,
) => CommandResult;

export interface CommandAuditEntry {
  id?: string;
  type: string;
  source: CommandSource;
  actorId: string;
  transactionId?: string;
  timestamp: number;
  durationMs: number;
  success: boolean;
  error?: string;
  affectedIds?: string[];
}

export class CommandBus {
  private handlers = new Map<string, CommandHandler>();
  private middlewares: CommandMiddleware[] = [];
  private auditLog: CommandAuditEntry[] = [];
  private readonly maxAuditLog = 100;

  registerCommand(type: string, handler: CommandHandler): void {
    this.handlers.set(type, handler);
  }

  use(middleware: CommandMiddleware): () => void {
    this.middlewares.push(middleware);
    return () => {
      this.middlewares = this.middlewares.filter((m) => m !== middleware);
    };
  }

  execute(command: CanvasCommand): CommandResult {
    const handler = this.handlers.get(command.type);
    if (!handler) {
      return {
        success: false,
        error: `Nieznana komenda: ${command.type}`,
      };
    }

    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const chain = this.middlewares.reduceRight<(cmd: CanvasCommand) => CommandResult>(
      (next, mw) => (cmd) => mw(cmd, next),
      (cmd) => handler(cmd),
    );

    const result = chain(command);
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

    this.auditLog.push({
      id: command.id,
      type: command.type,
      source: command.source ?? 'user',
      actorId: command.actorId ?? (command.source ?? 'user'),
      transactionId: command.transactionId,
      timestamp: Date.now(),
      durationMs: Number((t1 - t0).toFixed(3)),
      success: result.success,
      error: result.error,
      affectedIds: result.affectedIds,
    });
    if (this.auditLog.length > this.maxAuditLog) {
      this.auditLog.shift();
    }

    return result;
  }

  executeBatch(commands: CanvasCommand[]): CommandResult {
    const affected = new Set<string>();
    for (const cmd of commands) {
      const res = this.execute(cmd);
      if (!res.success) {
        return res;
      }
      for (const id of res.affectedIds ?? []) {
        affected.add(id);
      }
    }
    return { success: true, affectedIds: Array.from(affected) };
  }

  dispatch(command: CanvasCommand): CommandResult {
    return this.execute(command);
  }

  hasCommand(type: string): boolean {
    return this.handlers.has(type);
  }

  getRegisteredCommands(): string[] {
    return Array.from(this.handlers.keys());
  }

  getRecentAuditLog(): CommandAuditEntry[] {
    return [...this.auditLog];
  }
}
