// Save-as-theme modal dialog for WidgetStylePanel.

import { Button, Dialog, Field, Input } from '@ferrocast/ui'

export function WidgetStyleSaveDialog({
  open,
  saving,
  saveName,
  saveError,
  formId,
  onClose,
  onSaveNameChange,
  onSubmit,
}: {
  open: boolean
  saving: boolean
  saveName: string
  saveError: string | null
  formId: string
  onClose: () => void
  onSaveNameChange: (name: string) => void
  onSubmit: () => void
}) {
  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!saving) onClose()
      }}
      size="sm"
      title="Save as my theme"
      description="Save this Look, style variant, and customisations to reuse on any widget."
      footer={
        <>
          <Button type="button" variant="ghost" disabled={saving} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save theme'}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(e) => {
          e.preventDefault()
          onSubmit()
        }}
      >
        <Field label="Theme name" error={saveError}>
          {(p) => (
            <Input
              {...p}
              data-autofocus
              value={saveName}
              maxLength={60}
              placeholder="e.g. Sunset glass"
              disabled={saving}
              onChange={(e) => onSaveNameChange(e.target.value)}
            />
          )}
        </Field>
      </form>
    </Dialog>
  )
}
