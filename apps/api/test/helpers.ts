import './env-defaults';
import '../src/env';
import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { HttpErrorFilter } from '../src/common/http-error.filter';
import { SmsSender } from '../src/modules/auth/sms/sms.sender';

/** Captures OTP codes instead of sending SMS, so tests can complete the real OTP flow. */
export class CapturingSms extends SmsSender {
  readonly codes = new Map<string, string>();
  async sendOtp(phone: string, code: string) {
    this.codes.set(phone, code);
  }
}

export async function bootApp() {
  const sms = new CapturingSms();
  const mod = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(SmsSender)
    .useValue(sms)
    .compile();
  const app: INestApplication = mod.createNestApplication({ logger: false, rawBody: true });
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new HttpErrorFilter());
  await app.init();
  return { app, sms, http: () => request(app.getHttpServer()) };
}

const digits = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('');
const letters = (n: number) => Array.from({ length: n }, () => 'ABCDEFGHJKLMNPRSTUVWXYZ'[Math.floor(Math.random() * 23)]).join('');
/** Fresh identifiers per run so tests never collide with existing rows. */
export const fresh = {
  phone: () => `7${digits(9)}`,
  licence: () => `MH12${2015 + Math.floor(Math.random() * 9)}${digits(7)}`,
  reg: () => `MH${digits(2)}${letters(2)}${digits(4)}`,
};

/** A tiny but valid PNG (magic bytes checked by the upload endpoint). */
export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

// ---- minimal expect() on node:assert, so the suite runs with the built-in node:test runner ----
import assert from 'node:assert/strict';

function matches(actual: unknown, expected: unknown): boolean {
  if (expected === null || typeof expected !== 'object') return Object.is(actual, expected);
  if (actual === null || typeof actual !== 'object') return false;
  if (Array.isArray(expected)) return Array.isArray(actual) && expected.length === actual.length && expected.every((e, i) => matches(actual[i], e));
  return Object.entries(expected).every(([k, v]) => matches((actual as Record<string, unknown>)[k], v));
}

export function expect(actual: any) {
  return {
    toBe: (e: unknown) => assert.equal(actual, e),
    toEqual: (e: unknown) => assert.deepEqual(actual, e),
    toMatchObject: (e: object) => assert.ok(matches(actual, e), `Expected ${JSON.stringify(actual)} to match ${JSON.stringify(e)}`),
    toHaveLength: (n: number) => assert.equal(actual?.length, n),
    toBeTruthy: () => assert.ok(actual),
    toBeNull: () => assert.equal(actual, null),
    toBeGreaterThan: (n: number) => assert.ok(actual > n, `${actual} > ${n}`),
    toMatch: (re: RegExp) => assert.match(String(actual), re),
    not: { toBe: (e: unknown) => assert.notEqual(actual, e), toMatch: (re: RegExp) => assert.doesNotMatch(String(actual), re) },
  };
}
