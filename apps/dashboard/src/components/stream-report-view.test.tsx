import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { DemoEngine } from '@ferrocast/api/demo'
import { StreamReportView, readStreamReport } from './stream-report-view'

const shown = (text: string) => {
  const v = readStreamReport(text)!
  return Object.fromEntries([
    ...v.groups.flatMap((g) => g.rows),
    ...v.destinations.flatMap((d) => d.rows.map(([k, x]) => [`${d.name}: ${k}`, x])),
  ]) as Record<string, string>
}

const demo = new DemoEngine()
demo.setStreamReports({ report: true })
const WHOLE = demo.streamReports.view().report!.text

describe('readStreamReport', () => {
  it('shows every field of a whole report in plain words, nothing under Other', () => {
    const v = readStreamReport(WHOLE)!
    expect(v.groups.map((g) => g.title)).toEqual(['Stream', 'Computer', 'Report'])
    expect(shown(WHOLE)).toEqual({
      Length: '95 min',
      'Sent with': 'Ferrocast',
      Ended: 'Normally',
      Size: '1920 × 1080',
      'Frames per second': '60',
      Vertical: 'No',
      Encoder: 'Hardware, H.264',
      Frames: (334800).toLocaleString(),
      'Late frames': '12',
      'Skipped frames': '0',
      'Studio restarts': '0',
      'Source restarts': '1',
      Ferrocast: '4.5.0',
      System: 'macOS 15.2',
      Type: 'aarch64',
      'Processor cores': '10',
      'Processor use': '21% average, 48% highest',
      'Graphics card': 'Apple M4',
      'Graphics maker': 'Apple',
      'Graphics use': '30% average, 71% highest',
      Memory: '16 GB',
      'Most memory used': '900 MB',
      'Report ID': 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
      'Random ID': '0123456789abcdef0123456789abcdef',
      'Days waiting': '0',
      Format: '1',
      'Twitch: Result': 'Worked',
      'Twitch: Connected': 'Yes',
      'Twitch: Frames sent': (334000).toLocaleString(),
      'Twitch: Frames lost': '40',
      'Twitch: Reconnects': '2',
      'Twitch: Average speed': `${(5900).toLocaleString()} kbps`,
      'Twitch: Errors': 'Network lost',
    })
  })

  it('never hides a field: a new one, a new value or an unexpected type is shown as it is', () => {
    const got = shown(
      JSON.stringify({
        minutes: 'many',
        end: 'melted',
        disk: { free: 3 },
        destinations: [{ platform: 'moon', result: 'ok', errors: ['new_code'], colour: 'red' }],
      }),
    )
    expect(got).toEqual({
      Ended: 'melted',
      minutes: 'many',
      disk: '{"free":3}',
      'moon: Result': 'Worked',
      'moon: Errors': 'new_code',
      'moon: colour': 'red',
    })
    // Words every object knows are values too.
    expect(
      shown(
        '{"end":"toString","destinations":[{"platform":"__proto__","errors":["constructor"]}]}',
      ),
    ).toEqual({ Ended: 'toString', '__proto__: Errors': 'constructor' })
    expect(shown('{"destinations":["x"]}')).toEqual({ destinations: '["x"]' })
  })

  it('shows text that is no report word for word', () => {
    for (const text of ['not json <b>', '[1]', 'null']) {
      expect(readStreamReport(text)).toBeNull()
      const html = renderToStaticMarkup(<StreamReportView text={text} />)
      expect(html).toContain('<pre')
      expect(html).not.toContain('<b>')
    }
  })
})
