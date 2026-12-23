import { Response } from 'express';

interface SseClient {
  id: string;
  tenantId: string;
  res: Response;
}

interface BufferedEvent {
  seq: number;
  tenantId: string;
  event: string;
  data: unknown;
}

class SseHub {
  private clients = new Map<string, SseClient>();
  private buffer: BufferedEvent[] = [];
  private seqCounter = 1;

  addClient(id: string, tenantId: string, res: Response, lastEventId?: string): void {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    this.clients.set(id, { id, tenantId, res });

    // Missed-event recovery if client reconnects with Last-Event-ID
    if (lastEventId) {
      const lastSeq = Number(lastEventId);
      if (!Number.isNaN(lastSeq)) {
        const missed = this.buffer.filter((e) => e.tenantId === tenantId && e.seq > lastSeq);
        for (const ev of missed) {
          this.writeEvent(res, ev.seq, ev.event, ev.data);
        }
      }
    }

    this.writeEvent(res, 0, 'connected', { clientId: id, serverTime: new Date().toISOString() });
  }

  removeClient(id: string): void {
    this.clients.delete(id);
  }

  publish(tenantId: string, event: string, data: unknown): void {
    const seq = this.seqCounter++;
    this.buffer.push({ seq, tenantId, event, data });
    if (this.buffer.length > 250) {
      this.buffer.shift();
    }

    for (const client of this.clients.values()) {
      if (client.tenantId === tenantId) {
        this.writeEvent(client.res, seq, event, data);
      }
    }
  }

  private writeEvent(res: Response, seq: number, event: string, data: unknown): void {
    res.write(`id: ${seq}\n`);
    res.write(`event: ${event}\n`);
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  }
}

export const sseHub = new SseHub();
