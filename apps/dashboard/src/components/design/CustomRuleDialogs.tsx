// The three small dialogs of the Custom group: New rule, Rename, Delete.

import { useState } from 'react'
import type { AlertRule } from '@ferrocast/api'
import { Button, Dialog, Field, Input, Select } from '@ferrocast/ui'
import { kindChoices } from '../../lib/custom-rules'

const MAX_NAME = 40

// While a request is running the dialog stays: closing it would leave the request to finish and
// move the page with nobody there.
const noop = () => undefined

export function NewRuleDialog({
  open,
  busy,
  onClose,
  onCreate,
}: {
  open: boolean
  busy: boolean
  onClose: () => void
  onCreate: (kind: string, name: string) => void
}) {
  const kinds = kindChoices()
  const [name, setName] = useState('')
  const [kind, setKind] = useState('tip')
  const trimmed = name.trim()
  return (
    <Dialog
      open={open}
      onClose={busy ? noop : onClose}
      size="sm"
      title="New rule"
      description="A rule of its own for one kind of alert, with its own looks. Rules are checked in the order they were made, so it plays when the rules made before it are off or for other platforms."
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={trimmed.length === 0}
            onClick={() => onCreate(kind, trimmed)}
          >
            Create rule
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (trimmed) onCreate(kind, trimmed)
        }}
      >
        <Field label="Rule name">
          {(p) => (
            <Input
              {...p}
              data-autofocus
              value={name}
              maxLength={MAX_NAME}
              placeholder="Big raids"
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>
        <Field label="Alert type">
          {(p) => (
            <Select {...p} value={kind} onChange={(e) => setKind(e.target.value)}>
              {kinds.map((k) => (
                <option key={k.kind} value={k.kind}>
                  {k.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </form>
    </Dialog>
  )
}

export function RenameRuleDialog({
  rule,
  busy,
  onClose,
  onRename,
}: {
  rule: AlertRule | null
  busy: boolean
  onClose: () => void
  onRename: (rule: AlertRule, name: string) => void
}) {
  const [name, setName] = useState(rule?.name ?? '')
  const trimmed = name.trim()
  return (
    <Dialog
      open={rule !== null}
      onClose={busy ? noop : onClose}
      size="sm"
      title="Rename rule"
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={trimmed.length === 0 || trimmed === rule?.name}
            onClick={() => rule && onRename(rule, trimmed)}
          >
            Save name
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (rule && trimmed && trimmed !== rule.name) onRename(rule, trimmed)
        }}
      >
        <Field label="Rule name">
          {(p) => (
            <Input
              {...p}
              data-autofocus
              value={name}
              maxLength={MAX_NAME}
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>
      </form>
    </Dialog>
  )
}

export function DeleteRuleDialog({
  rule,
  busy,
  onClose,
  onDelete,
}: {
  rule: AlertRule | null
  busy: boolean
  onClose: () => void
  onDelete: (rule: AlertRule) => void
}) {
  return (
    <Dialog
      open={rule !== null}
      onClose={busy ? noop : onClose}
      size="sm"
      title={`Delete “${rule?.name ?? ''}”?`}
      description="Its looks are deleted with it. Alerts it handled go back to the other rules. This can't be undone."
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" busy={busy} onClick={() => rule && onDelete(rule)}>
            Delete rule
          </Button>
        </>
      }
    />
  )
}
