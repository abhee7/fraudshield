import { useSearchParams } from 'react-router-dom'
import { FileSpreadsheet, FlaskConical, ScanSearch, SquarePen } from 'lucide-react'
import { SectionHeader, Tab, TabList, TabPanel, Tabs } from '@/components/ui'
import { useHealthStatus } from '@/hooks/healthContext'
import BatchUploadPanel from './detect/BatchUploadPanel'
import SingleTransactionPanel from './detect/SingleTransactionPanel'
import StreamSimulatorPanel from './detect/StreamSimulatorPanel'

const TABS = ['single', 'batch', 'stream'] as const
type TabKey = (typeof TABS)[number]

export default function DetectPage() {
  const [params, setParams] = useSearchParams()
  const raw = params.get('tab')
  const tab: TabKey = (TABS as readonly string[]).includes(raw ?? '') ? (raw as TabKey) : 'single'
  const { modelLoaded } = useHealthStatus()
  const modelUnavailable = modelLoaded === false

  const onTab = (v: string) => {
    const next = new URLSearchParams(params)
    if (v === 'single') next.delete('tab')
    else next.set('tab', v)
    setParams(next, { replace: true })
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <SectionHeader
        as="h1"
        eyebrow="Scoring"
        title="Fraud Detection"
        icon={ScanSearch}
        description="Score a single transaction, a CSV batch, or a simulated stream of real held-out test transactions with the trained model. Every prediction is recorded in the transaction history."
      />

      <Tabs value={tab} onValueChange={onTab}>
        <TabList aria-label="Detection mode">
          <Tab value="single" icon={SquarePen}>
            Single transaction
          </Tab>
          <Tab value="batch" icon={FileSpreadsheet}>
            Batch CSV upload
          </Tab>
          <Tab value="stream" icon={FlaskConical}>
            Stream simulator
          </Tab>
        </TabList>
        <TabPanel value="single" keepMounted>
          <SingleTransactionPanel modelUnavailable={modelUnavailable} />
        </TabPanel>
        <TabPanel value="batch" keepMounted>
          <BatchUploadPanel modelUnavailable={modelUnavailable} />
        </TabPanel>
        <TabPanel value="stream" keepMounted>
          <StreamSimulatorPanel modelUnavailable={modelUnavailable} />
        </TabPanel>
      </Tabs>
    </div>
  )
}
