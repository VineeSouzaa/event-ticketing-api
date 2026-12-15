import { Injectable } from '@nestjs/common';
import { collectDefaultMetrics, Registry } from '@prometheus-io/client';

@Injectable()
export class MetricsService {
  private readonly registry: Registry;
  constructor() {
    this.registry = new Registry();
    collectDefaultMetrics({ register: this.registry });
  }

  getMetrics() {
    return this.registry.metrics();
  }
}
