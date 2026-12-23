import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fileStore } from '../kit/server/store.ts';

let dir: string;
beforeEach(() => void (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'party-test-'))));
afterEach(() => { fs.rmSync(dir, { recursive: true }); vi.restoreAllMocks(); });

it('reads back what it saved', () => {
  const file = path.join(dir, 'new-folder', 'party.json');
  expect(fileStore(file, 1).load()).toBeNull();
  fileStore(file, 1).save({ version: 1, a: 'æ' } as { version: number });
  expect(fileStore(file, 1).load()).toEqual({ version: 1, a: 'æ' });
});

it.each(['{"version":1,"pla', '{"version":0}', 'null'])('sets an unreadable file aside: %s', (text) => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const file = path.join(dir, 'party.json');
  fs.writeFileSync(file, text);
  expect(fileStore(file, 1).load()).toBeNull();
  const kept = fs.readdirSync(dir);
  expect(kept).toHaveLength(1);
  expect(fs.readFileSync(path.join(dir, kept[0]!), 'utf8')).toBe(text);
});
