import { AutonomousCanvasAgent } from '../../canvas/ai/pipeline/AutonomousAgent';
import type { VisibleCanvasStateInput } from '../../canvas/ai/pipeline/types';

export interface BenchmarkTaskSpec {
  id: string;
  name: string;
  prompt: string;
  expectedMode: 'fast' | 'smart' | 'deep';
  minOverallScore: number;
}

export interface BenchmarkCaseResult {
  taskId: string;
  name: string;
  executedMode: string;
  durationMs: number;
  completedStages: number;
  skippedStages: number;
  llmCalls: number;
  totalTokens: number;
  estimatedCostUsd: number;
  overallScore: number;
  visualScore: number;
  passed: boolean;
}

export interface BenchmarkSuiteReport {
  runAt: number;
  totalDurationMs: number;
  averageScore: number;
  passCount: number;
  totalCount: number;
  results: BenchmarkCaseResult[];
}

export const DEFAULT_BENCHMARK_TASKS: BenchmarkTaskSpec[] = [
  {
    id: 'bench_fast_style',
    name: 'Fast: zmiana koloru i powiększenie',
    prompt: 'zmień kolor tła na #dbeafe i powiększ element',
    expectedMode: 'fast',
    minOverallScore: 70,
  },
  {
    id: 'bench_smart_flow',
    name: 'Smart: prosty diagram logowania OAuth2',
    prompt: 'narysuj prosty diagram przepływu logowania OAuth2',
    expectedMode: 'smart',
    minOverallScore: 70,
  },
  {
    id: 'bench_deep_arch',
    name: 'Deep: architektura mikroserwisów SaaS + ERD + API Gateway',
    prompt: 'zaprojektuj pełny dashboard i architekturę mikroserwisów SaaS z API Gateway, Auth, Postgres ERD, Redis i kolejką Kafka',
    expectedMode: 'deep',
    minOverallScore: 75,
  },
];

export class AiBenchmarkSuite {
  async runSuite(
    tasks: BenchmarkTaskSpec[] = DEFAULT_BENCHMARK_TASKS,
  ): Promise<BenchmarkSuiteReport> {
    const t0 = Date.now();
    const agent = new AutonomousCanvasAgent();
    const results: BenchmarkCaseResult[] = [];

    for (const task of tasks) {
      const visibleState: VisibleCanvasStateInput = {
        elements: [],
        files: {},
        selectedIds: [],
        camera: { scrollX: 0, scrollY: 0, zoom: 1 },
        viewportWidth: 1280,
        viewportHeight: 720,
        theme: 'light',
      };

      const delivery = await agent.runPipeline({
        prompt: task.prompt,
        visibleState,
        useOffline: true,
        pipelineMode: 'auto',
      });

      const completedStages = delivery.stages.filter((s) => s.status === 'completed').length;
      const skippedStages = delivery.stages.filter((s) => s.status === 'skipped').length;
      const overallScore = delivery.verification?.overallScore ?? (delivery.success ? 85 : 0);
      const visualScore = delivery.verification?.visualReport.visualScore ?? (delivery.success ? 85 : 0);
      const telemetry = delivery.telemetry ?? {
        llmCallCount: 0,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        llmAssistedStageNumbers: [],
      };

      results.push({
        taskId: task.id,
        name: task.name,
        executedMode: delivery.executedMode ?? task.expectedMode,
        durationMs: delivery.durationMs,
        completedStages,
        skippedStages,
        llmCalls: telemetry.llmCallCount,
        totalTokens: telemetry.totalTokens,
        estimatedCostUsd: telemetry.estimatedCostUsd,
        overallScore,
        visualScore,
        passed: delivery.success && overallScore >= task.minOverallScore,
      });
    }

    const totalScore = results.reduce((s, r) => s + r.overallScore, 0);
    return {
      runAt: Date.now(),
      totalDurationMs: Math.max(1, Date.now() - t0),
      averageScore: results.length > 0 ? Math.round(totalScore / results.length) : 0,
      passCount: results.filter((r) => r.passed).length,
      totalCount: results.length,
      results,
    };
  }
}
