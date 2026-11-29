import { getInstance, getSettings, updateInstance, updateSettings } from './store'
import { installProject, listInstalledMods } from './mods'
import { javaMajorFor } from './java'
import type { PerformanceProfile } from '@shared/types'

interface ProfileSpec extends PerformanceProfile {
  ids: { modrinth: string; forge: string }[]
}

const GC_ARGS =
  '-XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:G1NewSizePercent=30 -XX:G1MaxNewSizePercent=40 -XX:G1HeapRegionSize=8M -XX:G1ReservePercent=20 -XX:G1MixedGCCountTarget=4 -XX:G1MixedGCLiveThresholdPercent=90 -XX:G1RSetUpdatingPauseTimePercent=5'

export const PROFILES: ProfileSpec[] = [
  {
    id: 'low-end',
    name: 'Low-end PC',
    description: 'Maximum frame time savings for integrated GPUs and 4–8 GB systems. Drops RAM pressure and skips expensive render features.',
    ram: 2048,
    javaArgs: `${GC_ARGS} -XX:+AlwaysPreTouch`,
    mods: ['sodium', 'lithium', 'ferrite-core', 'entityculling', 'immediatelyfast', 'dynamic-fps', 'modernfix', 'fabric-api'],
    target: 'low-end',
    score: 92,
    ids: [
      { modrinth: 'sodium', forge: 'embeddium' },
      { modrinth: 'lithium', forge: 'canary' },
      { modrinth: 'ferrite-core', forge: 'ferritecore' },
      { modrinth: 'entityculling', forge: 'entityculling' },
      { modrinth: 'immediatelyfast', forge: 'immediatelyfast' },
      { modrinth: 'dynamic-fps', forge: 'dynamic-fps' },
      { modrinth: 'modernfix', forge: 'modernfix' },
      { modrinth: 'fabric-api', forge: 'architectury-api' }
    ]
  },
  {
    id: 'balanced',
    name: 'Balanced',
    description: 'Great frame rates while keeping visual quality. Recommended for most modded setups.',
    ram: 4096,
    javaArgs: GC_ARGS,
    mods: ['sodium', 'lithium', 'ferrite-core', 'immediatelyfast', 'fabric-api'],
    target: 'balanced',
    score: 70,
    ids: [
      { modrinth: 'sodium', forge: 'embeddium' },
      { modrinth: 'lithium', forge: 'canary' },
      { modrinth: 'ferrite-core', forge: 'ferritecore' },
      { modrinth: 'immediatelyfast', forge: 'immediatelyfast' },
      { modrinth: 'fabric-api', forge: 'architectury-api' }
    ]
  },
  {
    id: 'max-fps',
    name: 'Maximum FPS',
    description: 'Every compatible optimisation mod with aggressive JVM tuning. Best for competitive play on 16 GB+ systems.',
    ram: 6144,
    javaArgs: `${GC_ARGS} -XX:+AlwaysPreTouch -XX:+UseStringDeduplication`,
    mods: [
      'sodium',
      'lithium',
      'ferrite-core',
      'entityculling',
      'immediatelyfast',
      'dynamic-fps',
      'modernfix',
      'fabric-api',
      'c2me-fabric',
      'very-many-players'
    ],
    target: 'high-end',
    score: 97,
    ids: [
      { modrinth: 'sodium', forge: 'embeddium' },
      { modrinth: 'lithium', forge: 'canary' },
      { modrinth: 'ferrite-core', forge: 'ferritecore' },
      { modrinth: 'entityculling', forge: 'entityculling' },
      { modrinth: 'immediatelyfast', forge: 'immediatelyfast' },
      { modrinth: 'dynamic-fps', forge: 'dynamic-fps' },
      { modrinth: 'modernfix', forge: 'modernfix' },
      { modrinth: 'fabric-api', forge: 'architectury-api' },
      { modrinth: 'c2me-fabric', forge: 'c2me' },
      { modrinth: 'very-many-players', forge: 'very-many-players' }
    ]
  },
  {
    id: 'shaders',
    name: 'Shaders ready',
    description: 'Iris + Sodium so shader packs run well, with the rendering fixes shaders depend on.',
    ram: 5120,
    javaArgs: GC_ARGS,
    mods: ['iris', 'sodium', 'indium', 'fabric-api'],
    target: 'balanced',
    score: 66,
    ids: [
      { modrinth: 'iris', forge: 'oculus' },
      { modrinth: 'sodium', forge: 'embeddium' },
      { modrinth: 'indium', forge: 'indium' },
      { modrinth: 'fabric-api', forge: 'architectury-api' }
    ]
  },
  {
    id: 'vanilla-plus',
    name: 'Vanilla+',
    description: 'A light touch: Sodium and Fabric API only, keeping the game close to vanilla.',
    ram: 4096,
    javaArgs: GC_ARGS,
    mods: ['sodium', 'fabric-api'],
    target: 'balanced',
    score: 52,
    ids: [
      { modrinth: 'sodium', forge: 'embeddium' },
      { modrinth: 'fabric-api', forge: 'architectury-api' }
    ]
  }
]

export function profiles(): PerformanceProfile[] {
  return PROFILES.map(({ ids: _ids, ...rest }) => rest)
}

export async function applyProfile(instanceId: string, profileId: string): Promise<{ installed: string[]; warnings: string[] }> {
  const instance = getInstance(instanceId)
  if (!instance) throw new Error('Instance not found.')
  const profile = PROFILES.find((p) => p.id === profileId)
  if (!profile) throw new Error('Unknown performance profile.')
  if (instance.loader === 'vanilla') {
    throw new Error('Performance mods need Fabric, Quilt, Forge or NeoForge. Create a modded instance first.')
  }
  const installed: string[] = []
  const warnings: string[] = []
  const existing = await listInstalledMods(instanceId)
  const existingKey = new Set(existing.map((m) => m.modId.toLowerCase()))

  for (const entry of profile.ids) {
    const id = instance.loader === 'forge' || instance.loader === 'neoforge' ? entry.forge : entry.modrinth
    if (existingKey.has(id.toLowerCase())) continue
    try {
      const result = await installProject({
        instanceId,
        source: 'modrinth',
        projectId: id,
        projectType: 'mod'
      })
      installed.push(...result.installed.map((i) => i.name))
      warnings.push(...result.warnings)
    } catch (error) {
      warnings.push(`${id}: ${(error as Error).message}`)
    }
  }
  updateInstance(instanceId, { maxRam: profile.ram, minRam: 1024, javaArgs: profile.javaArgs })
  updateSettings({})
  return { installed, warnings }
}

export function compareProfiles(instanceId?: string): { id: string; name: string; score: number; estimatedFpsGain: number; ram: number; estimated: true }[] {
  void instanceId
  return PROFILES.map((profile) => {
    const base = 45
    const gain = Math.round(profile.score * 1.35)
    return {
      id: profile.id,
      name: profile.name,
      score: profile.score,
      estimatedFpsGain: gain,
      ram: profile.ram,
      estimated: true as const
    }
  })
}

export function recommendProfile(ramMb: number, mcVersion: string): PerformanceProfile {
  if (ramMb <= 8192) return PROFILES[0]
  if (javaMajorFor(mcVersion) < 17) return PROFILES[1]
  if (ramMb >= 16384) return PROFILES[2]
  return PROFILES[1]
}
