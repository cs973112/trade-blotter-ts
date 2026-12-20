/**
 * Runtime capabilities the server depends on. Checked once at startup, before any module that
 * imports node:sqlite is loaded, so an unsupported Node version fails with a clear message
 * instead of a module resolution error or, worse, silent decimal precision loss.
 */
export interface PlatformFeatures {
  /** The built-in node:sqlite module (unflagged from Node 22.13). */
  readonly sqlite: boolean
  /** JSON.rawJSON, used to write decimals as exact JSON numbers. */
  readonly rawJson: boolean
  /** The JSON.parse reviver's context.source, used to read decimals from their exact text. */
  readonly jsonSourceText: boolean
}

/** One Node.js release the project has verified, with the npm and SQLite it bundles. */
export interface SupportedRuntime {
  readonly node: string
  readonly npm: string
  readonly sqlite: string
}

/**
 * The Node.js releases the workflow has been verified on: 22.21.0 (the original baseline) and
 * 22.23.5. Support itself is the range in NODE_ENGINES; these two stay the recorded verified
 * runtimes. Every `engines` field holds NODE_ENGINES; `.nvmrc` holds the first verified version.
 */
export const SUPPORTED_RUNTIMES: readonly SupportedRuntime[] = [
  { node: '22.21.0', npm: '10.9.4', sqlite: '3.50.4' },
  { node: '22.23.5', npm: '10.9.9', sqlite: '3.54.1' },
]

/** The verified Node.js versions, in the same order as SUPPORTED_RUNTIMES. */
export const SUPPORTED_NODE_VERSIONS: readonly string[] = SUPPORTED_RUNTIMES.map((runtime) => runtime.node)

/** Lowest supported Node.js 22 release: `node:sqlite` is unflagged from 22.13. */
export const MIN_NODE_VERSION = '22.13.0'

/** The `engines.node` value: Node.js 22 from 22.13.0 up to, but not including, 23. */
export const NODE_ENGINES = `>=${MIN_NODE_VERSION} <23`

/** The version `.nvmrc` names: the original verified release. */
export const NVMRC_NODE_VERSION = SUPPORTED_RUNTIMES[0]?.node ?? '22.21.0'

export interface NodeVersionVerdict {
  readonly status: 'PASS' | 'FAIL'
  readonly detail?: string
}

/** "22.13.0 or later, below 23", for messages. */
export const supportedNodeVersionsText = (): string => `${MIN_NODE_VERSION} or later, below 23`

export function runtimeFor(nodeVersion: string): SupportedRuntime | undefined {
  const bare = nodeVersion.startsWith('v') ? nodeVersion.slice(1) : nodeVersion
  return SUPPORTED_RUNTIMES.find((runtime) => runtime.node === bare)
}

interface NodeRelease {
  readonly major: number
  readonly minor: number
  readonly patch: number
}

/** A plain `vMAJOR.MINOR.PATCH` release, as `process.version` reports it. */
export function parseNodeRelease(version: string): NodeRelease | undefined {
  const match = /^v(\d+)\.(\d+)\.(\d+)$/.exec(version)
  if (match === null) return undefined
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) }
}

const MIN_NODE_RELEASE = parseNodeRelease(`v${MIN_NODE_VERSION}`)

function atLeast(version: NodeRelease, minimum: NodeRelease): boolean {
  if (version.major !== minimum.major) return version.major > minimum.major
  if (version.minor !== minimum.minor) return version.minor > minimum.minor
  return version.patch >= minimum.patch
}

/** True for a Node.js 22 release from 22.13.0 up to, but not including, 23. */
export function isSupportedNodeVersion(version: string): boolean {
  const release = parseNodeRelease(version)
  const minimum = MIN_NODE_RELEASE
  return release !== undefined && minimum !== undefined && release.major === 22 && atLeast(release, minimum)
}

/**
 * The runtime policy every command applies: PASS on a Node.js 22 release in `>=22.13.0 <23`;
 * FAIL on every other version, newer or older, of any major, and on a version that is not a
 * plain release (such as a nightly).
 */
export function nodeVersionVerdict(version: string): NodeVersionVerdict {
  const use = `Use Node.js ${supportedNodeVersionsText()} (see .nvmrc for the default).`
  if (isSupportedNodeVersion(version)) return { status: 'PASS' }
  if (!/^v\d+\.\d+\.\d+$/.test(version)) return { status: 'FAIL', detail: `Not a Node.js release version. ${use}` }
  return { status: 'FAIL', detail: `Node.js ${version} is outside the supported range ${NODE_ENGINES}. ${use}` }
}

export function detectPlatformFeatures(): PlatformFeatures {
  // Typed as always present, but undefined on Node versions without the module.
  const sqlite: unknown = process.getBuiltinModule('node:sqlite')
  return {
    sqlite: sqlite !== undefined,
    rawJson: typeof (Reflect.get(JSON, 'rawJSON') as unknown) === 'function',
    jsonSourceText: readsJsonSourceText(),
  }
}

/** One sentence per missing capability; empty when the runtime has every required feature. */
export function platformProblems(features: PlatformFeatures): string[] {
  const problems: string[] = []
  if (!features.sqlite) problems.push('The built-in node:sqlite module is not available.')
  if (!features.rawJson) problems.push('JSON.rawJSON is not available.')
  if (!features.jsonSourceText) problems.push('JSON.parse does not expose number source text.')
  return problems
}

/** Version-range and feature problems for this process; empty when the runtime is supported. */
export function runtimeProblems(version: string = process.version, features: PlatformFeatures = detectPlatformFeatures()): string[] {
  const verdict = nodeVersionVerdict(version)
  const problems = platformProblems(features)
  if (verdict.status === 'FAIL' && verdict.detail !== undefined) problems.unshift(verdict.detail)
  return problems
}

export function unsupportedPlatformMessage(problems: readonly string[]): string {
  return [
    `Trade Blotter cannot start on Node.js ${process.version}.`,
    ...problems.map((problem) => `  - ${problem}`),
    `Use Node.js ${supportedNodeVersionsText()}.`,
  ].join('\n')
}

/** Stop this process with the startup message when the Node.js version or features are unsupported. */
export function refuseUnsupportedRuntime(): void {
  const problems = runtimeProblems()
  if (problems.length === 0) return
  console.error(unsupportedPlatformMessage(problems))
  process.exit(1)
}

function readsJsonSourceText(): boolean {
  let source: string | undefined
  JSON.parse('1.0', (_key, value: unknown, context?: { source?: string }) => {
    source = context?.source
    return value
  })
  return source === '1.0'
}
