import { Download } from 'lucide-react'
import { useState } from 'react'
import { useApp } from '../app/context'
import { t } from '../i18n'
import { backupDue, saveBackup, useLastBackup } from '../ledger/backup'
import { Button } from './ui'

/** Shown on the daily screen once a record has gone a week without a backup. Disappears when one is saved. */
export function BackupReminder() {
  const { entries, unitName } = useApp()
  const last = useLastBackup()
  const [saved, setSaved] = useState(false)
  if (saved) return <p className="notice notice-ok" role="status">{t('Cadangan tersimpan. Taruh filenya di Google Drive atau kirim ke HP pengurus lain.', 'Backup saved. Put the file in Google Drive or send it to another committee member’s phone.')}</p>
  const due = entries && last !== null ? backupDue(entries, last) : null
  if (!due) return null
  return (
    <div className="notice notice-action" role="status">
      <p>
        <strong>{t('Simpan cadangan buku.', 'Back up the ledger.')}</strong>{' '}
        {t(`${due.unsaved} catatan hanya ada di HP ini, yang tertua ${due.days} hari lalu. Kalau HP hilang atau rusak, catatan itu ikut hilang.`,
          `${due.unsaved} ${due.unsaved === 1 ? 'record is' : 'records are'} only on this phone, the oldest from ${due.days} days ago. If the phone is lost or breaks, they go with it.`)}
      </p>
      <Button variant="secondary" icon={<Download size={20} aria-hidden />} onClick={async () => { await saveBackup(unitName); setSaved(true) }}>
        {t('Simpan cadangan', 'Save backup')}
      </Button>
    </div>
  )
}
