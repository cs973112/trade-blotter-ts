import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  detectPlatformFeatures, isSupportedNodeVersion, NODE_ENGINES, NVMRC_NODE_VERSION, platformProblems,
  runtimeProblems, SUPPORTED_NODE_VERSIONS, unsupportedPlatformMessage,
} from '../../src/platform.ts'
import { isolatedEnv, REPOSITORY_ROOT, runNode } from '../support/child-process.ts'
import { createTempDir, removeTempDir } from '../support/temp-dir.ts'

describe('platform: startup guard', () => {
  it('detects every required feature on the current runtime', () => {
    expect(detectPlatformFeatures()).toEqual({ sqlite: true, rawJson: true, jsonSourceText: true })
  })

  it('names each missing feature and the supported Node versions', () => {
    const problems = platformProblems({ sqlite: false, rawJson: false, jsonSourceText: false })

    expect(problems).toEqual([
      'The built-in node:sqlite module is not available.',
      'JSON.rawJSON is not available.',
      'JSON.parse does not expose number source text.',
    ])
    expect(unsupportedPlatformMessage(problems)).toMatch(/Use Node\.js 22\.13\.0 or later, below 23\.$/)
  })

  it('reports no problems when everything is available', () => {
    expect(platformProblems({ sqlite: true, rawJson: true, jsonSourceText: true })).toEqual([])
  })

  it('accepts the current runtime, including its Node.js version', () => {
    expect(isSupportedNodeVersion(process.version)).toBe(true)
    expect(runtimeProblems()).toEqual([])
  })

  it('refuses a Node.js version outside the 22.13 to 23 range even when the features exist', () => {
    const features = { sqlite: true, rawJson: true, jsonSourceText: true }
    expect(runtimeProblems('v24.15.0', features)[0]).toMatch(/outside the supported range >=22\.13\.0 <23/)
    expect(runtimeProblems('v22.12.0', features)[0]).toMatch(/outside the supported range >=22\.13\.0 <23/)
    expect(runtimeProblems('v22.13.0', features)).toEqual([])
    expect(runtimeProblems('v22.23.1', features)).toEqual([])
  })
})

describe('platform: declared Node version', () => {
  interface Manifest { readonly engines?: { readonly node?: string } }
  const read = (path: string): string => readFileSync(join(REPOSITORY_ROOT, path), 'utf8')
  const nodeRange = (path: string): string | undefined => (JSON.parse(read(path)) as Manifest).engines?.node

  it('is the same in every package.json, the lockfile, .nvmrc and the startup message', () => {
    const lock = JSON.parse(read('package-lock.json')) as { packages: Record<string, Manifest | undefined> }
    const declared = {
      root: nodeRange('package.json'),
      server: nodeRange('server/package.json'),
      client: nodeRange('client/package.json'),
      lockRoot: lock.packages['']?.engines?.node,
      lockServer: lock.packages['server']?.engines?.node,
      lockClient: lock.packages['client']?.engines?.node,
      nvmrc: read('.nvmrc').trim(),
    }
    expect(declared).toEqual({
      root: NODE_ENGINES,
      server: NODE_ENGINES,
      client: NODE_ENGINES,
      lockRoot: NODE_ENGINES,
      lockServer: NODE_ENGINES,
      lockClient: NODE_ENGINES,
      nvmrc: NVMRC_NODE_VERSION,
    })
    expect(SUPPORTED_NODE_VERSIONS).toEqual(['22.21.0', '22.23.5'])
    expect(NODE_ENGINES).toBe('>=22.13.0 <23')
  })
})

describe('platform: the npm runtime gate', () => {
  it('lets a supported runtime through, and every project tool npm starts loads it first', () => {
    const dir = createTempDir()
    try {
      const gate = runNode(['scripts/require-runtime.ts'], isolatedEnv({ DATABASE_PATH: join(dir, 'unused.db') }))
      expect(gate.status, gate.stderr).toBe(0)

      const scripts = (JSON.parse(readFileSync(join(REPOSITORY_ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> }).scripts
      for (const [name, command] of Object.entries(scripts)) {
        if (name === 'verify' || name === 'typecheck' || name === 'build' || name === 'test') continue
        expect(command, name).toContain('require-runtime.ts')
      }
      for (const workspace of ['server/package.json', 'client/package.json']) {
        const workspaceScripts = (JSON.parse(readFileSync(join(REPOSITORY_ROOT, workspace), 'utf8')) as { scripts: Record<string, string> }).scripts
        for (const [name, command] of Object.entries(workspaceScripts)) {
          if (name === 'start') continue
          expect(command, `${workspace} ${name}`).toContain('require-runtime.ts')
        }
      }
    } finally {
      removeTempDir(dir)
    }
  })

  it('refuses a missing runtime feature before a reviewer step is loaded', () => {
    const dir = createTempDir()
    try {
      const result = runNode(
        ['--import', 'data:text/javascript,delete JSON.rawJSON', '--import', './scripts/require-runtime.ts', 'scripts/review.ts', '99'],
        isolatedEnv({ DATABASE_PATH: join(dir, 'unused.db') }),
      )
      expect(result.status).toBe(1)
      expect(result.stderr).toContain('JSON.rawJSON is not available.')
      expect(result.stderr).not.toContain('Usage: node scripts/review.ts')
    } finally {
      removeTempDir(dir)
    }
  })

  it('refuses a missing runtime feature before a CLI tool is loaded, even without --import', () => {
    const dir = createTempDir()
    try {
      const env = isolatedEnv({ DATABASE_PATH: join(dir, 'unused.db') })
      const missing = ['--import', 'data:text/javascript,delete JSON.rawJSON']
      for (const args of [
        [...missing, 'scripts/review.ts', '99'],
        [...missing, 'scripts/trade-data.ts', 'seed'],
        [...missing, 'scripts/docs-check.ts'],
        [...missing, 'scripts/app.ts', 'status'],
        [...missing, 'scripts/check-all.ts'],
      ]) {
        const result = runNode(args, env, 15_000)
        expect(result.status, args.join(' ')).toBe(1)
        expect(result.stderr, args.join(' ')).toContain('JSON.rawJSON is not available.')
        expect(result.stderr, args.join(' ')).not.toContain('Usage:')
        expect(result.stderr, args.join(' ')).not.toContain('node:sqlite')
      }
    } finally {
      removeTempDir(dir)
    }
  }, 30_000)
})
