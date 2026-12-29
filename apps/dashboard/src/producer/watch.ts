// The program's picture and sound, straight from the streamer's PC over WebRTC.

import type { SeatApi } from './api'

export type Picture = 'connecting' | 'on' | 'off'

const ICE: RTCIceServer[] = [{ urls: 'stun:stun.cloudflare.com:3478' }]
const RETRY_MS = [1500, 4000, 10_000, 20_000]
/** Connecting for longer than this counts as not working. */
const CONNECT_MS = 15_000

/** The browser's own addresses, at most `ms`: the answer comes back in one piece. */
function gathered(pc: RTCPeerConnection, ms = 2500): Promise<void> {
  return new Promise((resolve) => {
    if (pc.iceGatheringState === 'complete') return resolve()
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') resolve()
    })
    setTimeout(resolve, ms)
  })
}

/** Keeps the picture coming until it's stopped: a lost connection is made again, ever slower. */
export function watch(
  api: Pick<SeatApi, 'watch' | 'stopWatching'>,
  onStream: (s: MediaStream) => void,
  onPicture: (p: Picture) => void,
): { retry: () => void; stop: () => void } {
  let pc: RTCPeerConnection | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let tries = 0
  let stopped = false

  const drop = () => {
    clearTimeout(timer)
    const old = pc
    pc = null
    old?.close()
  }
  const failed = () => {
    drop()
    if (stopped) return
    onPicture('off')
    const wait = RETRY_MS[Math.min(tries++, RETRY_MS.length - 1)]
    timer = setTimeout(() => void connect(), wait)
  }
  const connect = async () => {
    drop()
    if (stopped) return
    onPicture('connecting')
    if (typeof RTCPeerConnection === 'undefined') return onPicture('off')
    const mine = new RTCPeerConnection({ iceServers: ICE, bundlePolicy: 'max-bundle' })
    pc = mine
    timer = setTimeout(failed, CONNECT_MS)
    const stream = new MediaStream()
    mine.addTransceiver('video', { direction: 'recvonly' })
    mine.addTransceiver('audio', { direction: 'recvonly' })
    mine.ontrack = (e) => {
      stream.addTrack(e.track)
      onStream(stream)
    }
    mine.onconnectionstatechange = () => {
      if (pc !== mine) return
      if (mine.connectionState === 'connected') {
        clearTimeout(timer)
        tries = 0
        onPicture('on')
      } else if (mine.connectionState === 'failed' || mine.connectionState === 'closed') failed()
      else if (mine.connectionState === 'disconnected') {
        // Often back by itself within a moment.
        clearTimeout(timer)
        timer = setTimeout(failed, 5000)
      }
    }
    try {
      await mine.setLocalDescription(await mine.createOffer())
      await gathered(mine)
      if (pc !== mine || !mine.localDescription) return
      const { type, sdp } = mine.localDescription
      const answer = await api.watch({ type, sdp })
      if (pc === mine) await mine.setRemoteDescription(answer)
    } catch {
      if (pc === mine) failed()
    }
  }
  void connect()
  return {
    retry: () => {
      tries = 0
      void connect()
    },
    stop: () => {
      stopped = true
      drop()
      void api.stopWatching().catch(() => undefined)
    },
  }
}
