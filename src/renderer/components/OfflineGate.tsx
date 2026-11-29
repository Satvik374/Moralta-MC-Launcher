import { useApp } from '@/store/app'
import OfflineLoginModal from '@/components/OfflineLogin'

/**
 * Single offline login gate for every launch path (Dashboard, instance cards,
 * instance detail, server quick-join). The store records the interrupted launch
 * in `pendingLaunch`, and this modal resumes it once a username is entered.
 */
export default function OfflineGate(): JSX.Element {
  const pending = useApp((s) => s.pendingLaunch)
  const cancelPendingLaunch = useApp((s) => s.cancelPendingLaunch)
  const startLaunch = useApp((s) => s.startLaunch)

  return (
    <OfflineLoginModal
      open={Boolean(pending)}
      submitLabel="Play"
      onClose={cancelPendingLaunch}
      onDone={() => {
        // `pending` is captured before the modal clears it via onClose.
        if (pending) void startLaunch(pending.instanceId, pending.server)
      }}
    />
  )
}
