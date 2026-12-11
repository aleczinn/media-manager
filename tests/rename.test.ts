import { describe, expect, it } from 'vitest'
import { buildTargetStem, detectEdition, detectSource, parseEpisode, parseFileEpisode, sourceFolders, validateStem } from '../src/shared/rename'

const file = (name: string, dir = 'C:\\in') => ({ name, fullPath: `${dir}\\${name}.mkv` })

describe('parseEpisode', () => {
    it('erkennt SxxEyy und den Seriennamen', () => {
        expect(parseEpisode('the.mandalorian.S02E05.1080p.WEB')).toEqual({ season: 2, episode: 5, series: 'The Mandalorian' })
    })

    it('erkennt 1x02', () => {
        expect(parseEpisode('Show_1x02_German')).toMatchObject({ season: 1, episode: 2 })
    })

    it('erkennt ein alleinstehendes E01 ohne Staffel', () => {
        expect(parseEpisode('Anime - E07 - 720p')).toMatchObject({ season: null, episode: 7 })
    })

    it('liefert null ohne Episodenangabe', () => {
        expect(parseEpisode('Ein Film 2023 1080p')).toBeNull()
    })
})

describe('detectEdition / detectSource', () => {
    it('kombiniert Extended und Upscale', () => {
        expect(detectEdition('Movie.Extended.UPSUHD')).toBe('Extended-Upscale')
        expect(detectEdition('Movie.Directors.Cut')).toBe("Director's Cut")
    })

    it('erkennt Disney+ über dsnp im Pfad (alter Tippfehler dspn behoben)', () => {
        expect(detectSource('Show.S01E01', 'D:\\DSNP\\Show.S01E01.mkv', 'Web')).toBe('Disney+')
    })

    it('erkennt Amazon über den Ordnernamen', () => {
        expect(detectSource('Show.S01E01', 'D:\\Amazon\\Show.S01E01.mkv', 'Web')).toBe('Amazon')
    })

    it('UHD-Upscale wird als BluRay-Quelle gewertet', () => {
        expect(detectSource('Show.S01E01.UHD.Upscale', 'x', 'Web')).toBe('BluRay')
        expect(detectSource('Show.S01E01.UHD', 'x', 'Web')).toBe('UHD')
    })

    it('erkennt US-UHD nur, wenn US direkt neben UHD steht', () => {
        expect(detectSource('Movie.2160p.UHD.US.BluRay', 'x', 'Web')).toBe('US-UHD')
        expect(detectSource('Movie.US.UHD.BluRay', 'x', 'Web')).toBe('US-UHD')
        expect(detectSource('Us.2019.German.2160p.UHD.BluRay', 'x', 'Web')).toBe('UHD')
        expect(detectSource('Movie.UHD.US.Upscale', 'x', 'Web')).toBe('BluRay')
    })

    it('erkennt Unrated als Edition, auch aus dem Ordnernamen', () => {
        expect(detectEdition('Movie.2008.UNRATED.German')).toBe('Unrated')
        expect(detectEdition('Movie.UNRATED.UPSUHD')).toBe('Unrated-Upscale')
        expect(detectEdition('Saw V (2008)', ['Saw.5.2008.UNRATED.German.DL.2160p.UHD.US.BluRay'])).toBe('Unrated')
        expect(detectEdition('Rated.R.Movie')).toBeNull()
    })

    it('erkennt IMAX als Edition, auch aus dem Ordnernamen', () => {
        expect(
            detectEdition('Spider-Man - Brand New Day (2026)', [
                'Spider-Man.4.Brand.New.Day.2026.IMAX.German.DTSHD.Dubbed.DL.2160p.CORE.WEB.DV.HDR.x265-VECTOR'
            ])
        ).toBe('IMAX')
        expect(detectEdition('Movie.IMAX.UPSUHD')).toBe('IMAX-Upscale')
        expect(detectEdition('Movie.Extended.IMAX')).toBe('Extended')
        expect(detectEdition('Maximum.Overdrive')).toBeNull()
    })

    it('Kürzel eines Streamingdienstes gehen vor dem allgemeinen WEB', () => {
        expect(detectSource('Geklaute.Weihnachten.2026.German.DL.EAC3.2160p.DV.HDR10Plus.AMZN.WEB.H265-iSSEYMiYAKE', 'x', 'TV')).toBe('Amazon')
        expect(detectSource('Show.S01E01.German.DL.1080p.NF.WEB.h264', 'x', 'TV')).toBe('Netflix')
        expect(detectSource('Show.S01E01.WEB', 'x', 'TV', ['Show.S01.German.DL.1080p.AMZN.WEB-DL'])).toBe('Amazon')
        expect(detectSource('Infinity.2020.WEB', 'x', 'TV')).toBe('Web')
    })

    it('fällt auf die Standard-Quelle zurück', () => {
        expect(detectSource('Show.S01E01.x264', 'C:\\in\\Show.S01E01.x264.mkv', 'TV')).toBe('TV')
    })
})

describe('Quellerkennung über Ordnernamen', () => {
    // Echte Struktur: Input\Staffelordner\Folgenordner\rsg-...mkv
    const the100 = {
        name: 'rsg-the-100-s02e01-1080p',
        fullPath:
            'C:\\Loki\\INPUT\\The 100 S02 German DL 1080p BluRay x264-RSG - serienfans org\\The.100.S02E01.Die.48.German.DL.1080p.BluRay.x264-RSG\\rsg-the-100-s02e01-1080p.mkv',
        relativePath:
            'The 100 S02 German DL 1080p BluRay x264-RSG - serienfans org\\The.100.S02E01.Die.48.German.DL.1080p.BluRay.x264-RSG\\rsg-the-100-s02e01-1080p.mkv'
    }

    it('liefert die Ordner von innen nach außen inkl. Input-Ordner', () => {
        expect(sourceFolders(the100)).toEqual([
            'The.100.S02E01.Die.48.German.DL.1080p.BluRay.x264-RSG',
            'The 100 S02 German DL 1080p BluRay x264-RSG - serienfans org',
            'INPUT'
        ])
    })

    it('Film mit Edition und Quelle nur im Release-Ordner', () => {
        const folder = 'Saw.5.2008.UNRATED.German.DTSHD.DL.2160p.UHD.US.BluRay.DV.HDR.x265-VECTOR'
        const saw = {
            name: 'Saw V (2008)',
            fullPath: `C:\\Loki\\INPUT\\${folder}\\Saw V (2008).mkv`,
            relativePath: `${folder}\\Saw V (2008).mkv`
        }
        expect(buildTargetStem(saw, 'Web', '', { title: 'Saw V', year: 2008 })).toBe('Saw V (2008) {edition-Unrated} {source-US-UHD}')
    })

    it('erkennt BluRay aus dem Ordner, wenn der Dateiname keine Quelle enthält', () => {
        expect(buildTargetStem(the100, 'Web')).toBe('S02e01 - Unknown {source-BluRay}')
    })

    it('der Dateiname hat Vorrang vor dem Ordner, der innerste Ordner vor äußeren', () => {
        expect(detectSource('Show.S01E01.WEB', 'x', 'TV', ['Show.S01.BluRay'])).toBe('Web')
        expect(detectSource('Show.S01E01', 'x', 'TV', ['Show.S01E01.WEB-DL', 'Show.S01.BluRay'])).toBe('Web')
        expect(detectSource('Show.S01E01', 'x', 'TV', ['Show.S01.UHD.Upscale'])).toBe('BluRay')
    })

    it('nimmt die Folge aus dem Release-Ordner, wenn der Dateiname keine enthält', () => {
        const btr = {
            name: 'tvs-btr-dd20-ded-dl-18p-ithd-avc-401',
            fullPath:
                'C:\\Loki\\INPUT\\Big.Time.Rush.S04E01.Big.Time.Invasion.German.DD20.Dubbed.DL.1080p.iTunesHD.AVC-TVS\\tvs-btr-dd20-ded-dl-18p-ithd-avc-401.mkv',
            relativePath: 'Big.Time.Rush.S04E01.Big.Time.Invasion.German.DD20.Dubbed.DL.1080p.iTunesHD.AVC-TVS\\tvs-btr-dd20-ded-dl-18p-ithd-avc-401.mkv'
        }
        expect(parseFileEpisode(btr)).toMatchObject({ season: 4, episode: 1, series: 'Big Time Rush' })
        expect(buildTargetStem(btr, 'Web', 'Big Time Invasion')).toBe('S04e01 - Big Time Invasion {source-Web}')
    })

    it('nimmt aus dem Ordner nur ein eindeutiges SxxEyy, keine Staffel-Packs', () => {
        const pack = { name: 'clip-07', fullPath: 'C:\\in\\Show.S04.German.DL\\clip-07.mkv', relativePath: 'Show.S04.German.DL\\clip-07.mkv' }
        expect(parseFileEpisode(pack)).toBeNull()
        // Der Dateiname hat Vorrang vor dem Ordner
        const both = { name: 'Show.S01E03', fullPath: 'C:\\in\\Show.S01E02\\Show.S01E03.mkv', relativePath: 'Show.S01E02\\Show.S01E03.mkv' }
        expect(parseFileEpisode(both)).toMatchObject({ season: 1, episode: 3 })
    })

    it('ignoriert Ordner oberhalb des Input-Ordners', () => {
        const file = { name: 'Show.S01E01', fullPath: 'C:\\WebstormProjects\\in\\Show.S01E01.mkv', relativePath: 'Show.S01E01.mkv' }
        expect(sourceFolders(file)).toEqual(['in'])
        expect(buildTargetStem(file, 'TV')).toBe('S01e01 - Unknown {source-TV}')
    })
})

describe('buildTargetStem', () => {
    it('baut das Schema wie das CLI mit kleinem e und Unknown als Platzhalter', () => {
        expect(buildTargetStem(file('The.Expanse.2015.S02E01.German.DL.EAC3.2160p.DV.HDR.AMZN.WEB.H265-ZeroTwo'), 'Web')).toBe(
            'S02e01 - Unknown {source-Amazon}'
        )
    })

    it('füllt Staffel und Folge zweistellig auf', () => {
        expect(buildTargetStem(file('Show.S1E2.1080p.WEB-DL'), 'Web')).toBe('S01e02 - Unknown {source-Web}')
    })

    it('fügt einen Titel ein', () => {
        expect(buildTargetStem(file('Show.S01E02.Extended.BluRay'), 'Web', 'Pilot')).toBe(
            'S01e02 - Pilot {edition-Extended} {source-BluRay}'
        )
    })

    it('nutzt Staffel 1, wenn keine angegeben ist', () => {
        expect(buildTargetStem(file('Anime E07'), 'Web')).toBe('S01e07 - Unknown {source-Web}')
    })

    it('lässt bereits formatierte und nicht erkannte Namen unverändert', () => {
        expect(buildTargetStem(file('S01E02 - Pilot {source-Web}'), 'Web')).toBe('S01E02 - Pilot {source-Web}')
        expect(buildTargetStem(file('Ein Film 2023'), 'Web')).toBe('Ein Film 2023')
    })
})

describe('validateStem', () => {
    it('lehnt ungültige Windows-Dateinamen ab', () => {
        expect(validateStem('a:b')).not.toBeNull()
        expect(validateStem('  ')).not.toBeNull()
        expect(validateStem('name.')).not.toBeNull()
        expect(validateStem("S01E01 - Director's Cut")).toBeNull()
    })
})
