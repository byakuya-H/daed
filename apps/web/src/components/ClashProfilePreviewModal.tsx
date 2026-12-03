import type { ClashCount, ClashDNSDraft, ClashGroupDraft, ClashRoutingDraft } from '~/apis'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { toast } from 'sonner'
import {
  useClashProfilePreviewQuery,
  useCreateDNSMutation,
  useCreateRoutingMutation,
  useDNSsQuery,
  useRoutingsQuery,
  useSelectDNSMutation,
} from '~/apis'
import { Button } from '~/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '~/components/ui/dialog'
import { Input } from '~/components/ui/input'
import {
  ScrollableDialogBody,
  ScrollableDialogContent,
  ScrollableDialogFooter,
  ScrollableDialogHeader,
} from '~/components/ui/scrollable-dialog'
import { daeGroupName } from '~/utils/dae-name'

function CountList({ label, counts }: { label: string; counts: ClashCount[] }) {
  if (counts.length === 0) return null
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="text-muted-foreground">{label}</span>
      {counts.map(({ key, count }) => (
        <span key={key} className="rounded-md border px-2 py-0.5">
          {key} × {count}
        </span>
      ))}
    </div>
  )
}

function GroupDraftList({ drafts }: { drafts: ClashGroupDraft[] }) {
  const { t } = useTranslation()
  if (drafts.length === 0) return null
  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-muted-foreground">
        {t('clashPreview.groupDrafts', { count: drafts.length })}
      </p>
      <div className="space-y-1.5">
        {drafts.map((draft) => (
          <div key={draft.name} className="rounded-md border p-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{draft.name}</span>
              {draft.policy ? (
                <span className="rounded border px-1.5 py-0.5">{draft.policy}</span>
              ) : (
                <span className="rounded border px-1.5 py-0.5 text-destructive">{t('clashPreview.notCreated')}</span>
              )}
              <span className="text-muted-foreground">{t('clashPreview.members', { count: draft.memberCount })}</span>
            </div>
            {draft.warnings.length > 0 && (
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">
                {draft.warnings.map((warning) => (
                  <li key={warning} className="break-all">
                    {warning}
                  </li>
                ))}
              </ul>
            )}
            {draft.skipped.length > 0 && (
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted-foreground">
                {draft.skipped.map((item) => (
                  <li key={item} className="break-all">
                    {item}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

function ReasonList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-muted-foreground">{title}</p>
      <ul className="list-disc space-y-0.5 pl-5 text-xs">
        {items.map((item) => (
          <li key={item} className="break-all">
            {item}
          </li>
        ))}
      </ul>
    </div>
  )
}

const builtinTargets = new Set(['proxy', 'direct', 'block'])

// A large profile (e.g. 9k rules) produces a ~400 KB draft; rendering all of it
// in a <pre> freezes the dialog, so only the head is shown.
const maxPreviewRoutingLines = 200

/**
 * The RoutingA draft is generated without the subscription prefix (the backend
 * does not know the tag). When the user applies it, rewrite every target to the
 * name the groups were created with, so the routing config refers to real
 * groups instead of the raw Clash names.
 */
export function applyTagToRoutingBody(body: string, tag: string) {
  const targetName = (raw: string) => {
    const name = raw.trim()
    if (!name || builtinTargets.has(name)) return name
    return daeGroupName(tag, name)
  }
  return body
    .split('\n')
    .map((line) => {
      if (/^\s*fallback:/.test(line)) {
        const index = line.indexOf('fallback:')
        const head = line.slice(0, index)
        const target = targetName(line.slice(index + 'fallback:'.length))
        return `${head}fallback: ${target}`
      }
      const arrow = line.split(' -> ')
      if (arrow.length !== 2) return line
      return `${arrow[0]} -> ${targetName(arrow[1])}`
    })
    .join('\n')
}

/** Default profile name that does not collide with an existing one. */
function uniqueProfileName(base: string, existing: string[]) {
  const taken = new Set(existing)
  if (!taken.has(base)) return base
  let n = 2
  while (taken.has(`${base} (${n})`)) n++
  return `${base} (${n})`
}

function DNSImportDialog({
  opened,
  onClose,
  draft,
  tag,
}: {
  opened: boolean
  onClose: () => void
  draft?: ClashDNSDraft | null
  tag: string
}) {
  const { t } = useTranslation()
  const { data: dnsQuery } = useDNSsQuery()
  const createDNSMutation = useCreateDNSMutation()
  const selectDNSMutation = useSelectDNSMutation()
  const [name, setName] = useState('')
  const [select, setSelect] = useState(false)

  useEffect(() => {
    if (!opened) return
    setName(
      uniqueProfileName(
        `clash-dns-${tag || 'subscription'}`,
        (dnsQuery?.dnss ?? []).map((item) => item.name),
      ),
    )
    setSelect(false)
  }, [opened, tag, dnsQuery?.dnss])

  const submit = async () => {
    if (!draft?.body) return
    try {
      const result = await createDNSMutation.mutateAsync({ name, dns: draft.body })
      if (select) await selectDNSMutation.mutateAsync({ id: result.createDns.id })
      toast.success(t('clashPreview.created', { name }))
      onClose()
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  return (
    <Dialog open={opened} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('clashPreview.dnsDialogTitle')}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <pre className="max-h-72 overflow-auto rounded-md border bg-muted/30 p-3 text-xs">
            {draft?.body || t('clashPreview.empty')}
          </pre>
          <ul className="space-y-1 text-xs text-muted-foreground">
            <li>
              {t('clashPreview.dns', {
                count: draft?.upstreams.length ?? 0,
                policy: draft?.policyRules ?? 0,
              })}
            </li>
          </ul>
          <ReasonList title={t('clashPreview.skipped')} items={draft?.skipped ?? []} />
          <ReasonList title={t('clashPreview.warnings')} items={draft?.warnings ?? []} />
          <div className="flex flex-col gap-2">
            <label className="text-xs font-medium text-muted-foreground">{t('clashPreview.profileName')}</label>
            <Input value={name} onChange={(event) => setName(event.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <input type="checkbox" checked={select} onChange={(event) => setSelect(event.target.checked)} />
            {t('clashPreview.selectAfterCreate')}
          </label>
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {t('confirmModal.cancel')}
          </Button>
          <Button
            disabled={!draft?.body || name.trim() === ''}
            loading={createDNSMutation.isPending || selectDNSMutation.isPending}
            onClick={submit}
          >
            {t('clashPreview.importDNS')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function RoutingImportDialog({
  opened,
  onClose,
  draft,
  tag,
}: {
  opened: boolean
  onClose: () => void
  draft?: ClashRoutingDraft | null
  tag: string
}) {
  const { t } = useTranslation()
  const { data: routingsQuery } = useRoutingsQuery()
  const createRoutingMutation = useCreateRoutingMutation()
  const [name, setName] = useState('')

  useEffect(() => {
    if (!opened) return
    setName(
      uniqueProfileName(
        `clash-routing-${tag || 'subscription'}`,
        (routingsQuery?.routings ?? []).map((item) => item.name),
      ),
    )
  }, [opened, tag, routingsQuery?.routings])

  const body = draft?.body ? applyTagToRoutingBody(draft.body, tag) : ''
  const lines = body.split('\n').filter((line) => line !== '')
  const truncated = lines.length > maxPreviewRoutingLines

  const submit = async () => {
    if (!body) return
    try {
      await createRoutingMutation.mutateAsync({ name, routing: body })
      toast.success(t('clashPreview.created', { name }))
      onClose()
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  return (
    <Dialog open={opened} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t('clashPreview.routingDialogTitle')}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <pre className="max-h-72 overflow-auto rounded-md border bg-muted/30 p-3 text-xs">
            {body ? lines.slice(0, maxPreviewRoutingLines).join('\n') : t('clashPreview.empty')}
          </pre>
          {truncated && (
            <p className="text-xs text-muted-foreground">
              {t('clashPreview.routingTruncated', { shown: maxPreviewRoutingLines, total: lines.length })}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            {t('clashPreview.routing', {
              matched: draft?.matched ?? 0,
              total: draft?.total ?? 0,
            })}
          </p>
          <CountList label={t('clashPreview.targets')} counts={draft?.targets ?? []} />
          <ReasonList title={t('clashPreview.skipped')} items={draft?.skipped ?? []} />
          <ReasonList title={t('clashPreview.warnings')} items={draft?.warnings ?? []} />
          <div className="flex flex-col gap-2">
            <label className="text-xs font-medium text-muted-foreground">{t('clashPreview.profileName')}</label>
            <Input value={name} onChange={(event) => setName(event.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={onClose}>
            {t('confirmModal.cancel')}
          </Button>
          <Button disabled={!body || name.trim() === ''} loading={createRoutingMutation.isPending} onClick={submit}>
            {t('clashPreview.importRouting')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/**
 * ClashProfilePreviewModal shows the read-only preview of a Clash/Mihomo
 * subscription: node/group/rule counts, group drafts, and the DNS and RoutingA
 * drafts that could be created. Creating a DNS or routing config is a separate
 * confirmation dialog per profile, so nothing is written implicitly.
 */
export function ClashProfilePreviewModal({
  opened,
  onClose,
  link,
  tag = '',
}: {
  opened: boolean
  onClose: () => void
  link: string
  /** Subscription tag, used for group names and default profile names. */
  tag?: string
}) {
  const { t } = useTranslation()
  const { data: preview, error, isLoading } = useClashProfilePreviewQuery(link, opened)
  const [dnsDialogOpen, setDNSDialogOpen] = useState(false)
  const [routingDialogOpen, setRoutingDialogOpen] = useState(false)
  const stacked = dnsDialogOpen || routingDialogOpen

  return (
    <>
      <Dialog open={opened} onOpenChange={(open) => !open && onClose()}>
        <ScrollableDialogContent
          size="xl"
          onInteractOutside={(event) => {
            if (stacked) event.preventDefault()
          }}
          onEscapeKeyDown={(event) => {
            if (stacked) event.preventDefault()
          }}
        >
          <ScrollableDialogHeader>
            <DialogTitle>{t('clashPreview.title')}</DialogTitle>
            <p className="mt-1 break-all text-xs text-muted-foreground">{link}</p>
          </ScrollableDialogHeader>
          <ScrollableDialogBody className="space-y-4">
            {isLoading && <p className="text-sm text-muted-foreground">{t('clashPreview.loading')}</p>}
            {error && <p className="text-sm text-destructive">{(error as Error).message}</p>}
            {preview && (
              <>
                <div className="space-y-2">
                  <CountList label={t('clashPreview.proxies')} counts={preview.proxies} />
                  <CountList label={t('clashPreview.groups')} counts={preview.groups} />
                  <CountList label={t('clashPreview.rules')} counts={preview.rules} />
                </div>
                <GroupDraftList drafts={preview.groupDrafts} />
                <ReasonList title={t('clashPreview.warnings')} items={preview.warnings} />
                <ReasonList title={t('clashPreview.skipped')} items={preview.skipped} />
                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">
                    {t('clashPreview.dns', {
                      count: preview.dns?.upstreams.length ?? 0,
                      policy: preview.dns?.policyRules ?? 0,
                    })}
                  </p>
                  {preview.dns?.body ? (
                    <pre className="max-h-72 overflow-auto rounded-md border bg-muted/30 p-3 text-xs">
                      {preview.dns.body}
                    </pre>
                  ) : (
                    <p className="text-xs text-muted-foreground">{t('clashPreview.empty')}</p>
                  )}
                  <ReasonList title={t('clashPreview.skipped')} items={preview.dns?.skipped ?? []} />
                  <ReasonList title={t('clashPreview.warnings')} items={preview.dns?.warnings ?? []} />
                  <Button size="sm" disabled={!preview.dns?.body} onClick={() => setDNSDialogOpen(true)}>
                    {t('clashPreview.importDNS')}
                  </Button>
                </div>
                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">
                    {t('clashPreview.routing', {
                      matched: preview.routing?.matched ?? 0,
                      total: preview.routing?.total ?? 0,
                    })}
                  </p>
                  {preview.routing?.body ? (
                    <pre className="max-h-72 overflow-auto rounded-md border bg-muted/30 p-3 text-xs">
                      {applyTagToRoutingBody(preview.routing.body, tag)
                        .split('\n')
                        .filter((line) => line !== '')
                        .slice(0, maxPreviewRoutingLines)
                        .join('\n')}
                    </pre>
                  ) : (
                    <p className="text-xs text-muted-foreground">{t('clashPreview.empty')}</p>
                  )}
                  <CountList label={t('clashPreview.targets')} counts={preview.routing?.targets ?? []} />
                  <ReasonList title={t('clashPreview.skipped')} items={preview.routing?.skipped ?? []} />
                  <ReasonList title={t('clashPreview.warnings')} items={preview.routing?.warnings ?? []} />
                  <Button size="sm" disabled={!preview.routing?.body} onClick={() => setRoutingDialogOpen(true)}>
                    {t('clashPreview.importRouting')}
                  </Button>
                </div>
              </>
            )}
          </ScrollableDialogBody>
          <ScrollableDialogFooter className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">{t('clashPreview.actionsHint')}</span>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={!preview?.dns?.body} onClick={() => setDNSDialogOpen(true)}>
                {t('clashPreview.importDNS')}
              </Button>
              <Button size="sm" disabled={!preview?.routing?.body} onClick={() => setRoutingDialogOpen(true)}>
                {t('clashPreview.importRouting')}
              </Button>
            </div>
          </ScrollableDialogFooter>
        </ScrollableDialogContent>
      </Dialog>

      <DNSImportDialog opened={dnsDialogOpen} onClose={() => setDNSDialogOpen(false)} draft={preview?.dns} tag={tag} />
      <RoutingImportDialog
        opened={routingDialogOpen}
        onClose={() => setRoutingDialogOpen(false)}
        draft={preview?.routing}
        tag={tag}
      />
    </>
  )
}
