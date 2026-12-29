import type { Ms, TransitionKind } from '@ferrocast/api'

export interface TransitionPreset {
  kind: TransitionKind
  label: string
  dur: Ms
}

export interface TransitionGroup {
  id: string
  label: string
  items: TransitionPreset[]
}

export const TRANSITION_GROUPS: TransitionGroup[] = [
  {
    id: 'fades',
    label: 'Fades',
    items: [
      { kind: 'fade', label: 'Cross fade', dur: 300 },
      { kind: 'fade_black', label: 'Fade black', dur: 400 },
      { kind: 'fade_white', label: 'Fade white', dur: 400 },
      { kind: 'fade_grays', label: 'Fade grays', dur: 450 },
      { kind: 'fade_fast', label: 'Quick fade', dur: 220 },
      { kind: 'fade_slow', label: 'Slow fade', dur: 500 },
    ],
  },
  {
    id: 'slides',
    label: 'Slides',
    items: [
      { kind: 'slide_left', label: 'Slide left', dur: 300 },
      { kind: 'slide_right', label: 'Slide right', dur: 300 },
      { kind: 'slide_up', label: 'Slide up', dur: 300 },
      { kind: 'slide_down', label: 'Slide down', dur: 300 },
      { kind: 'smooth_left', label: 'Smooth left', dur: 350 },
      { kind: 'smooth_right', label: 'Smooth right', dur: 350 },
      { kind: 'smooth_up', label: 'Smooth up', dur: 350 },
      { kind: 'smooth_down', label: 'Smooth down', dur: 350 },
      { kind: 'squeeze_h', label: 'Squeeze wide', dur: 320 },
      { kind: 'squeeze_v', label: 'Squeeze tall', dur: 320 },
    ],
  },
  {
    id: 'wipes',
    label: 'Wipes',
    items: [
      { kind: 'wipe_left', label: 'Wipe left', dur: 300 },
      { kind: 'wipe_right', label: 'Wipe right', dur: 300 },
      { kind: 'wipe_up', label: 'Wipe up', dur: 300 },
      { kind: 'wipe_down', label: 'Wipe down', dur: 300 },
      { kind: 'wipe_tl', label: 'Wipe top left', dur: 350 },
      { kind: 'wipe_tr', label: 'Wipe top right', dur: 350 },
      { kind: 'wipe_bl', label: 'Wipe bottom left', dur: 350 },
      { kind: 'wipe_br', label: 'Wipe bottom right', dur: 350 },
      { kind: 'diag_tl', label: 'Diagonal top left', dur: 350 },
      { kind: 'diag_tr', label: 'Diagonal top right', dur: 350 },
      { kind: 'diag_bl', label: 'Diagonal bottom left', dur: 350 },
      { kind: 'diag_br', label: 'Diagonal bottom right', dur: 350 },
    ],
  },
  {
    id: 'shapes',
    label: 'Shapes',
    items: [
      { kind: 'circle_open', label: 'Circle open', dur: 380 },
      { kind: 'circle_close', label: 'Circle close', dur: 380 },
      { kind: 'circle_crop', label: 'Circle iris', dur: 450 },
      { kind: 'rect_crop', label: 'Box iris', dur: 450 },
      { kind: 'radial', label: 'Clock', dur: 400 },
      { kind: 'zoom_in', label: 'Zoom in', dur: 300 },
      { kind: 'vert_open', label: 'Doors open', dur: 350 },
      { kind: 'vert_close', label: 'Doors close', dur: 350 },
      { kind: 'horz_open', label: 'Split open', dur: 350 },
      { kind: 'horz_close', label: 'Split close', dur: 350 },
    ],
  },
  {
    id: 'digital',
    label: 'Digital',
    items: [
      { kind: 'dissolve', label: 'Dissolve', dur: 350 },
      { kind: 'pixelize', label: 'Pixels', dur: 380 },
      { kind: 'slice_left', label: 'Slices left', dur: 360 },
      { kind: 'slice_right', label: 'Slices right', dur: 360 },
      { kind: 'slice_up', label: 'Slices up', dur: 360 },
      { kind: 'slice_down', label: 'Slices down', dur: 360 },
    ],
  },
]
