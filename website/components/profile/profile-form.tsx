'use client'

/** Validates and submits customer-owned profile changes through the profile adapter. */
import { useState } from 'react'
import { AlertCircle, Check } from 'lucide-react'
import { useAuth } from '@/components/providers/auth-provider'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { ApiError } from '@/lib/api/http'
import { updateProfile, validateProfile } from '@/lib/api/profile'
import type { ContactPreferences, CustomerProfile, ProfileUpdateInput } from '@/lib/types'

const preferenceOptions: { key: keyof ContactPreferences; label: string; description: string }[] = [
  { key: 'orderUpdatesByEmail', label: 'Order updates by email', description: 'Reservation and pickup reminders.' },
  { key: 'orderUpdatesBySms', label: 'Order updates by text', description: 'Requires a phone number.' },
  { key: 'seasonalNews', label: 'Seasonal news', description: 'Opening dates and new varieties, a few times a year.' },
]

export function ProfileForm({
  profile,
  onSaved,
}: {
  profile: CustomerProfile
  onSaved: (profile: CustomerProfile) => void
}) {
  const { session } = useAuth()
  const [values, setValues] = useState<ProfileUpdateInput>({
    displayName: profile.displayName,
    phoneNumber: profile.phoneNumber,
    contactPreferences: profile.contactPreferences,
  })
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)

  function update(patch: Partial<ProfileUpdateInput>) {
    setValues((current) => ({ ...current, ...patch }))
    setSaved(false)
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)
    setSaved(false)
    const errors = validateProfile(values)
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) return

    setSaving(true)
    try {
      const updated = await updateProfile(session, values)
      onSaved(updated)
      setSaved(true)
    } catch (caught) {
      if (caught instanceof ApiError && caught.details.fieldErrors) setFieldErrors(caught.details.fieldErrors)
      setFormError(caught instanceof Error ? caught.message : 'Saving failed. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6 rounded-xl border bg-card p-5 sm:p-6">
      <div className="flex flex-col gap-2">
        <Label htmlFor="profile-email">Email</Label>
        <Input id="profile-email" value={profile.email} readOnly disabled aria-describedby="profile-email-hint" className="h-10" />
        <p id="profile-email-hint" className="text-xs text-muted-foreground">
          Managed by Hollybrook staff. Contact the lot to change it.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="profile-name">Display name</Label>
        <Input
          id="profile-name"
          autoComplete="name"
          value={values.displayName}
          onChange={(event) => update({ displayName: event.target.value })}
          aria-invalid={Boolean(fieldErrors.displayName) || undefined}
          aria-describedby={fieldErrors.displayName ? 'profile-name-error' : undefined}
          className="h-10"
        />
        {fieldErrors.displayName && (
          <p id="profile-name-error" className="text-sm text-destructive">
            {fieldErrors.displayName}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="profile-phone">Phone number</Label>
        <Input
          id="profile-phone"
          type="tel"
          autoComplete="tel"
          placeholder="+1 555 010 2030"
          value={values.phoneNumber}
          onChange={(event) => update({ phoneNumber: event.target.value })}
          aria-invalid={Boolean(fieldErrors.phoneNumber) || undefined}
          aria-describedby={fieldErrors.phoneNumber ? 'profile-phone-error' : undefined}
          className="h-10"
        />
        {fieldErrors.phoneNumber && (
          <p id="profile-phone-error" className="text-sm text-destructive">
            {fieldErrors.phoneNumber}
          </p>
        )}
      </div>

      <fieldset className="flex flex-col gap-4">
        <legend className="mb-3 font-serif text-lg font-semibold">Contact preferences</legend>
        {preferenceOptions.map((option) => {
          const id = `pref-${option.key}`
          return (
            <div key={option.key} className="flex items-start justify-between gap-4">
              <div className="flex flex-col gap-0.5">
                <Label htmlFor={id}>{option.label}</Label>
                <p className="text-xs text-muted-foreground">{option.description}</p>
              </div>
              <Switch
                id={id}
                checked={values.contactPreferences[option.key]}
                onCheckedChange={(checked) =>
                  update({ contactPreferences: { ...values.contactPreferences, [option.key]: checked } })
                }
              />
            </div>
          )
        })}
      </fieldset>

      {formError && (
        <Alert variant="destructive">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      )}

      <div className="flex items-center justify-end gap-4">
        <p aria-live="polite" className="text-sm">
          {saved && (
            <span className="flex items-center gap-1.5 font-medium text-primary">
              <Check aria-hidden="true" className="size-4" />
              Profile saved
            </span>
          )}
        </p>
        <Button type="submit" className="h-10 px-5" disabled={saving}>
          {saving && <Spinner aria-hidden="true" />}
          {saving ? 'Saving…' : 'Save Profile'}
        </Button>
      </div>
    </form>
  )
}
