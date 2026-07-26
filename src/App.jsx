import { useEffect, useMemo, useState } from 'react'
import { NavLink, Route, Routes } from 'react-router-dom'
import * as XLSX from 'xlsx'
import { VantaNetBackground } from './components/VantaNetBackground.jsx'
import './App.css'

const SUPPORTED_EXTENSIONS = [
  '.csv',
  '.xls',
  '.xlsx',
  '.json',
  '.txt',
  '.md',
  '.tsv',
]

const APP_NAME = 'AI Product Review Analyzer'

const ANALYZE_ENDPOINT = import.meta.env.VITE_ANALYZE_ENDPOINT || '/api/analyzeReviews'

const EXAMPLE_REVIEWS = [
  'Love the product but checkout fails on mobile Safari after adding a discount code.',
  'Please add dark mode — the UI is too bright when I use it at night.',
  'Export to CSV would save our team hours every week. Currently we copy-paste manually.',
  'Search is fast but filters reset when I navigate back. Very frustrating.',
  'Great onboarding. Would love team seats and shared dashboards for our PM org.',
  'Notifications are noisy. Let me choose which events trigger email vs in-app only.',
  'The reporting view is confusing. Need clearer labels and a saved-views feature.',
]

const ANALYZE_STEPS = [
  'Reading customer voice',
  'Clustering themes',
  'Scoring impact vs effort',
  'Preparing roadmap recommendations',
]

function normalizeReviewsFromRows(rows) {
  if (!Array.isArray(rows)) {
    return []
  }

  if (rows.every((row) => typeof row === 'string')) {
    return rows.map((row) => row.trim()).filter(Boolean)
  }

  const preferredKeys = ['review', 'feedback', 'comment', 'text', 'message', 'content']

  return rows
    .map((row) => {
      if (typeof row === 'string') {
        return row.trim()
      }

      if (!row || typeof row !== 'object') {
        return ''
      }

      const keys = Object.keys(row)
      const matchedKey = keys.find((key) =>
        preferredKeys.some((preferred) => key.toLowerCase().includes(preferred)),
      )

      if (matchedKey && typeof row[matchedKey] === 'string') {
        return row[matchedKey].trim()
      }

      const combined = Object.values(row)
        .filter((value) => value !== null && value !== undefined)
        .map((value) => String(value).trim())
        .filter(Boolean)
        .join(' | ')

      return combined
    })
    .filter(Boolean)
}

async function parseReviewFile(file) {
  const extension = file.name.includes('.')
    ? `.${file.name.split('.').pop().toLowerCase()}`
    : ''

  const arrayBuffer = await file.arrayBuffer()

  if (['.xls', '.xlsx', '.csv', '.tsv'].includes(extension)) {
    const workbook = XLSX.read(arrayBuffer, { type: 'array' })
    const firstSheet = workbook.SheetNames[0]

    if (!firstSheet) {
      return []
    }

    const sheet = workbook.Sheets[firstSheet]
    const rows = XLSX.utils.sheet_to_json(sheet, { defval: '' })
    return normalizeReviewsFromRows(rows)
  }

  const text = new TextDecoder().decode(arrayBuffer)

  if (extension === '.json') {
    const parsed = JSON.parse(text)
    if (Array.isArray(parsed)) {
      return normalizeReviewsFromRows(parsed)
    }

    if (Array.isArray(parsed.reviews)) {
      return normalizeReviewsFromRows(parsed.reviews)
    }
  }

  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
}

function getLevelScore(value) {
  const text = String(value || '').toLowerCase()
  if (text.includes('high') || text.includes('large')) return 90
  if (text.includes('medium')) return 60
  if (text.includes('low') || text.includes('niche')) return 35
  return 50
}

function FeatureCard({ feature, index }) {
  const [expanded, setExpanded] = useState(index === 0)
  const impactScore = getLevelScore(feature.impact)
  const complexityScore = getLevelScore(feature.complexity)
  const audienceScore = getLevelScore(feature.audienceSize)
  const netValue = Math.max(10, Math.min(100, Math.round((impactScore + audienceScore) / 2 - complexityScore / 3)))

  return (
    <article className="feature-item">
      <button
        className="feature-head"
        onClick={() => setExpanded((prev) => !prev)}
        type="button"
      >
        <div>
          <p className="feature-rank">#{index + 1} priority bet</p>
          <h3>{feature.featureName}</h3>
        </div>
        <span className="expand-pill">{expanded ? 'Collapse' : 'Expand'}</span>
      </button>

      {expanded && (
        <div className="feature-content">
          <p>{feature.rationale}</p>
          <div className="metric-grid">
            <div>
              <span>Impact score</span>
              <div className="meter">
                <div style={{ width: `${impactScore}%` }} />
              </div>
              <strong>{feature.impact}</strong>
            </div>
            <div>
              <span>Complexity score</span>
              <div className="meter meter-warn">
                <div style={{ width: `${complexityScore}%` }} />
              </div>
              <strong>{feature.complexity}</strong>
            </div>
            <div>
              <span>Audience size</span>
              <div className="meter">
                <div style={{ width: `${audienceScore}%` }} />
              </div>
              <strong>{feature.audienceSize}</strong>
            </div>
            <div>
              <span>Estimated delivery</span>
              <strong>{feature.timeToBuild}</strong>
              <span className="small-muted">Net value score: {netValue}/100</span>
            </div>
          </div>
        </div>
      )}
    </article>
  )
}

function AnalyzerPage() {
  const [productName, setProductName] = useState('')
  const [productDescription, setProductDescription] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [selectedFile, setSelectedFile] = useState(null)
  const [reviewCount, setReviewCount] = useState(0)
  const [reviews, setReviews] = useState([])
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [activeStep, setActiveStep] = useState(0)
  const [isDraggingFile, setIsDraggingFile] = useState(false)
  const [error, setError] = useState('')
  const [analysis, setAnalysis] = useState(null)
  const [sortBy, setSortBy] = useState('priority')

  const fileSupportLabel = useMemo(() => SUPPORTED_EXTENSIONS.join(', '), [])
  const reviewPreview = useMemo(() => reviews.slice(0, 3), [reviews])

  useEffect(() => {
    if (!isAnalyzing) {
      setActiveStep(0)
      return undefined
    }

    const intervalId = setInterval(() => {
      setActiveStep((current) => (current + 1) % ANALYZE_STEPS.length)
    }, 1400)

    return () => clearInterval(intervalId)
  }, [isAnalyzing])

  const sortedFeatures = useMemo(() => {
    const list = [...(analysis?.features || [])]
    if (sortBy === 'impact') {
      return list.sort((a, b) => getLevelScore(b.impact) - getLevelScore(a.impact))
    }
    if (sortBy === 'complexity') {
      return list.sort((a, b) => getLevelScore(a.complexity) - getLevelScore(b.complexity))
    }
    return list
  }, [analysis?.features, sortBy])

  async function processIncomingFile(file) {
    const extractedReviews = await parseReviewFile(file)
    const cleanReviews = extractedReviews.filter((entry) => entry.length > 5)

    if (cleanReviews.length === 0) {
      throw new Error('No meaningful review text found in the uploaded file.')
    }

    setSelectedFile(file)
    setReviews(cleanReviews.slice(0, 800))
    setReviewCount(cleanReviews.length)
  }

  async function handleFileSelect(event) {
    setError('')
    setAnalysis(null)

    const file = event.target.files?.[0]
    if (!file) {
      setSelectedFile(null)
      setReviewCount(0)
      setReviews([])
      return
    }

    try {
      await processIncomingFile(file)
    } catch (parseError) {
      setSelectedFile(null)
      setReviews([])
      setReviewCount(0)
      setError(parseError instanceof Error ? parseError.message : 'Unable to parse file.')
    }
  }

  async function handleDrop(event) {
    event.preventDefault()
    setIsDraggingFile(false)
    const file = event.dataTransfer?.files?.[0]
    if (!file) return

    setError('')
    setAnalysis(null)

    try {
      await processIncomingFile(file)
    } catch (parseError) {
      setSelectedFile(null)
      setReviews([])
      setReviewCount(0)
      setError(parseError instanceof Error ? parseError.message : 'Unable to parse file.')
    }
  }

  async function handleAnalyze(event) {
    event.preventDefault()
    setError('')
    setAnalysis(null)

    if (!apiKey.trim()) {
      setError('Please enter a Gemini API key.')
      return
    }

    if (reviews.length === 0) {
      setError('Upload a file or use the example reviews before running analysis.')
      return
    }

    setIsAnalyzing(true)

    try {
      const response = await fetch(ANALYZE_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          apiKey: apiKey.trim(),
          productName: productName.trim(),
          productDescription: productDescription.trim(),
          reviews,
        }),
      })

      if (!response.ok) {
        const errorPayload = await response.json().catch(() => ({}))
        throw new Error(errorPayload?.error || 'Analysis failed. Please try again.')
      }

      const payload = await response.json()
      setAnalysis(payload)
    } catch (analysisError) {
      setError(
        analysisError instanceof Error
          ? analysisError.message
          : 'Something went wrong while analyzing reviews.',
      )
    } finally {
      setIsAnalyzing(false)
    }
  }

  function loadExampleReviews() {
    setError('')
    setAnalysis(null)
    setSelectedFile(null)
    setReviews(EXAMPLE_REVIEWS.slice(0, 800))
    setReviewCount(EXAMPLE_REVIEWS.length)
  }

  return (
    <main className="page app-page">
      <section className="landing-hero animate-in" aria-label="Landing hero">
        <div className="landing-hero-inner">
          <div className="hero-pill animate-in stagger-1">{APP_NAME}</div>

          <h1 className="landing-title animate-in stagger-2">
            Turn customer feedback into a prioritized product roadmap
          </h1>

          <p className="landing-subtitle animate-in stagger-3">
            Upload review files, let Gemini extract themes, and get five prioritized feature
            bets with impact, complexity, and delivery estimates.
          </p>

          <div className="hero-ctas animate-in stagger-4">
            <a className="cta-primary" href="#analyze">
              Explore analyzer
            </a>
            <a className="cta-secondary" href="#why">
              Learn more
            </a>
          </div>

          <div className="hero-stats hero-stats-light" aria-label="Platform highlights">
            <div>
              <span>Input Formats</span>
              <strong>CSV • Excel • JSON</strong>
            </div>
            <div>
              <span>Output</span>
              <strong>Top 5 feature bets</strong>
            </div>
            <div>
              <span>Privacy</span>
              <strong>API key not stored</strong>
            </div>
          </div>
        </div>
      </section>

      <section className="about-section" id="why">
        <div className="card app-card about-block animate-in stagger-5">
          <h2 className="about-heading">About</h2>
          <p className="about-text">
            This tool helps product managers synthesize review and feedback files into
            actionable feature ideas. Built to pair your data with Gemini for structured
            prioritization—impact, complexity, and time in one place.
          </p>
        </div>

        <div className="card app-card values-grid animate-in stagger-6">
          <article>
            <h3>Quality first</h3>
            <p>
              Recommendations are structured for execution with impact, complexity, and time
              estimates.
            </p>
          </article>
          <article>
            <h3>Privacy</h3>
            <p>
              Your Gemini key is used only in-memory for each request and is never stored.
            </p>
          </article>
          <article>
            <h3>Iterate often</h3>
            <p>
              Upload new feedback anytime so your roadmap stays aligned with what customers
              say today.
            </p>
          </article>
        </div>
      </section>

      <section className="card app-card analyze-section" id="analyze">
        <div className="section-head section-head-spacious">
          <h2>Run analysis</h2>
          <p>
            Add your API key, upload a file or use the sample reviews, then run analysis.
            Your key is never saved.
          </p>
        </div>

        <div className="analyze-top-grid">
          <div className="analyze-panel">
            <h3 className="panel-title">Example formats</h3>
            <p className="panel-lead">
              Name a column <code>review</code>, <code>feedback</code>, or{' '}
              <code>comment</code>, or send a JSON array of strings.
            </p>
            <div className="example-columns">
              <div className="example-card">
                <h4 className="example-card-title">Spreadsheet (CSV)</h4>
                <pre className="example-code" tabIndex={0}>
                  {`review
"The app crashes when I save."
"Love the new dashboard."`}
                </pre>
              </div>
              <div className="example-card">
                <h4 className="example-card-title">JSON</h4>
                <pre className="example-code" tabIndex={0}>
                  {`{
  "reviews": [
    "Great UX.",
    "Need export."
  ]
}`}
                </pre>
              </div>
            </div>
            <button className="ghost-btn ghost-btn-wide" onClick={loadExampleReviews} type="button">
              Use sample reviews (no file upload)
            </button>
          </div>

          <div className="analyze-panel analyze-panel-steps">
            <h3 className="panel-title">What happens when you analyze</h3>
            <p className="panel-lead muted">
              These steps run while Gemini processes your reviews.
            </p>
            <div className="stepper stepper-loose">
              {ANALYZE_STEPS.map((step, index) => (
                <div
                  key={step}
                  className={`step ${isAnalyzing && index === activeStep ? 'is-active' : ''}`}
                >
                  <span>{index + 1}</span>
                  {step}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="form-section">
          <h3 className="panel-title">Your inputs</h3>
          <form className="form-grid form-grid-loose" onSubmit={handleAnalyze}>
            <div className="input-grid">
              <label>
                Product name (optional)
                <input
                  value={productName}
                  onChange={(event) => setProductName(event.target.value)}
                  placeholder="Example: Acme Checkout"
                  type="text"
                />
              </label>

              <label>
                Product description (optional)
                <textarea
                  value={productDescription}
                  onChange={(event) => setProductDescription(event.target.value)}
                  placeholder="Describe your product to help generate better analysis results. Include key features, target audience, or any specific context."
                  rows={3}
                />
              </label>

              <label>
                Gemini API key (in-memory only)
                <input
                  value={apiKey}
                  onChange={(event) => setApiKey(event.target.value)}
                  placeholder="AIza..."
                  type="password"
                  autoComplete="off"
                  spellCheck="false"
                  required
                />
              </label>
            </div>

            <label className="upload-label">
              <span className="upload-label-text">Upload reviews file</span>
              <div
                className={`dropzone dropzone-loose ${isDraggingFile ? 'is-dragging' : ''}`}
                onDragEnter={() => setIsDraggingFile(true)}
                onDragOver={(event) => event.preventDefault()}
                onDragLeave={() => setIsDraggingFile(false)}
                onDrop={handleDrop}
              >
                Drag and drop a file here, or use the file picker below.
              </div>
              <input
                onChange={handleFileSelect}
                type="file"
                accept=".csv,.xls,.xlsx,.json,.txt,.md,.tsv"
              />
              <span className="hint">Supported formats: {fileSupportLabel}</span>
            </label>

            <div className="meta-grid meta-grid-loose">
              <div className="meta-item">
                <span>File</span>
                <strong>{selectedFile?.name || 'No file selected'}</strong>
              </div>
              <div className="meta-item">
                <span>Reviews detected</span>
                <strong>{reviewCount}</strong>
              </div>
            </div>

            {reviewPreview.length > 0 && (
              <div className="preview-list preview-list-loose">
                <p className="preview-heading">Sample lines we will send</p>
                {reviewPreview.map((item, index) => (
                  <div key={index} className="preview-pill">
                    {item}
                  </div>
                ))}
              </div>
            )}

            <button className="primary-btn primary-btn-wide" disabled={isAnalyzing} type="submit">
              {isAnalyzing ? 'Analyzing feedback...' : 'Analyze reviews'}
            </button>
          </form>
        </div>
        {error && <p className="error error-spaced">{error}</p>}
      </section>

      {analysis && (
        <>
          <section className="card app-card result-block animate-in">
            <h2>Executive summary</h2>
            <p className="result-text">{analysis.summary}</p>
          </section>

          <section className="card app-card result-block animate-in">
            <h2>Top 5 features to build</h2>
            <div className="filter-row">
              <span>Sort view:</span>
              <button
                type="button"
                className={sortBy === 'priority' ? 'mini-filter active' : 'mini-filter'}
                onClick={() => setSortBy('priority')}
              >
                PM Priority
              </button>
              <button
                type="button"
                className={sortBy === 'impact' ? 'mini-filter active' : 'mini-filter'}
                onClick={() => setSortBy('impact')}
              >
                Highest Impact
              </button>
              <button
                type="button"
                className={sortBy === 'complexity' ? 'mini-filter active' : 'mini-filter'}
                onClick={() => setSortBy('complexity')}
              >
                Lowest Complexity
              </button>
            </div>
            <div className="feature-list">
              {sortedFeatures.map((feature, index) => (
                <FeatureCard key={feature.featureName || index} feature={feature} index={index} />
              ))}
            </div>
          </section>

          {analysis.additionalNotes && (
            <section className="card app-card result-block animate-in">
              <h2>Additional notes</h2>
              <p className="result-text">{analysis.additionalNotes}</p>
            </section>
          )}
        </>
      )}
    </main>
  )
}

function ContactPage() {
  return (
    <main className="page app-page">
      <section className="landing-hero landing-hero-sm animate-in" aria-label="Contact hero">
        <div className="landing-hero-inner">
          <div className="hero-pill">Contact</div>
          <h1 className="landing-title">Developer & contact</h1>
          <p className="landing-subtitle">
            Have questions, feedback, or want customization for your team workflow? Reach
            out directly.
          </p>
        </div>
      </section>

      <section className="card app-card contact-card split animate-in stagger-2">
        <div>
          <h2>Developer</h2>
          <p>
            <strong>Name:</strong> Ruchika Tak
          </p>
          <p>
            <strong>Email:</strong>{' '}
            <a href="mailto:takruchika97@gmail.com">takruchika97@gmail.com</a>
          </p>
          <p>
            <a
              className="linkedin-link"
              href="https://www.linkedin.com/in/ruchikatak/"
              rel="noopener noreferrer"
              target="_blank"
            >
              Connect on LinkedIn — Ruchika Tak
            </a>
          </p>
        </div>
        <div>
          <h2>Focus areas</h2>
          <ul>
            <li>Feature requests and roadmap tuning</li>
            <li>Firebase deployment setup</li>
            <li>Review data ingestion support</li>
          </ul>
        </div>
      </section>
    </main>
  )
}

function App() {
  return (
    <div className="app-shell">
      <VantaNetBackground />
      <header className="top-nav">
        <div className="brand">
          <span className="brand-dot" />
          {APP_NAME}
        </div>
        <nav>
          <NavLink to="/" end>
            Analyzer
          </NavLink>
          <a className="nav-link" href="/#why">
            About
          </a>
          <NavLink to="/developer-contact">Contact</NavLink>
        </nav>
      </header>

      <Routes>
        <Route path="/" element={<AnalyzerPage />} />
        <Route path="/developer-contact" element={<ContactPage />} />
      </Routes>
    </div>
  )
}

export default App
