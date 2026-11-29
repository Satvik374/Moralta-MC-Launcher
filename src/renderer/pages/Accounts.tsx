import { useEffect, useState } from 'react'
import { Check, ExternalLink, KeyRound, Plus, ShieldCheck, Trash2, UserRound, Wifi } from 'lucide-react'
import { useApp } from '@/store/app'
import { api } from '@/lib/api'
import { EmptyState, Field, Modal, SectionHeader, Spinner } from '@/components/ui'
import { formatDate } from '@/lib/format'
import OfflineLoginModal from '@/components/OfflineLogin'
import type { AuthDeviceCode } from '@shared/types'

export default function Accounts(): JSX.Element {
  const accounts = useApp((s) => s.accounts)
  const refreshAccounts = useApp((s) => s.refreshAccounts)
  const toast = useApp((s) => s.toast)
  const settings = useApp((s) => s.settings)
  const [device, setDevice] = useState<AuthDeviceCode | null>(null)
  const [polling, setPolling] = useState(false)
  const [starting, setStarting] = useState(false)
  const [offlineOpen, setOfflineOpen] = useState(false)
  const [clientId, setClientId] = useState(settings?.microsoftClientId ?? '')

  useEffect(() => {
    if (!device || !polling) return
    const timer = window.setInterval(async () => {
      const result = await api.accounts.devicePoll(device.userCode)
      if (result.status === 'success') {
        setPolling(false)
        setDevice(null)
        await refreshAccounts()
        toast(`Signed in as ${result.account?.name}`, 'success')
      } else if (result.status === 'error') {
        setPolling(false)
        setDevice(null)
        await refreshAccounts()
        toast(result.error ?? 'Sign-in failed', 'error')
      }
    }, Math.max(device.interval, 4) * 1000)
    return () => window.clearInterval(timer)
  }, [device, polling, refreshAccounts, toast])

  const startMicrosoft = async (): Promise<void> => {
    setStarting(true)
    try {
      if (clientId !== settings?.microsoftClientId) {
        await api.settings.update({ microsoftClientId: clientId })
      }
      const code = await api.accounts.deviceStart()
      setDevice(code)
      setPolling(true)
      await navigator.clipboard.writeText(code.userCode).catch(() => undefined)
      toast('Code copied — paste it on the Microsoft page', 'info')
    } catch (error) {
      toast((error as Error).message, 'error')
    } finally {
      setStarting(false)
    }
  }

  return (
    <div className="page">
      <SectionHeader
        title="Accounts"
        subtitle="Sign in with Microsoft for online play, or log in offline with just a username — no password needed."
        actions={
          <>
            <button className="btn" onClick={() => setOfflineOpen(true)}>
              <Plus size={14} /> Offline account
            </button>
            <button className="btn btn-primary" disabled={starting} onClick={() => void startMicrosoft()}>
              {starting ? <Spinner size={14} /> : <Wifi size={14} />} Add Microsoft account
            </button>
          </>
        }
      />

      {accounts.length === 0 ? (
        <EmptyState
          icon={<UserRound size={22} />}
          title="No accounts yet"
          text="A Microsoft account unlocks online servers, Realms and skin uploads. An offline account only needs a username and works in singleplayer and on LAN."
          action={
            <div className="row gap-8 mt-8">
              <button className="btn" onClick={() => setOfflineOpen(true)}>
                <Plus size={14} /> Play offline
              </button>
              <button className="btn btn-primary" onClick={() => void startMicrosoft()}>
                Sign in with Microsoft
              </button>
            </div>
          }
        />
      ) : (
        <div className="col gap-12">
          {accounts.map((account) => (
            <div key={account.id} className="card card-pad row gap-16 wrap">
              <div className="avatar" style={{ width: 52, height: 52, borderRadius: 14 }}>
                {account.skinUrl ? (
                  <div
                    className="skin-face"
                    style={{ backgroundImage: `url(${account.skinUrl})`, backgroundSize: '800% 800%' }}
                  />
                ) : (
                  account.name.charAt(0).toUpperCase()
                )}
              </div>
              <div className="grow min-w-0">
                <div className="row gap-8">
                  <span className="strong">{account.name}</span>
                  {account.active && (
                    <span className="badge green">
                      <Check size={10} /> Active
                    </span>
                  )}
                  <span className="badge">{account.type === 'microsoft' ? 'Microsoft' : 'Offline'}</span>
                </div>
                <div className="muted tiny mono truncate">{account.uuid}</div>
                <div className="muted tiny">
                  Added {formatDate(account.createdAt)}
                  {account.expiresAt ? ` · session valid until ${formatDate(account.expiresAt)}` : ''}
                </div>
              </div>
              <div className="row gap-8">
                {!account.active && (
                  <button
                    className="btn btn-sm"
                    onClick={async () => {
                      await api.accounts.setActive(account.id)
                      await refreshAccounts()
                    }}
                  >
                    Use this account
                  </button>
                )}
                <button
                  className="icon-btn danger"
                  onClick={async () => {
                    if (!window.confirm(`Remove ${account.name}?`)) return
                    await api.accounts.remove(account.id)
                    await refreshAccounts()
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="card card-pad mt-24 col gap-12">
        <div className="row gap-8">
          <ShieldCheck size={16} style={{ color: 'var(--green)' }} />
          <span className="strong">How your tokens are protected</span>
        </div>
        <p className="muted small">
          Microsoft refresh and access tokens are encrypted with the operating system keystore (Electron safeStorage) and
          stored only on this computer. Nothing is sent anywhere except to Microsoft and Mojang when you sign in or launch
          the game. You can remove an account at any time and its tokens are deleted immediately.
        </p>
        <Field
          label="Microsoft client ID"
          hint="Uses the public Xbox Live client by default. Point this at your own Azure application if you prefer."
        >
          <div className="row gap-8">
            <input className="input mono" value={clientId} onChange={(event) => setClientId(event.target.value)} />
            <button
              className="btn btn-sm"
              onClick={async () => {
                await api.settings.update({ microsoftClientId: clientId })
                toast('Client ID saved', 'success')
              }}
            >
              Save
            </button>
          </div>
        </Field>
      </div>

      <Modal
        open={Boolean(device)}
        onClose={() => {
          setDevice(null)
          setPolling(false)
        }}
        title="Sign in with Microsoft"
        subtitle="Use the code below on Microsoft's website. The launcher finishes automatically."
        footer={
          <button
            className="btn"
            onClick={() => {
              setDevice(null)
              setPolling(false)
            }}
          >
            Cancel
          </button>
        }
      >
        {device && (
          <div className="col gap-16">
            <div className="card card-pad" style={{ textAlign: 'center' }}>
              <div className="panel-title">Your code</div>
              <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: '0.12em', fontFamily: 'monospace' }}>
                {device.userCode}
              </div>
              <div className="muted small mt-8">Expires in {Math.round(device.expiresIn / 60)} minutes</div>
            </div>
            <button className="btn btn-primary btn-block" onClick={() => void api.app.openExternal(device.verificationUri)}>
              <ExternalLink size={15} /> Open {device.verificationUri.replace('https://', '')}
            </button>
            <div className="row gap-8 muted small">
              {polling ? <Spinner size={14} /> : <KeyRound size={14} />}
              {polling ? 'Waiting for you to approve the sign-in…' : 'Sign-in paused'}
            </div>
            <p className="muted tiny">
              If Microsoft reports that device-code sign-in is not enabled, create your own free Azure app registration,
              enable public client flows, and paste its client ID in the field behind this dialog.
            </p>
          </div>
        )}
      </Modal>

      <OfflineLoginModal open={offlineOpen} onClose={() => setOfflineOpen(false)} />
    </div>
  )
}
