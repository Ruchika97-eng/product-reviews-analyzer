import { onRequest } from 'firebase-functions/v2/https'

const DEFAULT_MODELS = ['gemini-3.5-flash', 'gemini-2.5-flash']

function buildPrompt(productName, reviews) {
  const title = productName?.trim() ? productName.trim() : 'the product'
  const sampleReviews = reviews.slice(0, 250).map((review, index) => `${index + 1}. ${review}`)

  return `
You are a senior product manager. Analyze customer feedback for ${title}.

Return valid JSON only. Do not return markdown.

Use this exact shape:
{
  "summary": "2-3 sentence executive summary",
  "features": [
    {
      "featureName": "short name",
      "rationale": "why this matters from reviews",
      "impact": "High|Medium|Low with 1 sentence",
      "complexity": "Low|Medium|High",
      "timeToBuild": "estimate in weeks",
      "audienceSize": "Large|Medium|Niche with 1 sentence"
    }
  ],
  "additionalNotes": "optional launch sequencing recommendation"
}

Rules:
- Provide exactly 5 features.
- Prioritize features that can influence the largest audience.
- Weigh user impact, implementation complexity, and estimated delivery time.
- Keep rationale and estimates practical for real product teams.

Customer reviews:
${sampleReviews.join('\n')}
`.trim()
}

function parseGeminiJson(text) {
  if (!text) {
    throw new Error('Gemini returned an empty response.')
  }

  const normalized = text.trim().replace(/^```json/, '').replace(/^```/, '').replace(/```$/, '')

  return JSON.parse(normalized)
}

async function generateWithGemini(apiKey, prompt) {
  const configuredModel = globalThis.process?.env?.GEMINI_MODEL?.trim()
  const modelsToTry = configuredModel ? [configuredModel, ...DEFAULT_MODELS] : DEFAULT_MODELS
  const uniqueModels = [...new Set(modelsToTry)]
  const requestBody = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.3,
      responseMimeType: 'application/json',
    },
  }

  let lastError = ''

  for (const model of uniqueModels) {
    const geminiResponse = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
      },
    )

    if (geminiResponse.ok) {
      const payload = await geminiResponse.json()
      const modelText = payload?.candidates?.[0]?.content?.parts?.[0]?.text
      return parseGeminiJson(modelText)
    }

    const details = await geminiResponse.text()
    lastError = `Model ${model} failed: ${details}`

    if (geminiResponse.status !== 404) {
      break
    }
  }

  throw new Error(`Gemini request failed: ${lastError || 'No compatible model found.'}`)
}

export const analyzeReviews = onRequest(
  { cors: true, region: 'us-central1', maxInstances: 10 },
  async (request, response) => {
    if (request.method !== 'POST') {
      response.status(405).json({ error: 'Only POST is supported.' })
      return
    }

    try {
      const { apiKey, productName, reviews } = request.body ?? {}

      if (!apiKey || typeof apiKey !== 'string') {
        response.status(400).json({ error: 'A Gemini API key is required.' })
        return
      }

      if (!Array.isArray(reviews) || reviews.length === 0) {
        response.status(400).json({ error: 'At least one review is required.' })
        return
      }

      const prompt = buildPrompt(productName, reviews)
      const parsed = await generateWithGemini(apiKey, prompt)

      if (!Array.isArray(parsed?.features) || parsed.features.length !== 5) {
        response
          .status(502)
          .json({ error: 'Gemini response did not include exactly 5 features. Please retry.' })
        return
      }

      response.status(200).json(parsed)
    } catch (error) {
      response.status(500).json({
        error: error instanceof Error ? error.message : 'Unexpected server error.',
      })
    }
  },
)
