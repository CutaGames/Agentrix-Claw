/**
 * Machine economy stage 1, block E (src/services/machineMarket.ts, the two screens, the "My things" row): the phone client
 * decodes every answer with the shared decoders, sends nothing while its switch is off, opens only our own redirect after
 * the leaving notice, and works one offer's row out with the same pure function the server uses.
 */
import { describe, expect, it, jest } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import type { HttpRequestV1, HttpResponseV1, HttpTransportV1 } from '../../../shared/client/transport';
import {
  MACHINE_CATALOGS_V1,
  decodeMachineWorkloadV1,
  machineCompareV1,
  machineMarketOpenPathV1,
  type MachineCompareCardV1,
  type MachineCompareResultV1,
  type MachineOfferV1,
} from '../../../shared/types/machine-market';
import type { DeviceAssetReferenceValueV1 } from '../../../shared/types/device-assets';
import {
  MACHINE_ASSURANCE_COPY,
  MACHINE_CONFIDENCE_COPY,
  MACHINE_LANE_COPY,
  MACHINE_MARKET_COPY,
  MACHINE_MARKET_MOBILE_FAILURE_COPY,
  MACHINE_MARKET_REGIONS,
  MACHINE_RENT_PERIOD_COPY,
  createMobileMachineMarketClient,
  machineCompareQueryKey,
  formatUsdCents,
  formatUsdMicros,
  machineMarketEnabled,
  machineMarketLeaveNotice,
  machineMarketMobileFailureOf,
  machineMarketOpenUrl,
  machineMarketRequestOf,
  MACHINE_REFERENCE_COPY,
  MACHINE_COMPARE_CARD_COPY,
  isMachineCompareMetaKind,
  machineCardRowOpens,
  readMachineCompareMeta,
  withMachineCompareCard,
  machineEstimateCurrencyOf,
  machineEstimateOf,
  machineReferenceEstimateFill,
  machineReferenceLines,
  machineReferenceOf,
  machineOfferPriceText,
  machineOfferRowFor,
  machineOfferSpecText,
  machineOfferWorkloadOf,
  machineRowLines,
  myThingsMachineMarketEntry,
  parseMachineMTok,
} from '../machineMarket';

const NOW = new Date('2026-12-05T08:00:00.000Z');
const REF_TOKEN = `mof_${'a'.repeat(32)}`;
const REF_RENT = `mof_${'b'.repeat(32)}`;
const BASE = 'https://api.agentrix.top/api';

function offer(overrides: Partial<MachineOfferV1> & Pick<MachineOfferV1, 'offerRef'>): MachineOfferV1 {
  return {
    origin: 'external',
    sourceKey: 'azure_retail',
    sourceName: 'Azure 公开价目',
    mode: 'rent',
    modelId: null,
    modelVendor: 'other',
    title: 'NC24ads A100 v4',
    spec: { gpuModel: 'nvidia-a100-pcie-80g', gpuCount: 1, multiGpuPooled: null, vramGbPerGpu: null, regionCountry: 'SG', regionLabel: '新加坡', onlineWindows: null },
    price: { rentUsdCents: 367, rentPeriod: 'hour' },
    availability: 'available',
    assurance: 'published',
    fetchedAt: '2026-12-05T06:00:00.000Z',
    staleAt: '2026-12-07T06:00:00.000Z',
    openPath: machineMarketOpenPathV1(overrides.offerRef),
    ...overrides,
  };
}
const RENT = offer({ offerRef: REF_RENT });
const TOKEN = offer({
  offerRef: REF_TOKEN,
  origin: 'platform',
  sourceKey: 'agentrix_api',
  sourceName: 'Agentrix 按量调用',
  mode: 'per_token',
  modelId: 'llama-3.1-8b-instruct',
  title: 'Llama 3.1 8B Instruct',
  spec: { gpuModel: null, gpuCount: null, multiGpuPooled: null, vramGbPerGpu: null, regionCountry: null, regionLabel: null, onlineWindows: null },
  price: { inputUsdMicrosPerMTok: 100_000, outputUsdMicrosPerMTok: 200_000 },
});
const WORKLOAD = { modelId: 'llama-3.1-8b-instruct', monthlyInputMTok: 10, monthlyOutputMTok: 3 };

function serverCompare(): MachineCompareResultV1 {
  const outcome = machineCompareV1(WORKLOAD, [TOKEN, RENT], [], MACHINE_CATALOGS_V1, { now: NOW });
  if (outcome.ok === false) throw new Error('fixture');
  return outcome.value;
}

function transport(status: number, body: unknown) {
  const request = jest.fn(async (_req: HttpRequestV1): Promise<HttpResponseV1> => ({ status, headers: {}, body }));
  return { request, transport: { request } as HttpTransportV1 };
}
function client(status: number, body: unknown, token: string | null = 'tok', enabled = true) {
  const t = transport(status, body);
  return { ...t, client: createMobileMachineMarketClient({ transport: t.transport, baseUrl: `${BASE}/`, token: () => token, enabled }) };
}

describe('machine market phone client', () => {
  it('is on only when the build switch is exactly 1; off, the "My things" row is not there', () => {
    expect(machineMarketEnabled('1')).toBe(true);
    for (const v of [undefined, '', '0', 'true', 1]) expect(machineMarketEnabled(v)).toBe(false);
    expect(myThingsMachineMarketEntry(false)).toBeNull();
    expect(myThingsMachineMarketEntry(true)).toMatchObject({ route: 'MachineMarket', label: { zh: '看看跑模型怎么最划算' } });
  });

  it('off: every method answers off and sends nothing', async () => {
    const h = client(200, { success: true, data: serverCompare() }, 'tok', false);
    await expect(h.client.compare(WORKLOAD)).resolves.toEqual({ ok: false, failure: 'off' });
    await expect(h.client.listOffers()).resolves.toEqual({ ok: false, failure: 'off' });
    await expect(h.client.getOffer(REF_RENT)).resolves.toEqual({ ok: false, failure: 'off' });
    expect(h.request).not.toHaveBeenCalled();
  });

  it('compare: POSTs the usage with the person’s own token and decodes the answer with the shared decoder', async () => {
    const answer = serverCompare();
    const h = client(200, { success: true, data: answer });
    const result = await h.client.compare(WORKLOAD);
    expect(result).toEqual({ ok: true, value: answer });
    const req = h.request.mock.calls[0][0];
    expect(req).toMatchObject({ method: 'POST', path: `${BASE}/machine-market/compare`, body: WORKLOAD });
    expect(req.headers).toMatchObject({ Authorization: 'Bearer tok', 'X-Agentrix-Surface': 'mobile' });
  });

  it('compare signed out: no Authorization header (the server then never adds anyone’s machines)', async () => {
    const h = client(200, { success: true, data: serverCompare() }, null);
    await h.client.compare(WORKLOAD);
    expect(h.request.mock.calls[0][0].headers).not.toHaveProperty('Authorization');
  });

  it('D24 switching accounts: the compare key differs per person, and each request carries only the token of that moment', async () => {
    const a = machineCompareQueryKey('user-a', WORKLOAD);
    const b = machineCompareQueryKey('user-b', WORKLOAD);
    const out = machineCompareQueryKey(null, WORKLOAD);
    expect(a).not.toEqual(b);
    expect(a).not.toEqual(out);
    expect(b).not.toEqual(out);
    expect(machineCompareQueryKey('user-a', { ...WORKLOAD })).toEqual(a);
    expect(machineCompareQueryKey('user-a', { ...WORKLOAD, country: 'SG' })).not.toEqual(a);
    // A signs out, then B signs in on the same phone: the client reads the token again for every request.
    let token: string | null = 'tok-a';
    const t = transport(200, { success: true, data: serverCompare() });
    const c = createMobileMachineMarketClient({ transport: t.transport, baseUrl: BASE, token: () => token, enabled: true });
    await c.compare(WORKLOAD);
    token = null;
    await c.compare(WORKLOAD);
    token = 'tok-b';
    await c.compare(WORKLOAD);
    const auth = t.request.mock.calls.map((call) => call[0].headers?.Authorization ?? null);
    expect(auth).toEqual(['Bearer tok-a', null, 'Bearer tok-b']);
    const screen = fs.readFileSync(path.resolve(__dirname, '..', '..', 'screens/four-zone/MachineMarketScreen.tsx'), 'utf8');
    expect(screen).toContain('queryKey: machineCompareQueryKey(userId, submitted),');
    expect(screen).toContain('const userId = useAuthStore((state) => (state.isAuthenticated ? state.user?.id ?? null : null));');
  });

  it('an invalid usage is never sent', async () => {
    const h = client(200, {});
    for (const bad of [{ ...WORKLOAD, monthlyInputMTok: -1 }, { ...WORKLOAD, monthlyInputMTok: 0, monthlyOutputMTok: 0 }, { ...WORKLOAD, extra: 1 } as never, { ...WORKLOAD, lanes: ['mine', 'mine'] } as never]) {
      await expect(h.client.compare(bad)).resolves.toEqual({ ok: false, failure: 'invalid_input' });
    }
    expect(h.request).not.toHaveBeenCalled();
  });

  it('a 200 that does not decode is unreadable (an unknown key, a row with another person’s fields)', async () => {
    const answer = serverCompare();
    await expect(client(200, { ...answer, ownerId: 'x' }).client.compare(WORKLOAD)).resolves.toEqual({ ok: false, failure: 'unreadable' });
    const row = { ...answer.rows[0], deviceId: 'dev_other' };
    await expect(client(200, { ...answer, rows: [row] }).client.compare(WORKLOAD)).resolves.toEqual({ ok: false, failure: 'unreadable' });
  });

  it('maps the server answers: 404 closed, model_unknown, 400, 429, 503, a thrown transport is network', async () => {
    expect(machineMarketMobileFailureOf(404, { message: 'Cannot POST /api/machine-market/compare' })).toBe('closed');
    expect(machineMarketMobileFailureOf(400, { code: 'model_unknown', suggestions: [] })).toBe('model_unknown');
    expect(machineMarketMobileFailureOf(400, { code: 'invalid_input' })).toBe('invalid_input');
    expect(machineMarketMobileFailureOf(429, {})).toBe('rate_limited');
    expect(machineMarketMobileFailureOf(503, {})).toBe('unavailable');
    expect(machineMarketMobileFailureOf(500, {})).toBe('failed');
    const broken = createMobileMachineMarketClient({ transport: { request: async () => { throw new Error('down'); } }, baseUrl: BASE, token: () => null, enabled: true });
    await expect(broken.compare(WORKLOAD)).resolves.toEqual({ ok: false, failure: 'network' });
  });

  it('offers: a list with its query, one offer by reference; a bad reference sends nothing; another offer back is unreadable', async () => {
    const list = client(200, { success: true, data: { schemaVersion: 1, items: [RENT], nextCursor: null } });
    await expect(list.client.listOffers({ mode: 'rent', gpu: 'nvidia-a100-pcie-80g', country: 'SG', limit: 5 })).resolves.toEqual({ ok: true, value: { schemaVersion: 1, items: [RENT], nextCursor: null } });
    expect(list.request.mock.calls[0][0].path).toBe(`${BASE}/machine-market/offers?mode=rent&gpu=nvidia-a100-pcie-80g&country=SG&limit=5`);
    const one = client(200, { success: true, data: RENT });
    await expect(one.client.getOffer(REF_RENT)).resolves.toEqual({ ok: true, value: RENT });
    expect(one.request.mock.calls[0][0]).toMatchObject({ method: 'GET', path: `${BASE}/machine-market/offers/${REF_RENT}` });
    const bad = client(200, { success: true, data: RENT });
    await expect(bad.client.getOffer('../admin')).resolves.toEqual({ ok: false, failure: 'closed' });
    expect(bad.request).not.toHaveBeenCalled();
    await expect(client(200, { success: true, data: RENT }).client.getOffer(REF_TOKEN)).resolves.toEqual({ ok: false, failure: 'unreadable' });
  });
});

describe('where "open" leads', () => {
  it('only our own redirect on the API origin, built from the offer reference, with the channel', () => {
    expect(machineMarketOpenUrl(BASE, REF_RENT, 'mobile')).toBe(`https://api.agentrix.top/api/machine-market/go/${REF_RENT}?ch=mobile`);
    expect(machineMarketOpenUrl('https://stg.agentrix.top/api/', REF_RENT, 'chat')).toBe(`https://stg.agentrix.top/api/machine-market/go/${REF_RENT}?ch=chat`);
  });

  it('refuses anything that is not an offer reference, and an API base that is not https', () => {
    for (const ref of [null, '', 'https://evil.example/x', `mof_${'a'.repeat(31)}`, `mof_${'A'.repeat(32)}`, `${REF_RENT}?x=1`, `../${REF_RENT}`]) {
      expect([ref, machineMarketOpenUrl(BASE, ref as string | null, 'mobile')]).toEqual([ref, null]);
    }
    for (const base of [
      'http://api.agentrix.top/api',
      'javascript:alert(1)',
      'https://user@api.agentrix.top/api',
      '',
      'https://localhost:3000/api',
      'https://api.agentrix.top:8443/api',
      'https://evil.example/api',
      'https://api.agentrix.top.evil.example/api',
      'https://staging-api.agentrix.top/api',
    ]) {
      expect([base, machineMarketOpenUrl(base, REF_RENT, 'mobile')]).toEqual([base, null]);
    }
  });

  it('the leaving notice names the source when known, says Agentrix does not handle the payment, and has no other English word', () => {
    const named = machineMarketLeaveNotice('Azure 公开价目');
    expect(named.body.zh).toBe('你将离开 Agentrix，到「Azure 公开价目」的网站下单。价格和条款以对方为准，Agentrix 不经手付款，也不收对方的钱。');
    const unnamed = machineMarketLeaveNotice(null);
    expect(unnamed.body.zh).toContain('到对方的网站下单');
    for (const copy of [unnamed.title, unnamed.body, unnamed.go, unnamed.stay]) expect(copy.zh.replace(/Agentrix/g, '')).not.toMatch(/[A-Za-z]/);
  });
});

describe('the form and the numbers', () => {
  it('parses the usage and builds a body the shared decoder takes; anything else is null', () => {
    expect(parseMachineMTok('10')).toBe(10);
    expect(parseMachineMTok(' 2.5 ')).toBe(2.5);
    for (const bad of ['', '-1', 'abc', '1e3', '100001', '1.2345']) expect([bad, parseMachineMTok(bad)]).toEqual([bad, null]);
    expect(machineMarketRequestOf({ modelId: 'llama-3.1-8b-instruct', input: '10', output: '3', country: null })).toEqual(WORKLOAD);
    expect(machineMarketRequestOf({ modelId: 'llama-3.1-8b-instruct', input: '10', output: '3', country: 'SG' })).toEqual({ ...WORKLOAD, country: 'SG' });
    expect(machineMarketRequestOf({ modelId: 'llama-3.1-8b-instruct', input: '0', output: '0', country: null })).toBeNull();
    expect(machineMarketRequestOf({ modelId: 'llama-3.1-8b-instruct', input: 'x', output: '3', country: null })).toBeNull();
    for (const region of MACHINE_MARKET_REGIONS) {
      if (region.code) expect(machineMarketRequestOf({ modelId: 'llama-3.1-8b-instruct', input: '1', output: '1', country: region.code })).not.toBeNull();
    }
  });

  it('one offer’s row on the phone is exactly the server’s row for it (the shared pure function)', () => {
    const server = serverCompare();
    for (const item of [TOKEN, RENT]) {
      const mine = machineOfferRowFor(item, WORKLOAD, NOW);
      expect(mine).not.toBeNull();
      expect(mine).toEqual(server.rows.find((row) => row.offerRef === item.offerRef));
    }
    // A stale offer, or another model’s per-token offer, has no row.
    expect(machineOfferRowFor(RENT, WORKLOAD, new Date('2026-12-08T00:00:00.000Z'))).toBeNull();
    expect(machineOfferRowFor(TOKEN, { ...WORKLOAD, modelId: 'qwen3-8b' }, NOW)).toBeNull();
  });

  it('with a region chosen, the listing page still gets a usage it can decode and draws "for your usage"', () => {
    const request = machineMarketRequestOf({ modelId: 'llama-3.1-8b-instruct', input: '10', output: '3', country: 'SG' })!;
    expect(request.country).toBe('SG');
    // The whole compare body is refused by the listing page's decoder (the bug this guards).
    expect(decodeMachineWorkloadV1(request).ok).toBe(false);
    const workload = machineOfferWorkloadOf({ ...request, lanes: ['rent'] })!;
    expect(workload).toEqual(WORKLOAD);
    const decoded = decodeMachineWorkloadV1(workload);
    if (decoded.ok !== true) throw new Error('decodes');
    expect(machineOfferRowFor(RENT, decoded.value, NOW)).toEqual(serverCompare().rows.find((row) => row.offerRef === REF_RENT));
    expect(machineOfferWorkloadOf(null)).toBeNull();
    const screen = fs.readFileSync(path.resolve(__dirname, '..', '..', 'screens/four-zone/MachineMarketScreen.tsx'), 'utf8');
    expect(screen).toContain("navigation.navigate('MachineOffer', { offerRef: item.offerRef, workload: machineOfferWorkloadOf(submitted) })");
  });

  it('formats money and rows in one language; a row that does not fit has no price', () => {
    expect(formatUsdCents(190)).toBe('$1.90');
    expect(formatUsdCents(123_456)).toBe('$1,235');
    expect(formatUsdMicros(100_000)).toBe('$0.1');
    expect(formatUsdMicros(146_154)).toBe('$0.1462');
    const token = machineRowLines(serverCompare().rows.find((row) => row.offerRef === REF_TOKEN)!, true);
    expect(token).toMatchObject({ lane: '按量调用', monthly: '按你这份用量，每月大约 $1.60', fit: null });
    expect(token.perMTok).toBe('每百万词元 $0.1231');
    const noFit = machineCompareV1({ modelId: 'llama-3.1-70b-instruct', monthlyInputMTok: 10, monthlyOutputMTok: 3 }, [], [], MACHINE_CATALOGS_V1, { now: NOW, lanes: ['buy'] });
    if (noFit.ok === false) throw new Error('fixture');
    const card4090 = noFit.value.rows.find((row) => row.title.includes('4090'))!;
    expect(card4090.fits).toBe('no');
    const lines = machineRowLines(card4090, true);
    expect(lines.monthly).toBe('装不下或跑不完，不给价');
    expect(lines.perMTok).toBeNull();
    expect(lines.fit).toMatch(/^显存要 [\d.]+ GB，有 24 GB，装不下$/);
  });

  it('offer details in one line each', () => {
    expect(machineOfferPriceText(RENT, true)).toBe('每小时 $3.67');
    expect(machineOfferPriceText(TOKEN, true)).toBe('每百万词元：输入 $0.1，输出 $0.2');
    expect(machineOfferSpecText(RENT, true)).toBe('NVIDIA A100 PCIe 80GB');
    expect(machineOfferPriceText({ ...RENT, price: { rentUsdCents: 200_000, rentPeriod: 'month', minRentPeriods: 3 } }, true)).toBe('每月 $2,000，最少 3 个周期');
  });

  it('the Chinese copy has no English word (model names, GPU models and the GB unit aside)', () => {
    const tables: Array<Record<string, { zh: string; en: string } | null>> = [
      MACHINE_MARKET_COPY as unknown as Record<string, { zh: string; en: string }>,
      MACHINE_MARKET_MOBILE_FAILURE_COPY,
      MACHINE_LANE_COPY,
      MACHINE_CONFIDENCE_COPY,
      MACHINE_ASSURANCE_COPY,
      MACHINE_RENT_PERIOD_COPY,
      Object.fromEntries(MACHINE_MARKET_REGIONS.map((r) => [r.code ?? 'any', r.label])),
      { entry: myThingsMachineMarketEntry(true)!.label, hint: myThingsMachineMarketEntry(true)!.hint },
    ];
    for (const table of tables) {
      for (const [key, copy] of Object.entries(table)) {
        if (!copy) continue;
        expect([key, copy.zh.replace(/Agentrix/g, '')]).not.toEqual([key, expect.stringMatching(/[A-Za-z]/)]);
        expect([key, copy.en.length > 0]).toEqual([key, true]);
      }
    }
    for (const row of serverCompare().rows) {
      const lines = machineRowLines(row, true);
      for (const text of [lines.lane, lines.monthly, lines.perMTok ?? '', lines.facts]) expect(text).not.toMatch(/[A-Za-z]/);
      if (lines.fit) expect(lines.fit.replace(/GB/g, '')).not.toMatch(/[A-Za-z]/);
    }
  });
});

describe('the reference value card on a thing (design 6)', () => {
  const REFERENCE: DeviceAssetReferenceValueV1 = {
    gpuModel: 'nvidia-rtx-4090',
    resale: { basis: 'platform_resale', amount: { amountMinor: 180000, currency: 'SGD' }, sampleCount: 5 },
    savings: { modelId: 'llama-3.1-8b-instruct', monthlyInputMTok: 10, monthlyOutputMTok: 3, monthlyUsdCents: { low: 120, high: 340 } },
    computedAt: '2026-12-05T08:00:00.000Z',
  };

  it('draws only with the phone switch on and the key there; null or absent is today’s page', () => {
    expect(machineReferenceOf({ referenceValue: REFERENCE }, true)).toBe(REFERENCE);
    expect(machineReferenceOf({ referenceValue: REFERENCE }, false)).toBeNull();
    expect(machineReferenceOf({}, true)).toBeNull();
    expect(machineReferenceOf({ referenceValue: null }, true)).toBeNull();
  });

  it('says what the figure is based on, in Chinese without English words (card and model names aside)', () => {
    const lines = machineReferenceLines(REFERENCE, true);
    expect(lines.gpu).toBe('NVIDIA GeForce RTX 4090');
    expect(lines.resale).toBe('平台二手同型号的中间价 1800 新元（5 条）');
    expect(lines.resale).not.toMatch(/[A-Za-z]/);
    expect(machineReferenceLines(REFERENCE, false).resale).toContain('S$1800');
    expect(lines.savings).toBe('用这张卡跑 Llama 3.1 8B Instruct（每月输入 10、输出 3 百万词元），比按量调用每月省大约 $1.20 到 $3.40');
    const few = machineReferenceLines({ ...REFERENCE, resale: { basis: 'insufficient', amount: null, sampleCount: 2 }, savings: null }, true);
    expect(few).toEqual({ gpu: 'NVIDIA GeForce RTX 4090', resale: '平台二手的数据不够（2 条），先不给数', savings: null });
    const dep = machineReferenceLines({ ...REFERENCE, resale: { basis: 'depreciation', amount: { amountMinor: 78351, currency: 'USD' }, sampleCount: 0 } }, true);
    expect(dep.resale).toBe('按首发建议零售价折旧估算 $783.51');
    const more = machineReferenceLines({ ...REFERENCE, savings: { ...REFERENCE.savings!, monthlyUsdCents: { low: -500, high: -100 } } }, true);
    expect(more.savings).toContain('比按量调用每月多花大约 $1.00 到 $5.00');
    for (const copy of Object.values(MACHINE_REFERENCE_COPY)) expect(copy.zh).not.toMatch(/[A-Za-z]/);
  });

  it('"use this figure" only gives the text for the box; saving reads the box', () => {
    expect(machineReferenceEstimateFill(REFERENCE)).toEqual({ text: '1800', currency: 'SGD' });
    expect(machineReferenceEstimateFill({ ...REFERENCE, resale: { basis: 'insufficient', amount: null, sampleCount: 1 } })).toBeNull();
    expect(machineEstimateOf('1800', 'SGD')).toEqual({ amountMinor: 180000, currency: 'SGD' });
    expect(machineEstimateOf(' $783.51 ', 'USD')).toEqual({ amountMinor: 78351, currency: 'USD' });
    for (const bad of ['', '0', '-1', 'abc', '1.234']) expect([bad, machineEstimateOf(bad, 'SGD')]).toEqual([bad, null]);
  });

  it('a typed figure keeps the currency of the owner’s own estimate unless "use this figure" chose one', () => {
    const usd = { amountMinor: 90000, currency: 'USD' as const };
    expect(machineEstimateCurrencyOf(null, usd)).toBe('USD');
    expect(machineEstimateCurrencyOf('SGD', usd)).toBe('SGD');
    expect(machineEstimateCurrencyOf(null, null)).toBe('SGD');
    expect(machineEstimateCurrencyOf(null, undefined)).toBe('SGD');
    expect(machineEstimateOf('950', machineEstimateCurrencyOf(null, usd))).toEqual({ amountMinor: 95000, currency: 'USD' });
    const detail = fs.readFileSync(path.resolve(__dirname, '..', '..', 'screens/four-zone/ThingDetailScreen.tsx'), 'utf8');
    expect(detail).toContain('const estimateCurrency = machineEstimateCurrencyOf(chosenCurrency, view?.estimate);');
    expect(detail).toContain('const estimate = machineEstimateOf(estimateText, estimateCurrency);');
  });

  it('the detail page fills the box on "use this figure" and saves only on "Save", through the client', () => {
    const detail = fs.readFileSync(path.resolve(__dirname, '..', '..', 'screens/four-zone/ThingDetailScreen.tsx'), 'utf8');
    expect(detail).toContain('const reference = view ? machineReferenceOf(view) : null;');
    const use = detail.slice(detail.indexOf('testID="thing-detail-reference-use"') - 600, detail.indexOf('testID="thing-detail-reference-use"'));
    expect(use).toContain('setEstimateText(fill.text);');
    expect(use).not.toMatch(/setEstimate\(|saveEstimate|mutate/);
    expect(detail.match(/client\.setEstimate\(/g)).toHaveLength(1);
    expect(detail).toMatch(/onPress=\{\(\) => void saveEstimate\(view\.assetRef\)\}/);
  });
});

describe('the chat card (meta machine_compare)', () => {
  const card = (): MachineCompareCardV1 => {
    const result = serverCompare();
    return { kind: 'machine_compare', schemaVersion: 1, modelId: result.modelId, rows: result.rows.slice(0, 10), notes: result.notes };
  };
  const event = () => ({ type: 'meta', kind: 'machine_compare', machineCompare: card() });

  it('reads exactly the server’s event shape through the shared card decoder', () => {
    expect(readMachineCompareMeta(event(), true)).toEqual(card());
    expect(isMachineCompareMetaKind(event())).toBe(true);
    expect(isMachineCompareMetaKind({ type: 'meta', kind: 'risk_label' })).toBe(false);
  });

  it('refuses another shape, an extra key, a row the decoder refuses, and everything with the phone switch off', () => {
    expect(readMachineCompareMeta(event(), false)).toBeNull();
    expect(readMachineCompareMeta({ ...event(), requestId: 'r' }, true)).toBeNull();
    expect(readMachineCompareMeta({ ...event(), type: 'tool_result' }, true)).toBeNull();
    expect(readMachineCompareMeta({ type: 'meta', kind: 'machine_compare', machineCompare: { ...card(), sourceText: 'x' } }, true)).toBeNull();
    const rows = card().rows.map((row, i) => (i === 0 ? { ...row, openPath: 'https://evil.example/' } : row));
    expect(readMachineCompareMeta({ type: 'meta', kind: 'machine_compare', machineCompare: { ...card(), rows } }, true)).toBeNull();
    const many = { ...card(), rows: Array.from({ length: 11 }, () => card().rows[0]) };
    expect(readMachineCompareMeta({ type: 'meta', kind: 'machine_compare', machineCompare: many }, true)).toBeNull();
    for (const bad of [null, [], 'meta', 1]) expect(readMachineCompareMeta(bad, true)).toBeNull();
  });

  it('goes on this turn’s bubble only; not there yet means nothing changes', () => {
    const messages = [
      { id: 'a1', role: 'assistant' },
      { id: 'u2', role: 'user' },
      { id: 'a2', role: 'assistant' },
    ];
    const done = withMachineCompareCard(messages, 'a2', card());
    expect(done.attached).toBe(true);
    expect(done.messages[2]).toEqual({ id: 'a2', role: 'assistant', machineCompare: card() });
    expect(done.messages[0]).toBe(messages[0]);
    expect(withMachineCompareCard(messages, 'a3', card())).toEqual({ messages, attached: false });
    expect(withMachineCompareCard(messages, 'u2', card()).attached).toBe(false);
    expect(withMachineCompareCard(messages, null, card()).attached).toBe(false);
  });

  it('"open" only on rows with an offer and our own redirect', () => {
    const rows = card().rows;
    for (const row of rows) expect(machineCardRowOpens(row)).toBe(row.offerRef !== null && row.openPath === machineMarketOpenPathV1(row.offerRef));
    expect(rows.some((row) => row.lane === 'buy' && !machineCardRowOpens(row))).toBe(true);
    for (const copy of Object.values(MACHINE_COMPARE_CARD_COPY)) expect(copy.zh).not.toMatch(/[A-Za-z]/);
  });

  it('wiring: the stream hands the card meta on, the chat reads it per turn, draws it behind the switch, opens via the notice', () => {
    const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', '..', rel), 'utf8');
    // Switch off: the stream does not even hand the card meta on (today's behaviour exactly).
    expect(read('services/realtime.service.ts')).toMatch(/else if \(MACHINE_MARKET_MOBILE_ENABLED && isMachineCompareMetaKind\(meta\)\) callbacks\.onMeta\?\.\(/);
    const chat = read('screens/agent/AgentChatScreen.tsx');
    expect(chat.match(/handleMachineCompareMeta\(meta\);/g)).toHaveLength(2);
    expect(chat).toContain('const card = readMachineCompareMeta(meta);');
    // O-33: the cards under a message are drawn in chat/MessageCards.tsx, which the chat list renders.
    expect(chat).toContain('<MessageCards');
    expect(read('screens/agent/chat/MessageCards.tsx')).toMatch(/\{MACHINE_MARKET_MOBILE_ENABLED && item\.machineCompare \? \(/);
    const component = read('components/agent/MachineCompareCard.tsx');
    expect(component).not.toMatch(/Linking|fetch\(|apiFetch/);
    expect(component).toContain("openMachineOfferWithNotice(t, null, row.offerRef, 'chat')");
    expect(component).toMatch(/\{machineCardRowOpens\(row\) \? \(/);
  });
});

describe('screens and navigation (source guards; this jest has no React Native renderer)', () => {
  const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', '..', rel), 'utf8');
  const SCREENS = ['MachineMarketScreen', 'MachineOfferScreen'];

  it('the APK build sets the switch on staging previews only, and the release-film guard refuses it', () => {
    const workflow = fs.readFileSync(path.resolve(__dirname, '..', '..', '..', '.github', 'workflows', 'build-apk.yml'), 'utf8');
    expect(workflow).toContain("EXPO_PUBLIC_MACHINE_MARKET_ENABLED: ${{ startsWith(github.ref_name, 'build/mobile-four-zone-staging-') && '1' || '' }}");
    expect(workflow.match(/^\s+EXPO_PUBLIC_MACHINE_MARKET_ENABLED:/gm)).toHaveLength(1);
    expect(/for v in [A-Z0-9_ ]*\bMACHINE_MARKET_ENABLED\b[A-Z0-9_ ]*; do/.test(workflow)).toBe(true);
  });

  it('the two screens are registered only inside the switch in the Me stack, once each', () => {
    const stack = read('navigation/MeStackNavigator.tsx');
    const gate = stack.indexOf('{MACHINE_MARKET_MOBILE_ENABLED ? (');
    const end = stack.indexOf(') : null}', gate);
    expect(gate).toBeGreaterThan(0);
    for (const name of ['MachineMarket', 'MachineOffer']) {
      const at = stack.indexOf(`name="${name}"`);
      expect([name, at > gate && at < end]).toEqual([name, true]);
      expect(stack.split(`name="${name}"`).length - 1).toBe(1);
    }
    expect(stack).toContain("import { MACHINE_MARKET_COPY, MACHINE_MARKET_MOBILE_ENABLED } from '../services/machineMarket';");
  });

  it('"My things" draws its one extra row only from the entry, which is null with the switch off', () => {
    const things = read('screens/four-zone/MyThingsScreen.tsx');
    expect(things).toContain('const marketEntry = myThingsMachineMarketEntry();');
    const gate = things.indexOf('{marketEntry ? (');
    const row = things.indexOf('testID="my-things-machine-market"');
    expect(gate).toBeGreaterThan(0);
    expect(row).toBeGreaterThan(gate);
    expect(row).toBeLessThan(things.indexOf(') : null}', gate));
    expect(things).not.toMatch(/MACHINE_MARKET_MOBILE_ENABLED|EXPO_PUBLIC_MACHINE_MARKET_ENABLED|mobileMachineMarketClient/);
  });

  it('the service has no React Native or Expo import; the screens talk to the server only through the client', () => {
    expect(read('services/machineMarket.ts')).not.toMatch(/from 'react-native'|from 'expo-/);
    for (const name of SCREENS) {
      const source = read(`screens/four-zone/${name}.tsx`);
      expect([name, /(^|[^A-Za-z])fetch\(|transport\.request|apiFetch|axios/m.test(source)]).toEqual([name, false]);
      expect([name, /mobileMachineMarketClient\(\)/.test(source)]).toEqual([name, true]);
    }
  });

  it('D24: nothing on the phone reads devices or anyone’s things for the market; "mine" rows only come from the compare answer', () => {
    for (const rel of ['services/machineMarket.ts', 'services/machineMarketRuntime.ts', ...SCREENS.map((name) => `screens/four-zone/${name}.tsx`)]) {
      const source = read(rel);
      expect([rel, /device-mesh|device-market|deviceMesh|devicePassports|listForOwner|ownerId|deviceId/.test(source)]).toEqual([rel, false]);
    }
  });

  it('"open" goes only through the leaving notice to our redirect; the screens never open a link themselves', () => {
    for (const name of SCREENS) {
      const source = read(`screens/four-zone/${name}.tsx`);
      expect([name, /Linking/.test(source)]).toEqual([name, false]);
      expect([name, /openMachineOfferWithNotice\(t, /.test(source)]).toEqual([name, true]);
    }
    const runtime = read('services/machineMarketRuntime.ts');
    // The link is opened only from the notice's "go" button, and it is our redirect built from the reference.
    expect(runtime).toMatch(/const url = mobileMachineMarketOpenUrl\(offerRef, channel\);\s*if \(!url\) return;/);
    expect(runtime).toMatch(/\{ text: t\(notice\.go\), onPress: \(\) => void Linking\.openURL\(url\)/);
    expect(runtime.split('Linking.openURL').length - 1).toBe(1);
  });
});
