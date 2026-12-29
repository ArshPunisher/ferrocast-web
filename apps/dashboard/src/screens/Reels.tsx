// Reels (`#/reels`): review the moments found in a recording; `#/reels/<id>` edits one and
// `#/reels/resources` manages packs. The PC only, like Clips.

import { Suspense, lazy } from 'react'
import { Skeleton } from '@ferrocast/ui'
import { Resources } from '../components/reels/resources/resources'
import { Review } from '../components/reels/review/review'
import { useLive } from '../lib/store'
import { useFlushPage, useWidePage } from '../lib/wide'

const Editor = lazy(() => import('../components/reels/editor').then((m) => ({ default: m.Editor })))

export function Reels({ id, resources }: { id?: string | undefined; resources?: boolean }) {
  const onPhone = useLive((s) => !!s.remote)
  useWidePage()
  if (onPhone)
    return (
      <p role="status" className="text-[15px] text-text-2">
        Reels are made on your PC. Open the dashboard on the PC to use them.
      </p>
    )
  if (id)
    return (
      <Suspense fallback={<Skeleton className="h-96" />}>
        <Editor key={id} id={id} />
      </Suspense>
    )
  return resources ? <Resources /> : <ReviewPage />
}

/** The review screen fills the window; the others scroll like any page. */
function ReviewPage() {
  useFlushPage()
  return <Review />
}
