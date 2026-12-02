import { Injectable } from '@nestjs/common';

type Labels = Record<string, string | number | boolean | undefined>;

interface MetricPoint {
  labels: Record<string, string>;
  value: number;
}

interface HistogramPoint {
  labels: Record<string, string>;
  buckets: number[];
  counts: number[];
  sum: number;
  count: number;
}

const DEFAULT_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5];

/**
 * Minimal dependency-free Prometheus registry (M8). It deliberately exposes
 * only the metrics the platform actually owns; no process/node collector is
 * pretended to exist.
 */
@Injectable()
export class MetricsService {
  private readonly startedAt = Date.now();
  private readonly counters = new Map<string, Map<string, MetricPoint>>();
  private readonly gauges = new Map<string, Map<string, MetricPoint>>();
  private readonly histograms = new Map<string, Map<string, HistogramPoint>>();

  increment(name: string, labels: Labels = {}, value = 1): void {
    const points = this.counters.get(name) ?? new Map<string, MetricPoint>();
    this.counters.set(name, points);
    const key = labelKey(labels);
    const point = points.get(key) ?? {
      labels: normalizeLabels(labels),
      value: 0,
    };
    point.value += value;
    points.set(key, point);
  }

  gauge(name: string, value: number, labels: Labels = {}): void {
    const points = this.gauges.get(name) ?? new Map<string, MetricPoint>();
    this.gauges.set(name, points);
    points.set(labelKey(labels), {
      labels: normalizeLabels(labels),
      value,
    });
  }

  observe(
    name: string,
    value: number,
    labels: Labels = {},
    buckets: number[] = DEFAULT_BUCKETS,
  ): void {
    const points =
      this.histograms.get(name) ?? new Map<string, HistogramPoint>();
    this.histograms.set(name, points);
    const key = labelKey(labels);
    let point = points.get(key);
    if (!point) {
      point = {
        labels: normalizeLabels(labels),
        buckets: [...buckets],
        counts: buckets.map(() => 0),
        sum: 0,
        count: 0,
      };
      points.set(key, point);
    }
    point.sum += value;
    point.count += 1;
    point.buckets.forEach((bucket, index) => {
      if (value <= bucket) point.counts[index] += 1;
    });
  }

  render(): string {
    const lines: string[] = [];

    for (const [name, points] of this.counters) {
      lines.push(`# TYPE ${name} counter`);
      for (const point of points.values()) {
        lines.push(`${name}${formatLabels(point.labels)} ${point.value}`);
      }
    }

    for (const [name, points] of this.gauges) {
      lines.push(`# TYPE ${name} gauge`);
      for (const point of points.values()) {
        lines.push(`${name}${formatLabels(point.labels)} ${point.value}`);
      }
    }

    for (const [name, points] of this.histograms) {
      lines.push(`# TYPE ${name} histogram`);
      for (const point of points.values()) {
        point.buckets.forEach((bucket, index) => {
          lines.push(
            `${name}_bucket${formatLabels({
              ...point.labels,
              le: String(bucket),
            })} ${point.counts[index]}`,
          );
        });
        lines.push(
          `${name}_bucket${formatLabels({ ...point.labels, le: '+Inf' })} ${point.count}`,
        );
        lines.push(`${name}_sum${formatLabels(point.labels)} ${point.sum}`);
        lines.push(`${name}_count${formatLabels(point.labels)} ${point.count}`);
      }
    }

    lines.push('# TYPE process_start_time_seconds gauge');
    lines.push(
      `process_start_time_seconds ${Math.floor(this.startedAt / 1000)}`,
    );

    return `${lines.join('\n')}\n`;
  }
}

function labelKey(labels: Labels): string {
  return Object.entries(labels)
    .filter(([, value]) => value !== undefined)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${String(value)}`)
    .join('\u0001');
}

function normalizeLabels(labels: Labels): Record<string, string> {
  return Object.fromEntries(
    Object.entries(labels)
      .filter(([, value]) => value !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => [key, String(value)]),
  );
}

function formatLabels(labels: Record<string, string>): string {
  const entries = Object.entries(labels);
  if (entries.length === 0) return '';
  const body = entries
    .map(([key, value]) => `${key}="${escapeLabel(value)}"`)
    .join(',');
  return `{${body}}`;
}

function escapeLabel(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n');
}
