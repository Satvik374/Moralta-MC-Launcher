import { useEffect, useState } from 'react'
import { Check, ChevronDown, Copy, ExternalLink, KeyRound, Plus, ShieldCheck, Trash2, UserRound, Wifi } from 'lucide-react'
import { useApp } from '@/store/app'
import { api } from '@/lib/api'
import { ConfirmDialog, EmptyState, Field, Modal, SectionHeader, Spinner } from '@/components/ui'
import { formatDate } from '@/lib/format'
import OfflineLoginModal from '@/components/OfflineLogin'
import type { Account, AuthDeviceCode } from '@shared/types'

export default function Accounts(): JSX.Element {
  const accounts = useApp((s) => s.accounts)
  const refreshAccounts = useApp((s) => s.refreshAccounts)
  const toast = useApp((s) => s.toast)
  const settings = useApp((s) => s.settings)
  const [device, setDevice] = useState<AuthDeviceCode | null>(null)
  const [polling, setPolling] = useState(false)
  const [starting, setStarting] = useState(false)
  const [offlineOpen, setOfflineOpen] = useState(false)
  const [removeTarget, setRemoveTarget] = useState<Account | null>(null)
  const [clientId, setClientId] = useState(settings?.microsoftClientId ?? '')

  useEffect(() => {
    if (!device || !polling) return
    const timer = window.setInterval(async () => {
      try {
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
      } catch (error) {
        setPolling(false)
        setDevice(null)
        toast((error as Error).message, 'error')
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
            <div key={account.id} className={`card account-profile row gap-16 wrap${account.active ? ' is-active' : ''}`}>
              <div className="avatar account-avatar">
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
                <div className="row gap-8 wrap">
                  <span className="strong account-name">{account.name}</span>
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
                      try {
                        await api.accounts.setActive(account.id)
                        await refreshAccounts()
                      } catch (error) {
                        toast((error as Error).message, 'error')
                      }
                    }}
                  >
                    Use this account
                  </button>
                )}
                <button
                  className="icon-btn danger"
                  title={`Remove ${account.name}`}
                  aria-label={`Remove ${account.name}`}
                  onClick={() => setRemoveTarget(account)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="card card-pad mt-24 col gap-12 security-note">
        <div className="row gap-8">
          <ShieldCheck size={17} className="security-icon" />
          <span className="strong">How your tokens are protected</span>
        </div>
        <p className="muted small">
          Sign-in tokens are encrypted with the operating system keystore and stay on this computer. They go only to
          Microsoft and Mojang. Removing an account deletes its tokens immediately.
        </p>
        <details className="advanced-disclosure">
          <summary>
            <ChevronDown size={14} /> Advanced: Microsoft client ID
          </summary>
          <Field
            label="Microsoft client ID"
            hint="Uses the public Xbox Live client by default. Use your own Azure application if you prefer."
          >
            <div className="row gap-8">
              <input className="input mono" value={clientId} onChange={(event) => setClientId(event.target.value)} />
              <button
                className="btn btn-sm"
                onClick={async () => {
                  try {
                    await api.settings.update({ microsoftClientId: clientId })
                    toast('Client ID saved', 'success')
                  } catch (error) {
                    toast((error as Error).message, 'error')
                  }
                }}
              >
                Save
              </button>
            </div>
          </Field>
        </details>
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
          <div className="signin-steps">
            <div className="signin-step">
              <span className="step-number">1</span>
              <div className="grow">
                <div className="strong small">Copy this code</div>
                <div className="signin-code">{device.userCode}</div>
                <div className="row between gap-8 wrap mt-8">
                  <span className="muted small">Expires in {Math.round(device.expiresIn / 60)} minutes</span>
                  <button
                    className="btn btn-sm"
                    onClick={async () => {
                      await navigator.clipboard.writeText(device.userCode).catch(() => undefined)
                      toast('Code copied', 'success')
                    }}
                  >
                    <Copy size={13} /> Copy code
                  </button>
                </div>
              </div>
            </div>
            <div className="signin-step">
              <span className="step-number">2</span>
              <div className="grow col gap-8">
                <div className="strong small">Open the Microsoft sign-in page</div>
                <button className="btn btn-primary btn-block" onClick={() => void api.app.openExternal(device.verificationUri)}>
                  <ExternalLink size={15} /> Open {device.verificationUri.replace('https://', '')}
                </button>
              </div>
            </div>
            <div className="signin-step">
              <span className="step-number">3</span>
              <div className="grow col gap-8">
                <div className="strong small">Approve the sign-in</div>
                <div className="row gap-8 muted small">
                  {polling ? <Spinner size={14} /> : <KeyRound size={14} />}
                  {polling ? 'Waiting for you to approve the sign-in…' : 'Sign-in paused'}
                </div>
              </div>
            </div>
            <p className="muted tiny">
              If Microsoft says device-code sign-in is not enabled, add your own free Azure app registration, enable
              public client flows, and paste its client ID under Advanced on the Accounts page.
            </p>
          </div>
        )}
      </Modal>

      <OfflineLoginModal open={offlineOpen} onClose={() => setOfflineOpen(false)} />
      <ConfirmDialog
        open={Boolean(removeTarget)}
        title="Remove this account?"
        text={`${removeTarget?.name ?? 'This account'} will be signed out. Its saved tokens are deleted from this computer.`}
        confirmLabel="Remove account"
        danger
        onClose={() => setRemoveTarget(null)}
        onConfirm={async () => {
          if (!removeTarget) return
          try {
            await api.accounts.remove(removeTarget.id)
            toast('Account removed', 'success')
            await refreshAccounts()
          } catch (error) {
            toast((error as Error).message, 'error')
          }
        }}
      />
    </div>
  )
}
