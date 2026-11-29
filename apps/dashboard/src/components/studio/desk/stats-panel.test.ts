import { describe, expect, it } from 'vitest'
import { droppedText, encoderName, fixedItselfText, share } from './stats-panel'

describe('the Stats panel', () => {
  it('names the encoder as people know it', () => {
    expect(encoderName('h264_nvenc')).toBe('NVIDIA graphics card')
    expect(encoderName('h264_qsv')).toBe('Intel graphics')
    expect(encoderName('libx264')).toBe('Software (x264)')
    expect(encoderName('VideoToolbox')).toBe('Mac hardware')
    expect(encoderName('h264_something_new')).toBe('h264_something_new')
  })

  it('says shares and drops in numbers people read', () => {
    expect(share(0, 0)).toBeTruthy()
    expect(droppedText(0, 100)).toBeTruthy()
  })

  it('says which devices it reconnected, not "stuck sources"', () => {
    expect(
      fixedItselfText(
        4,
        [
          { name: 'Maonocaster G1 Neo', count: 2 },
          { name: 'iPhone camera', count: 1 },
        ],
        0,
      ),
    ).toBe('Reconnected 2 devices: Maonocaster G1 Neo ×2, iPhone camera.')
    expect(fixedItselfText(1, [{ name: 'Mic', count: 1 }], 2)).toBe(
      'Reconnected 1 device: Mic. Caught 2 faults.',
    )
    expect(fixedItselfText(0, undefined, 1)).toBe('Caught 1 fault.')
    // An older app sends no names.
    expect(fixedItselfText(3, undefined, 0)).toBe('Reconnected a device 3 times.')
    expect(fixedItselfText(1, [], 0)).toBe('Reconnected a device 1 time.')
  })
})
