import './env-defaults';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { it } from 'node:test';
import { HttpException } from '@nestjs/common';
import { AttemptLimiter } from '../src/common/attempt-limiter';
import { keepAwake } from '../src/keep-awake';

const blocked = (fn: () => void) => assert.throws(fn, (e) => e instanceof HttpException && e.getStatus() === 429);

it('blocks after the allowed attempts, per key, until the window ends', () => {
  const l = new AttemptLimiter(60_000);
  for (let i = 0; i < 3; i++) l.hit('a', 3, 1000);
  blocked(() => l.hit('a', 3, 2000));
  l.hit('b', 3, 2000);
  l.hit('a', 3, 61_001);
});

it('starts again after a successful sign-in clears the key', () => {
  const l = new AttemptLimiter(60_000);
  l.hit('a', 1);
  blocked(() => l.hit('a', 1));
  l.clear('a');
  l.hit('a', 1);
});

it('never remembers more keys than its maximum', () => {
  const l = new AttemptLimiter(60_000, 10);
  for (let i = 0; i < 100; i++) l.hit(`k${i}`, 1);
  assert.ok((l as unknown as { windows: Map<string, unknown> }).windows.size <= 10);
});

it('visits its own public address, without the database, and only when hosted on Render', async () => {
  assert.equal(keepAwake(undefined), null);
  let timer: NodeJS.Timeout | null = null;
  const server = createServer();
  const path = new Promise<string>((resolve) => server.on('request', (req, res) => {
    res.end('{}');
    resolve(req.url!);
  }));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  try {
    timer = keepAwake(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`, 20);
    assert.equal(await path, '/api/v1/health/live');
  } finally {
    if (timer) clearInterval(timer);
    server.closeAllConnections();
    server.close();
  }
});
