// Version selection for downloadable projects (mods, shaders, resource packs).
//
// Mods are tied to an exact Minecraft version and loader, so they stay strict.
// Shader packs and resource packs are not: a shader built for 1.21 usually
// runs fine on 1.21.4, and Modrinth shader versions are tagged with the
// iris/optifine loaders rather than the instance loader (fabric/forge/...).
// Filtering them by exact game version + instance loader finds nothing and
// blocks the download, so for those project types we prefer an exact
// game-version match when one exists and otherwise fall back to the newest
// build overall.

export interface VersionLike {
  game_versions?: string[]
  gameVersions?: string[]
  loaders?: string[]
  date_published?: string
  datePublished?: string
}

export interface PickTarget {
  mcVersion: string
  loader: string
}

export function isVersionAgnosticProjectType(projectType?: string): boolean {
  return projectType === 'shader' || projectType === 'resourcepack'
}

function gameVersionsOf(version: VersionLike): string[] {
  return version.game_versions ?? version.gameVersions ?? []
}

function publishedAt(version: VersionLike): number {
  const parsed = Date.parse(version.date_published ?? version.datePublished ?? '')
  return Number.isNaN(parsed) ? 0 : parsed
}

function newestFirst<T extends VersionLike>(versions: T[]): T[] {
  return [...versions].sort((a, b) => publishedAt(b) - publishedAt(a))
}

/** Shader loaders worth preferring for an instance loader, best first. */
function preferredShaderLoaders(loader: string): string[] {
  switch (loader) {
    case 'iris':
      return ['iris']
    case 'optifine':
      return ['optifine']
    case 'fabric':
    case 'quilt':
      return ['iris', 'optifine']
    case 'forge':
    case 'neoforge':
      return ['optifine', 'iris']
    default:
      return []
  }
}

export function pickVersion<T extends VersionLike>(
  versions: T[],
  instance: PickTarget,
  projectType?: string
): T | undefined {
  if (!versions.length) return undefined
  const sorted = newestFirst(versions)
  const exact = sorted.filter((v) => gameVersionsOf(v).includes(instance.mcVersion))

  if (isVersionAgnosticProjectType(projectType)) {
    // Prefer a build tagged for this Minecraft version; shaders/resource
    // packs without one still download (newest build overall).
    let pool = exact.length ? exact : sorted
    if (projectType === 'shader') {
      for (const preferred of preferredShaderLoaders(instance.loader)) {
        const tagged = pool.filter((v) => (v.loaders ?? []).includes(preferred))
        if (tagged.length) {
          pool = tagged
          break
        }
      }
    }
    return pool[0]
  }

  // Mods (and everything else): exact game version required, loader matched
  // when possible, falling back to any build for the game version.
  const withLoader = exact.filter(
    (v) =>
      instance.loader === 'vanilla' ||
      (v.loaders ?? []).includes(instance.loader) ||
      (instance.loader === 'neoforge' && (v.loaders ?? []).includes('forge'))
  )
  return (withLoader.length ? withLoader : exact)[0]
}

/**
 * Order a version list for display: for version-agnostic project types,
 * builds tagged for the instance's Minecraft version come first (newest
 * first), then everything else newest first. Other types keep API order.
 */
export function orderVersions<T extends VersionLike>(
  versions: T[],
  mcVersion: string | undefined,
  projectType?: string
): T[] {
  if (!isVersionAgnosticProjectType(projectType) || !mcVersion) return versions
  const sorted = newestFirst(versions)
  const exact = sorted.filter((v) => gameVersionsOf(v).includes(mcVersion))
  const rest = sorted.filter((v) => !gameVersionsOf(v).includes(mcVersion))
  return [...exact, ...rest]
}
