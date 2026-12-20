import { EventEmitter } from 'node:events'
import { readdirSync, writeFileSync } from 'node:fs'
import { createServer as createTcpServer, type AddressInfo } from 'node:net'
import { join } from 'node:path'

import type { FastifyInstance } from 'fastify'
import { afterAll, beforeAll, describe, expect, it, onTestFailed } from 'vitest'

import { isAlive, writeState, type AppRecord } from '../../scripts/lifecycle.ts'
import {
  BenchmarkError, expectedDifference, findManagedApi, pageNumber, readSnapshot, responseDifference, runBenchmark, SCENARIOS, scenarioPath, statistics,
  type Expected, type ManagedApi, type Scenario,
} from '../../scripts/perf-api.ts'
import { listenersOnPort, processMemory } from '../../scripts/process-probe.ts'
import { seedDatabase, type Protection } from '../../scripts/trade-data.ts'
import { loadConfig } from '../../src/config.ts'
import { createServer } from '../../src/server.ts'
import { isolatedEnv, runNode, startNode, stopChild, stopChildWithin } from '../support/child-process.ts'
import { createTempDir, removeTempDir } from '../support/temp-dir.ts'

/**
 * perf:api: what it measures and checks, on a real API in this process, and what it refuses.
 * No latency is asserted: the numbers depend on the machine.
 */

let dir = ''
let protection: Protection = { developmentDatabase: '', protectedFolder: '', runDir: '' }
let database = ''
let server: FastifyInstance | undefined
let api: ManagedApi = { databasePath: '', url: new URL('http://127.0.0.1'), pid: 0 }

beforeAll(async () => {
  dir = createTempDir()
  protection = { developmentDatabase: join(dir, 'data', 'trade-blotter.db'), protectedFolder: join(dir, 'data'), runDir: join(dir, 'run') }
  database = join(dir, 'perf.db')
  await seedDatabase({ path: database, count: 300, protection })
  server = await createServer(loadConfig({ DATABASE_PATH: database }), { logger: false })
  await server.listen({ host: '127.0.0.1', port: 0 })
  const { port } = server.server.address() as AddressInfo
  api = { databasePath: database, url: new URL(`http://127.0.0.1:${String(port)}`), pid: process.pid }
}, 60_000)

afterAll(async () => {
  await server?.close()
  removeTempDir(dir)
})

describe('perf:api: statistics', () => {
  it('gives the minimum, median, nearest-rank p95, maximum and mean', () => {
    expect(statistics([5, 1, 3])).toEqual({ min: 1, median: 3, p95: 5, max: 5, mean: 3 })
    expect(statistics([4, 1, 3, 2]).median).toBe(2.5)
    // Nearest rank: with 10 samples the 10th (the maximum), with 20 the 19th.
    expect(statistics([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]).p95).toBe(10)
    expect(statistics(Array.from({ length: 20 }, (_, index) => index + 1)).p95).toBe(19)
    expect(statistics([7])).toEqual({ min: 7, median: 7, p95: 7, max: 7, mean: 7 })
    expect(() => statistics([])).toThrow(RangeError)
  })
})

describe('perf:api: scenarios', () => {
  it('cover every search, filter and sort of GET /trades, and positions, with the offsets encoded', () => {
    const paths = SCENARIOS.filter((scenario) => scenario.kind !== 'page').map((scenario) => scenarioPath(scenario))

    expect(paths).toHaveLength(29)
    expect(new Set(paths).size).toBe(29)
    expect(paths[0]).toBe('/trades')
    expect(paths).toContain('/trades?symbol=ms')
    expect(paths).toContain('/trades?side=Buy')
    expect(paths).toContain('/trades?side=Sell')
    expect(paths).toContain('/trades?executedFrom=2026-01-01T00%3A00%3A00.000-05%3A00&executedTo=2026-06-30T23%3A59%3A59.999-04%3A00')
    for (const field of ['executedAt', 'symbol', 'quantity', 'price', 'side', 'status', 'notional', 'createdAt', 'updatedAt', 'bookingSequence', 'id']) {
      for (const direction of ['asc', 'desc']) expect(paths).toContain(`/trades?sortBy=${field}&sortDirection=${direction}`)
    }
    expect(paths.at(-1)).toBe('/positions')
  })

  it('cover GET /trades/page: first, middle and last pages of every sort, both page sizes, the filters, deep filtered pages and the edges', () => {
    const pages = SCENARIOS.filter((scenario) => scenario.kind === 'page')
    const paths = pages.map((scenario) => scenarioPath(scenario, 25_000))

    expect(pages).toHaveLength(89)
    expect(new Set(pages.map((scenario) => scenario.name)).size).toBe(89)
    for (const field of ['executedAt', 'symbol', 'quantity', 'price', 'side', 'status', 'notional', 'createdAt', 'updatedAt', 'bookingSequence', 'id']) {
      for (const direction of ['asc', 'desc']) {
        const query = field === 'executedAt' && direction === 'desc' ? '' : `sortBy=${field}&sortDirection=${direction}&`
        for (const page of [1, 250, 500]) expect(paths).toContain(`/trades/page?${query}page=${String(page)}&pageSize=50`)
      }
    }
    expect(paths).toContain('/trades/page?page=501&pageSize=50')
    for (const page of [1, 125, 250]) expect(paths).toContain(`/trades/page?page=${String(page)}&pageSize=100`)
    expect(paths).toContain('/trades/page?symbol=ms&sortBy=price&sortDirection=asc&page=250&pageSize=50')
    expect(paths).toContain('/trades/page?symbol=zzzz&page=1&pageSize=50')
    expect(SCENARIOS.at(-1)?.kind).toBe('positions')
  })

  it('numbers the first, middle and last page, and the page past the last, from the matches', () => {
    expect([pageNumber('first', 25_000, 50), pageNumber('middle', 25_000, 50), pageNumber('last', 25_000, 50), pageNumber('past the last', 25_000, 50)])
      .toEqual([1, 250, 500, 501])
    expect([pageNumber('middle', 101, 50), pageNumber('last', 101, 50)]).toEqual([2, 3])
    expect([pageNumber('first', 0, 50), pageNumber('middle', 0, 50), pageNumber('last', 0, 50), pageNumber('past the last', 0, 50)]).toEqual([1, 1, 1, 1])
  })
})

describe('perf:api: checking a response', () => {
  it('compares decimals by their exact JSON text, digits a JavaScript number would lose included', () => {
    const expected = [{ id: 'a', bookingSequence: 7, quantity: '0.12345678901234567890123', price: '100' }]

    expect(responseDifference('[{"id":"a","bookingSequence":7,"quantity":0.12345678901234567890123,"price":100}]', expected)).toBeUndefined()
    expect(responseDifference('[{"id":"a","bookingSequence":7,"quantity":0.12345678901234567890124,"price":100}]', expected))
      .toBe('row 1: quantity is "0.12345678901234567890124", expected "0.12345678901234567890123"')
    expect(responseDifference('[{"id":"a","bookingSequence":7,"quantity":0.12345678901234567890123,"price":100.0}]', expected))
      .toBe('row 1: price is "100.0", expected "100"')
    expect(responseDifference('[{"id":"a","bookingSequence":8,"quantity":0.12345678901234567890123,"price":100}]', expected)).toMatch(/bookingSequence is 8/)
    expect(responseDifference('[]', expected)).toBe('0 rows, expected 1')
    expect(responseDifference('{}', expected)).toBe('the body is not a JSON array')
    expect(responseDifference('[', expected)).toBe('the body is not JSON')
  })
})

describe('perf:api: checking a page', () => {
  const expected: Expected = {
    rows: [{ id: 'a', quantity: '0.12345678901234567890123' }], matched: 3, page: { page: 2, pageSize: 1, totalCount: 3, totalPages: 3 },
  }

  it('checks the numbers, then the items, decimals by their exact text', () => {
    expect(expectedDifference('{"items":[{"id":"a","quantity":0.12345678901234567890123}],"page":2,"pageSize":1,"totalCount":3,"totalPages":3}', expected)).toBeUndefined()
    expect(expectedDifference('{"items":[{"id":"a","quantity":0.12345678901234567890124}],"page":2,"pageSize":1,"totalCount":3,"totalPages":3}', expected))
      .toBe('row 1: quantity is "0.12345678901234567890124", expected "0.12345678901234567890123"')
    expect(expectedDifference('{"items":[{"id":"a","quantity":0.12345678901234567890123}],"page":2,"pageSize":1,"totalCount":4,"totalPages":4}', expected))
      .toBe('totalCount is 4, expected 3')
    expect(expectedDifference('{"items":[],"page":2,"pageSize":1,"totalCount":3,"totalPages":3}', expected)).toBe('0 rows, expected 1')
    expect(expectedDifference('[]', expected)).toBe('the body is not a JSON object')
  })
})

describe('perf:api: measuring', () => {
  it('measures every scenario on the real API, checks each response against the database, and leaves the trades as they were', async () => {
    const before = await readSnapshot(database)
    const result = await runBenchmark(api, { warmup: 1, iterations: 2, memory: false })
    const matched = Object.fromEntries(result.scenarios.map((s) => [s.name, s.matchedRows]))

    expect(result.datasetTrades).toBe(300)
    expect(result.datasetUnchanged).toBe(true)
    expect(result.datasetFingerprint).toBe(before.fingerprint)
    expect((await readSnapshot(database)).fingerprint).toBe(before.fingerprint)
    expect(result.scenarios).toHaveLength(SCENARIOS.length)
    for (const scenario of result.scenarios) {
      if (scenario.name !== 'Page: search matching nothing, first page of 50') expect(scenario.matchedRows, scenario.name).toBeGreaterThan(0)
      expect(scenario.returnedRows, scenario.name).toBeLessThanOrEqual(scenario.endpoint === 'GET /trades/page' ? 100 : scenario.matchedRows)
      expect(scenario.responseBytes, scenario.name).toBeGreaterThan(0)
      expect([scenario.warmupIterations, scenario.measuredIterations]).toEqual([1, 2])
      expect(scenario.latencyMs.min).toBeLessThanOrEqual(scenario.latencyMs.max)
      expect(scenario.headersMs.median).toBeLessThanOrEqual(scenario.latencyMs.max)
      expect(scenario.serverMemoryAfter).toBeUndefined()
    }
    expect(matched['All trades (default order)']).toBe(300)
    expect((matched['Side Buy'] ?? 0) + (matched['Side Sell'] ?? 0)).toBe(300)
    expect(matched['Symbol search "ms"']).toBe(before.trades.filter((t) => ['MS', 'MSFT', 'MSTR'].includes(t.symbol)).length)
    expect(matched['"ms" + Sell + 2025-07-01 to 2026-06-30']).toBeLessThan(matched['Symbol search "ms"'] ?? 0)
    const returned = Object.fromEntries(result.scenarios.map((s) => [s.name, s.returnedRows]))
    // 300 trades at 50 a page: six pages, the last one full; nothing past it.
    expect([returned['Page: default order, first page of 50'], returned['Page: default order, last page of 50'], returned['Page: default order, past the last page of 50']])
      .toEqual([50, 50, 0])
    expect(result.scenarios.find((s) => s.name === 'Page: default order, middle page of 50')?.path).toBe('/trades/page?page=3&pageSize=50')
    expect(returned['Page: price asc, last page of 100']).toBe(100)
    expect(returned['Page: search matching nothing, first page of 50']).toBe(0)
  }, 120_000)

  it('refuses an API that serves other trades than the selected database holds', async () => {
    const other = join(dir, 'other.db')
    await seedDatabase({ path: other, count: 50, seed: 'other', protection })

    await expect(runBenchmark({ ...api, databasePath: other }, { warmup: 0, iterations: 1, memory: false }))
      .rejects.toThrow(/does not serve the trades in .*other\.db \(300 rows, expected 50\)\. Nothing was measured/)
  }, 30_000)

  it('stops, recording nothing, when a response is not the expected one', async () => {
    const wrong: Scenario = { kind: 'trades', name: 'Wrong expectation', query: { side: 'Buy' }, matches: (t) => t.side === 'Sell', sort: { field: 'executedAt', direction: 'desc' } }
    const recorded: string[] = []

    await expect(runBenchmark(api, { warmup: 0, iterations: 1, memory: false, scenarios: [SCENARIOS[1] as Scenario, wrong], onScenario: (s) => { recorded.push(s.name) } }))
      .rejects.toThrow(BenchmarkError)
    expect(recorded).toEqual(['Symbol search "ms"'])
  })

  it('stops when the trades change while it runs, rather than measure other data', async () => {
    // A trade booked and executed: an Executed trade the benchmark's dataset check counts.
    const booking = async (): Promise<void> => {
      const booked = await server?.inject({ method: 'POST', url: '/trades', payload: { symbol: 'PERFTEST', side: 'Buy', quantity: '1', price: '1' } })
      const id = booked?.json<{ id?: string }>().id
      if (id !== undefined) await server?.inject({ method: 'POST', url: `/trades/${id}/execution` })
    }

    await expect(runBenchmark(api, { warmup: 1, iterations: 1, memory: false, scenarios: SCENARIOS.slice(0, 2), onScenario: () => { void booking() } }))
      .rejects.toThrow(/Symbol search "ms"|changed during the benchmark/)
    // Later tests in this file must not depend on the extra trade; none does.
  })
})

describe('perf:api: which API it measures', () => {
  const record = (overrides: Partial<AppRecord>): AppRecord => ({
    name: 'api', label: 'API', pid: 1, token: '00000000-0000-4000-8000-000000000000', host: '127.0.0.1', port: 1, url: 'http://127.0.0.1:1', log: join(dir, 'api.log'), ...overrides,
  })
  const recordState = (app: AppRecord, databasePath = database): void => {
    writeState(protection.runDir, { version: 1, startedAt: new Date().toISOString(), phase: 'ready', databasePath, apps: [app] })
  }
  const find = (apiUrl?: string): ManagedApi => findManagedApi({ databasePath: database, protection, ...(apiUrl === undefined ? {} : { apiUrl }) })

  /** A live process holding a token, as app:start starts it; listening on a port when asked. */
  const tokenProcess = async (token: string, listen: boolean): Promise<{ pid: number; port: number; stop: () => Promise<void> }> => {
    const script = listen
      ? "const s = require('node:net').createServer().listen(0, '127.0.0.1', () => console.log(s.address().port))"
      : "setInterval(() => {}, 1000); console.log(0)"
    const child = startNode(['-e', script, token], isolatedEnv({ DATABASE_PATH: database }))
    const port = await new Promise<number>((resolve) => { child.stdout?.once('data', (data: Buffer) => { resolve(Number(String(data).trim())) }) })
    return { pid: child.pid ?? 0, port, stop: () => stopChild(child) }
  }

  it('needs a database that is not the development database and exists', () => {
    expect(() => findManagedApi({ databasePath: undefined, protection })).toThrow('Name the database with --database <path>.')
    expect(() => findManagedApi({ databasePath: protection.developmentDatabase, protection })).toThrow(/is the development database/)
    expect(() => findManagedApi({ databasePath: join(protection.protectedFolder, 'backup.db'), protection })).toThrow(/holds the development database and its backups/)
    expect(() => findManagedApi({ databasePath: join(dir, 'missing.db'), protection })).toThrow(/does not exist/)
  })

  it('refuses when nothing was started, or the API was started on another database', () => {
    expect(() => find()).toThrow(/No application started with app:start is recorded/)
    const other = join(dir, 'other-db.db')
    writeFileSync(other, '')
    recordState(record({}), other)
    expect(() => find()).toThrow(/uses .*other-db\.db, not .*perf\.db\. Nothing was measured/)
  })

  it('refuses an API process that has exited, and a process id now used by another program', async () => {
    const exited = await tokenProcess('11111111-1111-4111-8111-111111111111', false)
    await exited.stop()
    recordState(record({ pid: exited.pid }))
    expect(() => find()).toThrow(/is not running\. Nothing was measured/)

    const stranger = await tokenProcess('not-the-recorded-token', false)
    try {
      recordState(record({ pid: stranger.pid }))
      expect(() => find()).toThrow(/its process id now belongs to another program/)
    } finally {
      await stranger.stop()
    }
  }, 30_000)

  it('measures the recorded API only when its own process is the one listening on its port', async () => {
    const token = '22222222-2222-4222-8222-222222222222'
    const listening = await tokenProcess(token, true)
    const idle = await tokenProcess('33333333-3333-4333-8333-333333333333', false)
    // A port this test process listens on, standing in for another program on the API's port.
    const impostor = createTcpServer()
    await new Promise<void>((resolve) => impostor.listen(0, '127.0.0.1', resolve))
    const impostorPort = (impostor.address() as AddressInfo).port
    try {
      const url = `http://127.0.0.1:${String(listening.port)}`
      recordState(record({ pid: listening.pid, token, port: listening.port, url }))
      expect(find()).toEqual({ databasePath: database, url: new URL(url), pid: listening.pid })
      expect(find(`http://localhost:${String(listening.port)}`).url.port).toBe(String(listening.port))
      expect(() => find('http://127.0.0.1:1')).toThrow(/is not the API started with app:start/)
      expect(() => find(`${url}/trades`)).toThrow(/must be only the API's http address/)

      recordState(record({ pid: idle.pid, token: '33333333-3333-4333-8333-333333333333', port: impostorPort, url: `http://127.0.0.1:${String(impostorPort)}` }))
      expect(() => find()).toThrow(/Another process also listens on port/)
    } finally {
      await Promise.all([listening.stop(), idle.stop(), new Promise((resolve) => impostor.close(resolve))])
    }
  }, 60_000)
})

/** The child the bounded stop takes, named through the helper so this file imports no process API itself. */
type StoppableChild = Parameters<typeof stopChildWithin>[0]

describe('perf:api: process probes', () => {
  /** A TCP listener on 127.0.0.1 held by this process, on a port the system picks. */
  async function listening<T>(use: (port: number) => Promise<T> | T): Promise<T> {
    const listener = createTcpServer()
    await new Promise<void>((resolve) => listener.listen(0, '127.0.0.1', resolve))
    const { port } = listener.address() as AddressInfo
    try {
      return await use(port)
    } finally {
      await new Promise((resolve) => listener.close(resolve))
    }
  }

  // Its own timeout: on Windows each probe runs netstat twice (TCP and TCPv6), six launches in all,
  // plus a Node child. Alone it takes 0.35-0.5 s; in 14 full-suite runs on Windows it took 0.5-3.6 s,
  // and 6.2 s in one that failed at Vitest's default 5 s. 20 s is about three times the worst seen.
  // The child's stop has its own 5 s deadline, and each step reports its time if the test fails.
  it('tell this process from a real other process, and see the port freed', async () => {
    const started = performance.now()
    const steps: string[] = []
    const step = <T>(name: string, work: () => T): T => {
      const from = performance.now()
      try {
        return work()
      } finally {
        steps.push(`${name}: ${(performance.now() - from).toFixed(0)} ms`)
      }
    }
    onTestFailed(() => {
      console.error(`Process-probe test steps (${(performance.now() - started).toFixed(0)} ms in all):\n  ${steps.join('\n  ')}`)
    })
    const port = await listening(async (open) => {
      expect(step('probe for this process', () => listenersOnPort(open, process.pid))).toBe('only')
      // Another process that exists: a child that only waits. It holds no socket on the port.
      const other = step('start the child', () => startNode(['-e', 'setInterval(() => {}, 1000)'], isolatedEnv({ DATABASE_PATH: join(dir, 'probe.db') })))
      try {
        expect(other.pid).toBeDefined()
        steps.push(`child: pid ${String(other.pid)}`)
        expect(step('probe for the child', () => listenersOnPort(open, other.pid ?? 0))).toBe('others')
      } finally {
        const from = performance.now()
        await stopChildWithin(other, 5_000)
        steps.push(`stop the child: ${(performance.now() - from).toFixed(0)} ms (exit code ${String(other.exitCode)}, signal ${String(other.signalCode)})`)
      }
      return open
    })
    expect(step('probe after the listener closed', () => listenersOnPort(port, process.pid))).toBe('none')
  }, 20_000)

  it('the bounded stop rejects, naming the process, when a child is still running at the deadline, and never reports it stopped', async () => {
    // Told to stop, it never exits: kill() is recorded and ignored.
    const kills: unknown[] = []
    const stubborn = Object.assign(new EventEmitter(), { pid: 999_999_999, exitCode: null, signalCode: null, kill: (signal?: unknown) => kills.push(signal) })
    let settled = false

    const stopping = stopChildWithin(stubborn as unknown as StoppableChild, 50).finally(() => { settled = true })

    await expect(stopping).rejects.toThrow(/Child process 999999999 was told to stop but was still running after 50 ms/)
    expect(settled).toBe(true)
    expect(kills).toHaveLength(1)
    expect(stubborn.listenerCount('exit')).toBe(0)
    // One that exits in time resolves.
    const prompt = Object.assign(new EventEmitter(), { pid: 1, exitCode: null, signalCode: null, kill: () => setImmediate(() => prompt.emit('exit', 0, null)) })
    await expect(stopChildWithin(prompt as unknown as StoppableChild, 1_000)).resolves.toBeUndefined()
  })

  it('never takes an id that no process has for the listener: one that has just exited', async () => {
    const { pid } = runNode(['-e', ''], isolatedEnv({ DATABASE_PATH: join(dir, 'probe.db') }))
    expect(pid).toBeDefined()
    expect(isAlive(pid ?? 0)).toBe(false)

    await listening((port) => {
      expect(listenersOnPort(port, pid ?? 0)).toBe('others')
    })
  })

  // Linux gives threads ids from the same range as processes, and /proc/<thread id>/fd shows the
  // whole process's sockets. A thread is not the process: the listener belongs to its process.
  it.runIf(process.platform === 'linux')('does not take a thread of the listening process for the process', async () => {
    const threads = readdirSync('/proc/self/task').map(Number).filter((id) => id !== process.pid)
    expect(threads.length).toBeGreaterThan(0)

    await listening((port) => {
      for (const thread of threads) expect(listenersOnPort(port, thread), `thread ${String(thread)}`).toBe('others')
      expect(listenersOnPort(port, process.pid)).toBe('only')
    })
  })

  it('report how much memory a process holds', () => {
    const memory = processMemory(process.pid)
    expect(memory?.residentBytes).toBeGreaterThan(10 * 2 ** 20)
    if (process.platform !== 'darwin') expect(memory?.peakResidentBytes).toBeGreaterThanOrEqual(memory?.residentBytes ?? 0)
  })
})
