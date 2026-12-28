import type { MarkerColour, Ms, TrackId, Transition, TransitionKind } from '@ferrocast/api'

export type TrackTool = 'select' | 'blade' | 'trim'

export type TrimSubMode = 'ripple' | 'roll' | 'slip'

export interface TrackRowMeta {
  id: TrackId
  code: string
  defaultName: string
  kind: 'captions' | 'overlay' | 'text' | 'video' | 'sound' | 'audio'
  lane: number
  isSound: boolean
  rowCount: number
}

export type ContextTarget =
  | { kind: 'segment'; segmentId: string; x: number; y: number }
  | { kind: 'streamSound'; segmentId: string; x: number; y: number }
  | { kind: 'audio'; audioId: string; x: number; y: number }
  | { kind: 'overlay'; overlayId: string; x: number; y: number }
  | { kind: 'text'; textId: string; x: number; y: number }
  | { kind: 'track'; trackId: TrackId; isSound: boolean; x: number; y: number }
  | { kind: 'marker'; markerId: string; x: number; y: number }
  | { kind: 'ruler'; atMs: Ms; x: number; y: number }

export interface MarkerDraft {
  id: string | null
  at: Ms
  colour: MarkerColour
  label: string
  x: number
  y: number
}

export interface TransitionOption {
  kind: TransitionKind
  label: string
}

export const TRANSITION_OPTIONS: readonly TransitionOption[] = [
  { kind: 'fade', label: 'Cross fade' },
  { kind: 'fade_black', label: 'Fade black' },
  { kind: 'fade_white', label: 'Fade white' },
  { kind: 'slide_left', label: 'Slide left' },
  { kind: 'slide_right', label: 'Slide right' },
  { kind: 'wipe_left', label: 'Wipe left' },
  { kind: 'zoom_in', label: 'Zoom in' },
]

export const DEFAULT_TRANSITION: Transition = { kind: 'fade', dur: 300 }
