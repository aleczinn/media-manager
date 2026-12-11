export interface ParsedEpisode {
    season: number | null
    episode: number
    /** Serienname (Text vor der Episodenangabe) */
    series: string
}

const EPISODE_REGEX = /[Ss](\d+)[Ee](\d+)|(\d+)x(\d+)|(?<![Ss\d])[Ee](\d+)/
const SERIES_REGEX = /^(.+?)[\s.\-_]*(?:[Ss]\d+[Ee]\d+|\d+x\d+|[Ee]\d+)/
const INVALID_FILENAME_CHARS = /[<>:"/\\|?*\x00-\x1f]/

/** Erkennt S01E02, 1x02 oder ein alleinstehendes E01. */
export function parseEpisode(name: string): ParsedEpisode | null {
    const match = name.match(EPISODE_REGEX)
    if (!match) return null

    const seriesMatch = name.match(SERIES_REGEX)
    const series = seriesMatch
        ? seriesMatch[1]
              .replace(/[.\-_]+/g, ' ')
              .replace(/\s+/g, ' ')
              .trim()
              .replace(/\w\S*/g, (word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
        : ''

    if (match[1] && match[2]) return { season: Number(match[1]), episode: Number(match[2]), series }
    if (match[3] && match[4]) return { season: Number(match[3]), episode: Number(match[4]), series }
    return { season: null, episode: Number(match[5]), series }
}

/**
 * Episode einer Datei: zuerst aus dem Dateinamen, sonst aus dem Release-Ordner direkt darüber, z. B.
 * `Big.Time.Rush.S04E01.German…\tvs-btr-…-401.mkv`. Beim Ordner zählt nur ein eindeutiges SxxEyy,
 * damit Staffel-Packs wie `Show.S04.German…` keine Folge vortäuschen.
 */
export function parseFileEpisode(file: { name: string; fullPath: string; relativePath?: string }): ParsedEpisode | null {
    const fromName = parseEpisode(file.name)
    if (fromName) return fromName
    const folder = sourceFolders(file)[0]
    return folder && /[Ss]\d+[Ee]\d+/.test(folder) ? parseEpisode(folder) : null
}

/**
 * Edition aus Datei- und Ordnernamen (Ordner wie bei der Quelle, z. B. `Saw.5.2008.UNRATED…\Saw V (2008).mkv`).
 * Editionen schließen sich nicht aus, daher zählen Datei und Ordner zusammen.
 */
export function detectEdition(fileName: string, folders: string[] = []): string | null {
    const name = [fileName, ...folders].join(' ').toLowerCase()
    const extended = name.includes('extended')
    const unrated = /(?<![a-z])unrated(?![a-z])/.test(name)
    const imax = /(?<![a-z])imax(?![a-z])/.test(name)
    const upscale = name.includes('upsuhd') || name.includes('upscale')

    const base = extended ? 'Extended' : unrated ? 'Unrated' : imax ? 'IMAX' : null
    if (base) return upscale ? `${base}-Upscale` : base
    if (upscale) return 'Upscale'
    if (name.includes('director')) return "Director's Cut"
    return null
}

const isUpscale = (name: string) => name.includes('upsuhd') || name.includes('upscale')

/** Release-Kürzel der Streamingdienste, z. B. „….2160p.AMZN.WEB.H265“; nur als eigenes Wort */
const STREAMING_TAGS: [RegExp, string][] = [
    [/(?<![a-z0-9])amzn(?![a-z0-9])/, 'Amazon'],
    [/(?<![a-z0-9])nf(?![a-z0-9])/, 'Netflix'],
    [/(?<![a-z0-9])dsnp(?![a-z0-9])/, 'Disney+'],
    [/(?<![a-z0-9])atvp(?![a-z0-9])/, 'ATVP']
]

function streamingFromName(name: string): string | null {
    return STREAMING_TAGS.find(([tag]) => tag.test(name))?.[1] ?? null
}

/** Quellen, die am Namen erkannt werden (erst Dateiname, dann Ordnernamen) */
function sourceFromName(name: string, upscale: boolean): string | null {
    if (name.includes('atvp')) return 'ATVP'
    if (name.includes('rtl')) return 'RTL+'
    if (name.includes('web')) return 'Web'
    if (name.includes('uhd')) {
        if (upscale) return 'BluRay'
        // US-Disc, z. B. „2160p.UHD.US.BluRay“; nur direkt neben UHD, damit Titel wie „Us (2019)“ nicht zählen
        return /(?<![a-z])(uhd[.\s_-]+us|us[.\s_-]+uhd)(?![a-z])/.test(name) ? 'US-UHD' : 'UHD'
    }
    if (name.includes('bluray') || name.includes('bdrip')) return 'BluRay'
    return null
}

/**
 * Ordnernamen für die Quellerkennung, von innen nach außen: die Unterordner innerhalb des Input-Ordners
 * und der Input-Ordner selbst. Höher liegende Ordner zählen nicht (z. B. „WebstormProjects“ ≠ Web).
 */
export function sourceFolders(file: { fullPath: string; relativePath?: string }): string[] {
    if (!file.relativePath) return []
    const inner = file.relativePath.split(/[\\/]/).slice(0, -1).reverse()
    const root = file.fullPath.slice(0, file.fullPath.length - file.relativePath.length).replace(/[\\/]+$/, '')
    const rootName = root.split(/[\\/]/).pop() ?? ''
    return rootName ? [...inner, rootName] : inner
}

export function detectSource(fileName: string, fullPath: string, defaultSource: string, folders: string[] = []): string {
    const name = fileName.toLowerCase()
    const path = fullPath.toLowerCase()
    const upscale = isUpscale(name)

    if (name.includes('dsnp') || path.includes('dsnp') || path.includes('disney')) return 'Disney+'
    if (path.includes('amazon')) return 'Amazon'
    if (path.includes('netflix')) return 'Netflix'

    // Ein Streamingdienst ist genauer als das allgemeine WEB daneben, egal ob in Datei- oder Ordnername
    for (const candidate of [name, ...folders.map((folder) => folder.toLowerCase())]) {
        const streaming = streamingFromName(candidate)
        if (streaming) return streaming
    }

    const fromFileName = sourceFromName(name, upscale)
    if (fromFileName) return fromFileName

    for (const folder of folders) {
        const lower = folder.toLowerCase()
        const fromFolder = sourceFromName(lower, upscale || isUpscale(lower))
        if (fromFolder) return fromFolder
    }
    return defaultSource
}

/** Name ist bereits im Zielschema (z. B. von einem früheren Lauf). */
export function isAlreadyFormatted(name: string): boolean {
    const lower = name.toLowerCase()
    return lower.startsWith('s0') || lower.startsWith('s1') || lower.includes('{source-') || lower.includes('{edition-')
}

const pad = (value: number) => String(value).padStart(2, '0')

/** Platzhalter-Titel wie im alten CLI, bis der Nutzer den Episodentitel einträgt */
export const UNKNOWN_TITLE = 'Unknown'

/**
 * Erzeugt den Zielnamen ohne Endung, z. B. `S01e02 - Titel {edition-Extended} {source-Web}`.
 * Ohne Titel wird `Unknown` eingesetzt. Mit zugeordnetem Film wird eine Datei ohne Episodenangabe
 * zu `Titel (Jahr) {edition-…} {source-…}`. Sonst nicht erkannte Dateien behalten ihren Namen.
 */
export function buildTargetStem(
    file: { name: string; fullPath: string; relativePath?: string },
    defaultSource: string,
    title = '',
    movie: { title: string; year: number | null } | null = null
): string {
    if (isAlreadyFormatted(file.name)) return file.name

    const parsed = parseFileEpisode(file)
    if (!parsed && !movie) return file.name

    const folders = sourceFolders(file)
    const edition = detectEdition(file.name, folders)
    const source = detectSource(file.name, file.fullPath, defaultSource, folders)

    if (parsed) return episodeStem({ season: parsed.season ?? 1, episode: parsed.episode }, title, edition, source)
    return withTags(`${movie!.title.trim() || UNKNOWN_TITLE}${movie!.year ? ` (${movie!.year})` : ''}`, edition, source)
}

/** Zielname einer Folge ohne Endung, z. B. `S01e02 - Titel {edition-Extended} {source-Web}` */
export function episodeStem(ref: { season: number; episode: number }, title: string, edition: string | null, source: string): string {
    return withTags(`S${pad(ref.season)}e${pad(ref.episode)} - ${title.trim() || UNKNOWN_TITLE}`, edition, source)
}

function withTags(stem: string, edition: string | null, source: string): string {
    return `${stem}${edition ? ` {edition-${edition}}` : ''} {source-${source}}`
}

/** Prüft einen vom Nutzer eingegebenen Dateinamen (ohne Endung). Gibt eine Fehlermeldung oder `null` zurück. */
export function validateStem(stem: string): string | null {
    if (!stem.trim()) return 'Name darf nicht leer sein'
    if (INVALID_FILENAME_CHARS.test(stem)) return 'Ungültige Zeichen: < > : " / \\ | ? *'
    if (/[. ]$/.test(stem)) return 'Name darf nicht mit Punkt oder Leerzeichen enden'
    return null
}
