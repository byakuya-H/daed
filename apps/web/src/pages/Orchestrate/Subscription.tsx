import type {ClashGroupDraft, NodeLatencyProbeResult, SubscriptionNodeRef} from '~/apis';
import type { QRCodeModalRef } from '~/components/QRCodeModal'
import type { Policy, SubscriptionsQuery  } from '~/schemas/gql/graphql'
import { Droppable } from '@hello-pangea/dnd'
import dayjs from 'dayjs'
import { CloudCog, CloudUpload, Download, Eye, Gauge, Pencil } from 'lucide-react'
import { Fragment, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import {
  
  
  
  fetchClashProfilePreview,
  fetchSubscriptionNodes,
  useCreateGroupMutation,
  useGroupAddNodesMutation,
  useGroupsQuery,
  useImportSubscriptionsMutation,
  useRemoveSubscriptionsMutation,
  useSubscriptionsQuery,
  useTagSubscriptionMutation,
  useUpdateSubscriptionCronMutation,
  useUpdateSubscriptionLinkMutation,
  useUpdateSubscriptionsMutation
} from '~/apis'
import { ClashProfilePreviewModal } from '~/components/ClashProfilePreviewModal'
import { DraggableResourceBadge } from '~/components/DraggableResourceBadge'
import { EditSubscriptionFormModal } from '~/components/EditSubscriptionFormModal'
import { ImportResourceFormModal } from '~/components/ImportResourceFormModal'
import { QRCodeModal } from '~/components/QRCodeModal'
import { Section } from '~/components/Section'
import { SortableSubscriptionCard } from '~/components/SortableSubscriptionCard'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '~/components/ui/accordion'
import { Button } from '~/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '~/components/ui/dialog'
import { SimpleTooltip } from '~/components/ui/tooltip'
import { UpdateSubscriptionAction } from '~/components/UpdateSubscriptionAction'
import { useGQLQueryClient } from '~/contexts'
import { useDisclosure } from '~/hooks'
import { cn } from '~/lib/utils'
import { daeGroupName } from '~/utils/dae-name'
import { formatLatencyLabel } from '~/utils/latency'

export function SubscriptionResource({
  sortedSubscriptions,
  nodeLatencies,
  testingLatencies,
  lastLatencyProbeAt,
  onTestAllNodeLatencies,
}: {
  sortedSubscriptions: SubscriptionsQuery['subscriptions']
  nodeLatencies?: Record<string, NodeLatencyProbeResult>
  testingLatencies?: boolean
  lastLatencyProbeAt?: string | null
  onTestAllNodeLatencies: () => Promise<void>
}) {
  const { t } = useTranslation()

  const [openedQRCodeModal, { open: openQRCodeModal, close: closeQRCodeModal }] = useDisclosure(false)
  const [
    openedImportSubscriptionFormModal,
    { open: openImportSubscriptionFormModal, close: closeImportSubscriptionFormModal },
  ] = useDisclosure(false)
  const [
    openedEditSubscriptionFormModal,
    { open: openEditSubscriptionFormModal, close: closeEditSubscriptionFormModal },
  ] = useDisclosure(false)
  const [previewLink, setPreviewLink] = useState('')
  const [previewTag, setPreviewTag] = useState('')
  const [openedClashPreviewModal, { open: openClashPreviewModal, close: closeClashPreviewModal }] = useDisclosure(false)
  const [editingSubscription, setEditingSubscription] = useState<{
    id: string
    link: string
    tag: string
    cronExp: string
    cronEnable: boolean
  }>()
  const gqlClient = useGQLQueryClient()
  const { data: groupsQuery } = useGroupsQuery()
  const createGroupMutation = useCreateGroupMutation()
  const groupAddNodesMutation = useGroupAddNodesMutation()
  const [pendingGroups, setPendingGroups] = useState<{ tag: string; subID: string; drafts: ClashGroupDraft[] }[]>([])
  const [openedCreateGroupsModal, { open: openCreateGroupsModal, close: closeCreateGroupsModal }] = useDisclosure(false)
  const qrCodeModalRef = useRef<QRCodeModalRef>(null)
  const { refetch: refetchSubscriptions } = useSubscriptionsQuery()
  const removeSubscriptionsMutation = useRemoveSubscriptionsMutation()
  const importSubscriptionsMutation = useImportSubscriptionsMutation()
  const updateSubscriptionsMutation = useUpdateSubscriptionsMutation()
  const updateSubscriptionLinkMutation = useUpdateSubscriptionLinkMutation()
  const tagSubscriptionMutation = useTagSubscriptionMutation()

  const updateSubscriptionCronMutation = useUpdateSubscriptionCronMutation()

  return (
    <Section
      title={t('subscription')}
      icon={<CloudCog className="h-5 w-5" />}
      iconPlus={<CloudUpload className="h-4 w-4" />}
      onCreate={openImportSubscriptionFormModal}
      bordered
      actions={
        <Fragment>
          {sortedSubscriptions.length > 0 && (
            <SimpleTooltip
              label={
                lastLatencyProbeAt
                  ? t('latency.testAllNodesWithStatus', {
                      time: dayjs(lastLatencyProbeAt).format('HH:mm:ss'),
                      count: Object.keys(nodeLatencies || {}).length,
                    })
                  : t('latency.testAllNodes')
              }
            >
              <Button
                variant="ghost"
                size="icon"
                onClick={() => {
                  onTestAllNodeLatencies().catch((error) => {
                    console.error('Failed to test node latencies', error)
                    toast.error(error instanceof Error ? error.message : t('latency.unavailable'))
                  })
                }}
                loading={testingLatencies}
              >
                <Gauge className="h-4 w-4" />
              </Button>
            </SimpleTooltip>
          )}
          {sortedSubscriptions.length > 2 && (
            <SimpleTooltip label={t('actions.updateAll')}>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => {
                  updateSubscriptionsMutation.mutate(sortedSubscriptions.map(({ id }) => id))
                }}
                loading={updateSubscriptionsMutation.isPending}
              >
                <Download className="h-4 w-4" />
              </Button>
            </SimpleTooltip>
          )}
        </Fragment>
      }
    >
      <Droppable droppableId="subscription-list" type="SUBSCRIPTION">
        {(provided, snapshot) => (
          <div
            ref={provided.innerRef}
            {...provided.droppableProps}
            className={cn('flex flex-col gap-3 min-h-[100px]', snapshot.isDraggingOver && 'bg-primary/5 rounded-lg')}
          >
            {sortedSubscriptions.map(
              ({ id: subscriptionID, tag, link, updatedAt, cronExp, cronEnable, nodes }, index) => (
                <SortableSubscriptionCard
                  key={subscriptionID}
                  id={`subscription-${subscriptionID}`}
                  index={index}
                  name={tag || link}
                  leftSection={`${nodes.edges.length} ${t('node')}`}
                  actions={
                    <Fragment>
                      <SimpleTooltip label={t('actions.edit')}>
                        <Button
                          variant="ghost"
                          size="xs"
                          className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground"
                          onClick={() => {
                            setEditingSubscription({
                              id: subscriptionID,
                              link,
                              tag: tag || '',
                              cronExp,
                              cronEnable,
                            })
                            openEditSubscriptionFormModal()
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      </SimpleTooltip>
                      <SimpleTooltip label={t('actions.viewQRCode')}>
                        <Button
                          variant="ghost"
                          size="xs"
                          className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground"
                          onClick={() => {
                            qrCodeModalRef.current?.setProps({
                              name: tag!,
                              link,
                            })
                            openQRCodeModal()
                          }}
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                      </SimpleTooltip>
                      <UpdateSubscriptionAction id={subscriptionID} loading={updateSubscriptionsMutation.isPending} />
                    </Fragment>
                  }
                  onRemove={() => removeSubscriptionsMutation.mutate([subscriptionID])}
                >
                  <div className="flex flex-wrap items-center gap-2 text-xs opacity-70">
                    <span>{dayjs(updatedAt).format('YYYY-MM-DD HH:mm:ss')}</span>
                    {cronEnable && (
                      <span className="inline-flex items-center gap-1 text-primary">
                        <span>⏱</span>
                        <span>{cronExp}</span>
                      </span>
                    )}
                  </div>

                  <Spoiler label={link} showLabel={t('actions.show sensitive')} hideLabel={t('actions.hide')} />

                  <Accordion type="single" collapsible className="w-full mt-2">
                    <AccordionItem value="node" className="border-none">
                      <AccordionTrigger className="text-xs py-1 hover:no-underline">
                        {t('actions.show content')}
                      </AccordionTrigger>
                      <AccordionContent>
                        <Droppable droppableId={`subscription-${subscriptionID}-nodes`} type="NODE" isDropDisabled>
                          {(droppableProvided) => (
                            <div
                              ref={droppableProvided.innerRef}
                              {...droppableProvided.droppableProps}
                              className="flex flex-wrap gap-2 pt-2"
                            >
                              {nodes.edges.map(({ id, name }, nodeIndex) => (
                                <DraggableResourceBadge
                                  key={id}
                                  id={`subscription-node-${id}`}
                                  index={nodeIndex}
                                  name={name}
                                  meta={formatLatencyLabel(nodeLatencies?.[id], t)}
                                >
                                  {name}
                                </DraggableResourceBadge>
                              ))}
                              {droppableProvided.placeholder}
                            </div>
                          )}
                        </Droppable>
                      </AccordionContent>
                    </AccordionItem>
                  </Accordion>
                </SortableSubscriptionCard>
              ),
            )}
            {provided.placeholder}
          </div>
        )}
      </Droppable>

      <QRCodeModal ref={qrCodeModalRef} opened={openedQRCodeModal} onClose={closeQRCodeModal} />

      <Dialog open={openedCreateGroupsModal} onOpenChange={(open) => !open && closeCreateGroupsModal()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('clashPreview.createGroupsTitle')}</DialogTitle>
            <p className="mt-1 text-sm text-muted-foreground">{t('clashPreview.createGroupsHint')}</p>
          </DialogHeader>
          <div className="max-h-64 space-y-1 overflow-auto text-sm">
            {pendingGroups.flatMap((batch) =>
              batch.drafts.map((draft) => (
                <div
                  key={`${batch.tag}-${draft.name}`}
                  className="flex items-center justify-between gap-2 rounded border px-2 py-1"
                >
                  <span className="break-all">{daeGroupName(batch.tag, draft.name)}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {draft.policy} · {t('clashPreview.members', { count: draft.memberCount })}
                  </span>
                </div>
              )),
            )}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={closeCreateGroupsModal}>
              {t('clashPreview.createGroupsSkip')}
            </Button>
            <Button
              loading={createGroupMutation.isPending || groupAddNodesMutation.isPending}
              onClick={async () => {
                const existing = new Set((groupsQuery?.groups ?? []).map((group) => group.name))
                const uniqueName = (base: string) => {
                  let name = base
                  let n = 2
                  while (existing.has(name)) name = `${base} (${n++})`
                  existing.add(name)
                  return name
                }
                let created = 0
                let unmatched = 0
                for (const batch of pendingGroups) {
                  // Bind concrete node IDs instead of a subscription regex: the
                  // group then holds exactly the members listed by the Clash
                  // profile, and re-importing the subscription cannot silently
                  // pull new nodes into it.
                  const nodes: SubscriptionNodeRef[] = await fetchSubscriptionNodes(gqlClient, batch.subID)
                  const idByName = new Map(nodes.map((node) => [node.name, node.id] as const))
                  for (const draft of batch.drafts) {
                    const { createGroup } = await createGroupMutation.mutateAsync({
                      name: uniqueName(daeGroupName(batch.tag, draft.name)),
                      // Draft policies are already dae policies (min_avg10/random).
                      policy: draft.policy as Policy,
                      policyParams: [],
                    })
                    const nodeIDs = draft.members
                      .map((member) => idByName.get(member))
                      .filter((id): id is string => !!id)
                    unmatched += draft.members.length - nodeIDs.length
                    if (nodeIDs.length > 0) {
                      await groupAddNodesMutation.mutateAsync({ id: createGroup.id, nodeIDs })
                    }
                    created++
                  }
                }
                if (unmatched > 0) {
                  toast.warning(t('clashPreview.membersUnmatched', { count: unmatched }))
                }
                toast.success(t('clashPreview.createGroupsDone', { count: created }))
                setPendingGroups([])
                closeCreateGroupsModal()
              }}
            >
              {t('clashPreview.createGroupsConfirm')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <ClashProfilePreviewModal
        opened={openedClashPreviewModal}
        onClose={closeClashPreviewModal}
        link={previewLink}
        tag={previewTag}
      />

      <ImportResourceFormModal
        title={t('subscription')}
        opened={openedImportSubscriptionFormModal}
        onClose={closeImportSubscriptionFormModal}
        keepOpen={openedClashPreviewModal}
        onPreview={(link, tag) => {
          setPreviewLink(link)
          setPreviewTag(tag)
          openClashPreviewModal()
        }}
        handleSubmit={async (values) => {
          const results = await importSubscriptionsMutation.mutateAsync(
            values.resources.map(({ link, tag }) => ({ link, tag })),
          )
          // Phase 2b: after a successful import, ask once whether the Clash
          // proxy-groups should become daed groups. Nothing is created until the
          // user confirms in the dialog below.
          const batches: { tag: string; subID: string; drafts: ClashGroupDraft[] }[] = []
          for (let i = 0; i < results.length; i++) {
            const result = results[i]?.importSubscription
            const tag = values.resources[i]?.tag ?? ''
            if (!result?.sub?.id) continue
            try {
              const preview = await fetchClashProfilePreview(gqlClient, result.link)
              const drafts = (preview.groupDrafts ?? []).filter((draft) => draft.policy !== '')
              if (drafts.length > 0) batches.push({ tag, subID: result.sub.id, drafts })
            } catch {
              // Not a Clash profile (SIP008/base64) or no preview available.
            }
          }
          if (batches.length > 0) {
            setPendingGroups(batches)
            openCreateGroupsModal()
          }
        }}
      />

      <EditSubscriptionFormModal
        opened={openedEditSubscriptionFormModal}
        onClose={closeEditSubscriptionFormModal}
        subscription={editingSubscription}
        onSubmit={async (values) => {
          // Update subscription link if changed
          if (values.link !== editingSubscription?.link) {
            await updateSubscriptionLinkMutation.mutateAsync({
              id: values.id,
              link: values.link,
            })
          }

          // Update subscription tag if changed
          if (values.tag !== editingSubscription?.tag) {
            await tagSubscriptionMutation.mutateAsync({
              id: values.id,
              tag: values.tag,
            })
          }

          // Update subscription cron if changed
          if (
            values.cronExp !== editingSubscription?.cronExp ||
            values.cronEnable !== editingSubscription?.cronEnable
          ) {
            await updateSubscriptionCronMutation.mutateAsync({
              id: values.id,
              cronExp: values.cronExp,
              cronEnable: values.cronEnable,
            })
          }

          await refetchSubscriptions()
          closeEditSubscriptionFormModal()
        }}
      />
    </Section>
  )
}

function Spoiler({ label, showLabel, hideLabel }: { label: string; showLabel: string; hideLabel: string }) {
  const [show, setShow] = useState(false)

  return (
    <div>
      {show && <p className="text-sm break-all">{label}</p>}
      <button type="button" className="text-xs text-primary hover:underline" onClick={() => setShow(!show)}>
        {show ? hideLabel : showLabel}
      </button>
    </div>
  )
}
