import type { ReactNode } from 'react'
import {
  ArrowRight,
  BookOpen,
  BrainCircuit,
  ChartColumn,
  Cpu,
  Database,
  ExternalLink,
  FileSearch,
  FlaskConical,
  GraduationCap,
  Info,
  Layers,
  Rocket,
  Scale,
  ServerCog,
  ShieldAlert,
  Target,
  type LucideIcon,
} from 'lucide-react'
import { Alert, Badge, Card, CardDescription, CardHeader, CardTitle, SectionHeader, SourceTag } from '@/components/ui'
import { useAsync } from '@/hooks/useAsync'
import { formatPct100, int } from '@/lib/format'
import { api } from '@/services/api'

function Section({ icon: Icon, title, children, id }: { icon: LucideIcon; title: string; children: ReactNode; id: string }) {
  return (
    <Card as="section" aria-labelledby={id} padding="lg">
      <div className="mb-4 flex items-center gap-3">
        <span className="grid size-9 place-items-center rounded-lg bg-primary-500/12 text-primary-300 ring-1 ring-primary-400/25">
          <Icon size={18} aria-hidden="true" />
        </span>
        <h2 id={id} className="text-lg font-semibold tracking-tight text-fg">
          {title}
        </h2>
      </div>
      <div className="space-y-3 text-base leading-relaxed text-pretty text-fg-muted">{children}</div>
    </Card>
  )
}

const PIPELINE: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: Database, title: 'Data', text: 'Load creditcard.csv, validate the 31 columns and class counts, record a SHA-256.' },
  { icon: FileSearch, title: 'EDA', text: 'Class balance, amount and time distributions, correlations, duplicates and outliers.' },
  { icon: Layers, title: 'Pre-processing', text: 'Remove duplicates, stratified train/test split, scale Time and Amount.' },
  { icon: Scale, title: 'Imbalance', text: 'Compare class weights, SMOTE and undersampling per model on a validation split.' },
  { icon: BrainCircuit, title: 'Training', text: 'Logistic Regression, Decision Tree, Random Forest, XGBoost; cross-validated PR-AUC.' },
  { icon: Target, title: 'Threshold & selection', text: 'Tune a recall-weighted (F2) threshold; pick the best model without using accuracy.' },
  { icon: ChartColumn, title: 'Evaluation', text: 'Score once on the held-out test split: precision, recall, F1, ROC-AUC, PR-AUC.' },
  { icon: ServerCog, title: 'Serving', text: 'FastAPI loads the pipeline, scores requests, assigns risk levels and stores results in SQLite.' },
]

const TECH: { title: string; icon: LucideIcon; items: string[] }[] = [
  {
    title: 'Frontend',
    icon: ChartColumn,
    items: ['React 19 + TypeScript', 'Vite', 'Tailwind CSS v4', 'Recharts', 'React Router', 'Axios', 'Lucide icons'],
  },
  {
    title: 'Backend',
    icon: ServerCog,
    items: ['Python · FastAPI', 'Uvicorn', 'Pydantic v2', 'SQLite', 'pytest'],
  },
  {
    title: 'Data science',
    icon: Cpu,
    items: ['pandas · NumPy', 'scikit-learn', 'imbalanced-learn (SMOTE)', 'XGBoost', 'matplotlib · seaborn', 'joblib', 'Jupyter'],
  },
]

export default function AboutPage() {
  // Dataset figures come from the API (eda.json), never hard-coded.
  const stats = useAsync((signal) => api.dashboardStats({ signal }), [])
  const ds = stats.data?.dataset ?? null

  return (
    <div className="space-y-6 animate-fade-in">
      <SectionHeader
        as="h1"
        eyebrow="Project"
        title="About FraudShield"
        icon={Info}
        description="Detect Fraud. Protect Every Transaction. — an academic study of machine-learning fraud detection on real, public credit-card data."
      />

      <Alert tone="warning" title="Academic prototype — not a production security system" icon={GraduationCap}>
        FraudShield was built for learning and demonstration. It is not certified, audited or intended to protect real
        payments, and its predictions must not be used to make decisions about real people or transactions.
      </Alert>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section icon={Target} title="Objective" id="about-objective">
          <p>
            Build an end-to-end, reproducible fraud-detection system: explore a real dataset, train and compare several
            classifiers under extreme class imbalance, choose a model and decision threshold with appropriate metrics, and
            serve it through an API and a web interface that makes every number traceable to its source.
          </p>
        </Section>
        <Section icon={ShieldAlert} title="Problem statement" id="about-problem">
          <p>
            Card fraud is rare compared with legitimate activity, but each missed case is costly. A useful detector must
            catch as many frauds as possible (high recall) while keeping false alarms manageable (precision). Because the
            classes are so unbalanced, accuracy is a misleading yardstick: predicting “legitimate” for everything is almost
            always right and completely useless.
          </p>
        </Section>
      </div>

      <Section icon={Database} title="Dataset" id="about-dataset">
        <p>
          The <span className="text-fg">Credit Card Fraud Detection</span> dataset contains transactions made by European
          cardholders over two days in September 2013. It was collected and analysed during a research collaboration of
          Worldline and the <span className="text-fg">Machine Learning Group of the Université Libre de Bruxelles (ULB)</span>{' '}
          and is distributed on Kaggle under the{' '}
          <a
            className="text-primary-300 underline"
            href="https://opendatacommons.org/licenses/odbl/1-0/"
            target="_blank"
            rel="noreferrer noopener"
          >
            Open Database License (ODbL)
          </a>
          .
        </p>
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-surface-2/70 p-4 ring-1 ring-line ring-inset">
          <SourceTag source="dataset" />
          {ds ? (
            <p className="text-sm text-fg-muted">
              This instance’s copy: <span className="num text-fg">{int(ds.rows)}</span> transactions, of which{' '}
              <span className="num text-fg">{int(ds.fraud)}</span> are fraudulent (
              <span className="num text-fg">{formatPct100(ds.fraud_pct, 3)}</span>).
            </p>
          ) : (
            <p className="text-sm text-fg-subtle">
              {stats.loading ? 'Loading dataset figures…' : 'Dataset figures appear here once the model has been trained.'}
            </p>
          )}
        </div>
        <p>
          Columns: <code className="font-mono text-fg">Time</code> (seconds since the first transaction),{' '}
          <code className="font-mono text-fg">Amount</code>, <code className="font-mono text-fg">V1</code>–
          <code className="font-mono text-fg">V28</code> and the label <code className="font-mono text-fg">Class</code>{' '}
          (1 = fraud).
        </p>
        <Alert tone="info" title="The PCA caveat">
          For confidentiality, the original features were transformed with Principal Component Analysis before release:
          V1–V28 are anonymous components whose real-world meaning is not published. There is no card number, merchant,
          location or customer information, so FraudShield cannot (and does not pretend to) reason about those — its
          inputs are exactly the 30 numeric features of the dataset.
        </Alert>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <a
            className="inline-flex items-center gap-1.5 text-primary-300 hover:underline"
            href="https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud"
            target="_blank"
            rel="noreferrer noopener"
          >
            Kaggle: mlg-ulb/creditcardfraud <ExternalLink size={13} aria-hidden="true" />
          </a>
        </div>
        <p className="text-sm text-fg-subtle">
          <BookOpen size={14} className="mr-1.5 inline align-[-2px]" aria-hidden="true" />
          Andrea Dal Pozzolo, Olivier Caelen, Reid A. Johnson and Gianluca Bontempi. <em>Calibrating Probability with
          Undersampling for Unbalanced Classification.</em> IEEE Symposium Series on Computational Intelligence and Data
          Mining (CIDM), 2015.
        </p>
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section icon={BrainCircuit} title="Machine-learning algorithms" id="about-algos">
          <ul className="space-y-2">
            <li>
              <span className="text-fg">Logistic Regression</span> — a linear, interpretable baseline.
            </li>
            <li>
              <span className="text-fg">Decision Tree</span> — non-linear rules that are easy to inspect.
            </li>
            <li>
              <span className="text-fg">Random Forest</span> — an ensemble of trees that reduces variance.
            </li>
            <li>
              <span className="text-fg">XGBoost</span> — gradient-boosted trees, strong on tabular data.
            </li>
          </ul>
          <p className="text-sm text-fg-subtle">
            Results for every model are on the Model Performance page; nothing on this page is a measured result.
          </p>
        </Section>
        <Section icon={Scale} title="Handling class imbalance" id="about-imbalance">
          <ul className="space-y-2">
            <li>
              <span className="text-fg">Class weighting</span> — penalise mistakes on the rare class more heavily.
            </li>
            <li>
              <span className="text-fg">SMOTE</span> — synthesise minority examples, applied to the training folds only
              (never to evaluation data).
            </li>
            <li>
              <span className="text-fg">Random undersampling</span> — shrink the majority class during training.
            </li>
            <li>
              <span className="text-fg">Threshold tuning</span> — move the decision threshold to favour recall (F2), and
              evaluate with PR-AUC rather than accuracy.
            </li>
          </ul>
        </Section>
      </div>

      <Card as="section" aria-labelledby="about-method" padding="lg">
        <CardHeader>
          <CardTitle as="h2" id="about-method" className="text-lg">
            Methodology
          </CardTitle>
          <CardDescription>From the raw CSV to a served model. The test split is used once, for the final evaluation.</CardDescription>
        </CardHeader>
        <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {PIPELINE.map((step, i) => (
            <li key={step.title} className="relative flex gap-3 rounded-xl bg-surface-2/70 p-4 ring-1 ring-line ring-inset">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary-500/12 text-primary-300 ring-1 ring-primary-400/25">
                <step.icon size={17} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-sm font-semibold text-fg">
                  <span className="num font-mono text-xs text-primary-400">{String(i + 1).padStart(2, '0')}</span>
                  {step.title}
                </p>
                <p className="mt-1 text-sm text-fg-subtle">{step.text}</p>
              </div>
              {(i + 1) % 4 !== 0 ? (
                <ArrowRight
                  size={16}
                  aria-hidden="true"
                  className="absolute top-1/2 -right-3 z-10 hidden -translate-y-1/2 rounded-full bg-surface text-primary-400 ring-1 ring-line xl:block"
                />
              ) : null}
            </li>
          ))}
        </ol>
      </Card>

      <Card as="section" aria-labelledby="about-tech" padding="lg">
        <CardHeader>
          <CardTitle as="h2" id="about-tech" className="text-lg">
            Technologies used
          </CardTitle>
        </CardHeader>
        <div className="grid gap-4 md:grid-cols-3">
          {TECH.map((group) => (
            <div key={group.title} className="rounded-xl bg-surface-2/70 p-4 ring-1 ring-line ring-inset">
              <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-fg">
                <group.icon size={16} className="text-primary-400" aria-hidden="true" />
                {group.title}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {group.items.map((t) => (
                  <Badge key={t} size="md" variant="outline">
                    {t}
                  </Badge>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section icon={Rocket} title="Future scope" id="about-future">
          <ul className="list-disc space-y-1.5 pl-5 marker:text-fg-subtle">
            <li>Validate on newer, non-anonymised data with merchant, device and location signals.</li>
            <li>Cost-sensitive thresholds that weigh the monetary value of each fraud against review cost.</li>
            <li>Explanations per prediction (e.g. SHAP) for analysts.</li>
            <li>Drift monitoring and periodic retraining using analyst-confirmed labels.</li>
            <li>Streaming ingestion, authentication and role-based access for a real deployment.</li>
          </ul>
        </Section>
        <Section icon={FlaskConical} title="What the simulator is (and isn’t)" id="about-sim">
          <p>
            The “simulated stream” replays <span className="text-fg">real rows from the held-out test split</span> through
            the model and stores them with source <code className="font-mono text-fg">simulated</code>. No transaction
            features are invented; simulated records are always labelled as such.
          </p>
        </Section>
      </div>

      <Alert tone="info" title="Disclaimer" icon={GraduationCap}>
        FraudShield is an academic prototype trained on a public, anonymised research dataset. It is not a certified or
        production payment-security system, makes no guarantees about accuracy on other data, and must not be used to
        block, approve or investigate real transactions.
      </Alert>
    </div>
  )
}
