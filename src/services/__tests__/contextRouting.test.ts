/**
 * C-120 (owner 12-02): after a bring-in the phone offers to let the platform's own models use what was brought in (the
 * `imported` opt-in of L8 1b A3 / L8-9). Reads and saves `/ai-providers/context-routing` with the shared decoder; a save
 * keeps every other setting and category; the server switch off (404) means there is nothing to offer.
 */
import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

jest.mock('../api', () => ({ apiFetch: jest.fn() }));

import {
  BRING_IN_POOL_COPY,
  CONTEXT_ROUTING_PATH,
  allowImportedForPlatformModels,
  readContextRouting,
  readContextRoutingBody,
} from '../contextRouting';

const BASE = { schemaVersion: 1, privateToPlatform: false, brainMode: 'auto' } as const;
const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8');

describe('reading the settings', () => {
  it('a body the shared decoder accepts is open, and says whether "imported" is allowed', () => {
    expect(readContextRoutingBody(BASE)).toEqual({ status: 'open', settings: BASE, importedAllowed: false });
    expect(readContextRoutingBody({ ...BASE, poolOptInCategories: ['calendar'] })).toMatchObject({ status: 'open', importedAllowed: false });
    expect(readContextRoutingBody({ ...BASE, poolOptInCategories: ['calendar', 'imported'] })).toMatchObject({ status: 'open', importedAllowed: true });
  });

  it('negative: anything the decoder refuses is unreadable, never guessed', () => {
    for (const body of [null, 'x', {}, { ...BASE, poolOptInCategories: ['email'] }, { ...BASE, ownerId: 'u' }, { ...BASE, schemaVersion: 2 }]) {
      expect(readContextRoutingBody(body)).toEqual({ status: 'unreadable' });
    }
  });

  it('the server switch off (404) is closed; any other failure is thrown to the caller', async () => {
    const notFound = jest.fn(async () => { throw Object.assign(new Error('Request failed: 404'), { status: 404 }); });
    expect(await readContextRouting(notFound as never)).toEqual({ status: 'closed' });
    const down = jest.fn(async () => { throw Object.assign(new Error('Server error (502)'), { status: 502 }); });
    await expect(readContextRouting(down as never)).rejects.toThrow('502');
    const ok = jest.fn(async () => ({ ...BASE }));
    expect(await readContextRouting(ok as never)).toMatchObject({ status: 'open' });
    expect(ok).toHaveBeenCalledWith(CONTEXT_ROUTING_PATH);
  });
});

describe('allowing "imported"', () => {
  it('PUTs the stored settings with "imported" added, keeping the calendar and the other knobs', async () => {
    const fetcher = jest.fn(async (_path: string, options?: { body?: string }) => JSON.parse(options?.body ?? '{}'));
    const result = await allowImportedForPlatformModels({ ...BASE, brainMode: 'economy', poolOptInCategories: ['calendar'] }, fetcher as never);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [calledPath, options] = fetcher.mock.calls[0] as [string, { method: string; body: string }];
    expect(calledPath).toBe(CONTEXT_ROUTING_PATH);
    expect(options.method).toBe('PUT');
    expect(JSON.parse(options.body)).toEqual({ ...BASE, brainMode: 'economy', poolOptInCategories: ['calendar', 'imported'] });
    expect(result).toMatchObject({ status: 'open', importedAllowed: true });
  });

  it('with nothing opted in yet, the list is just "imported"; already allowed stays as it is', async () => {
    const echo = jest.fn(async (_path: string, options?: { body?: string }) => JSON.parse(options?.body ?? '{}'));
    await allowImportedForPlatformModels(BASE, echo as never);
    expect(JSON.parse((echo.mock.calls[0][1] as { body: string }).body).poolOptInCategories).toEqual(['imported']);
    await allowImportedForPlatformModels({ ...BASE, poolOptInCategories: ['imported'] }, echo as never);
    expect(JSON.parse((echo.mock.calls[1][1] as { body: string }).body).poolOptInCategories).toEqual(['imported']);
  });

  it('negative: a server that answers without "imported" reads back as not allowed (the card then says it did not work)', async () => {
    const stubborn = jest.fn(async () => ({ ...BASE }));
    expect(await allowImportedForPlatformModels(BASE, stubborn as never)).toMatchObject({ status: 'open', importedAllowed: false });
  });
});

describe('the card', () => {
  const card = read('src/screens/four-zone/MyImportPasteCard.tsx');

  it('reads the settings only after a write, and offers the switch only when the server sorts by data level', () => {
    expect(card).toMatch(/enabled: write\.isSuccess && !!userId/);
    expect(card).toContain("routing.data?.status === 'open' ? routing.data : null");
    expect(card).toContain('testID="my-import-paste-pool-offer"');
    expect(card).toContain('testID="my-import-paste-pool-allow"');
    expect(card).toContain('testID="my-import-paste-pool-on"');
    expect(card).toContain('testID="my-import-paste-pool-error"');
    // Never switched on without the owner's tap.
    expect(card.match(/allow\.mutate\(/g)).toHaveLength(1);
    expect(card).toMatch(/onPress=\{\(\) => allow\.mutate\(open\.settings\)\}/);
  });

  it('the words say it is private, who can use it now, what changes, that restricted stays out and where to turn it off', () => {
    expect(BRING_IN_POOL_COPY.body.zh).toContain('私密级');
    expect(BRING_IN_POOL_COPY.body.zh).toContain('受限级的照旧不给');
    expect(BRING_IN_POOL_COPY.body.zh).toContain('「模型与密钥」');
    expect(BRING_IN_POOL_COPY.body.en).toContain('restricted items still stay out');
    expect(BRING_IN_POOL_COPY.allowed.zh).toContain('下一条消息起生效');
    for (const copy of Object.values(BRING_IN_POOL_COPY)) {
      expect(copy.en).not.toMatch(/[\u3400-\u9fff]/);
      expect(copy.zh).toMatch(/[\u3400-\u9fff]/);
    }
  });
});
