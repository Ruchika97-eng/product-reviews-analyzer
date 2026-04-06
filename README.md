# AI Product Review Analyzer

Professional React app for product managers to turn customer feedback into a prioritized feature plan.

## What It Does

- Accepts Gemini API key in UI and uses it only for the current request (no local storage, no database writes).
- Accepts `.csv`, `.xls`, `.xlsx`, `.json`, `.txt`, `.md`, and `.tsv` review files.
- Uses Gemini to analyze feedback and returns:
  - Executive summary
  - Top 5 features
  - Impact, complexity, build-time estimate, and audience size per feature
- Ready for Firebase Hosting + Google Cloud Functions deployment.

## Architecture

- Frontend: React + Vite
- Backend: Firebase Functions (Google Cloud)
- AI model: Gemini `gemini-2.0-flash` via HTTPS API

## Local Setup

1. Install root dependencies:
   ```bash
   npm install
   ```
2. Install Cloud Function dependencies:
   ```bash
   cd functions && npm install
   ```
3. Start frontend:
   ```bash
   npm run dev
   ```
4. Optional: create `.env` from `.env.example` if you want to point to a custom backend URL.

## Firebase Deployment

1. Install Firebase CLI (if needed):
   ```bash
   npm install -g firebase-tools
   ```
2. Update `.firebaserc` with your project ID.
3. Login and initialize:
   ```bash
   firebase login
   firebase use your-firebase-project-id
   ```
4. Deploy all services:
   ```bash
   npm run deploy:all
   ```

## Security Note

The app does not persist API keys. The key is kept only in memory for the single analysis request and then discarded by normal runtime lifecycle.
