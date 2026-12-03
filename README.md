# HeartWise — website for your original heart disease prediction model

This is the website layer for your uploaded `emp.ipynb` and `model.pkl`. It uses your original CatBoost + XGBoost + SVM `StackingClassifier` with the Random Forest final estimator; it does not train or replace the classifier.

## Features
- Responsive React + Vite dashboard and 13-parameter prediction form.
- FastAPI backend that loads your `model.pkl` and the fitted `StandardScaler` from your notebook.
- After prediction, users can download a PDF containing the model result and all 13 submitted parameters.
- Users can enter an email address to send that same PDF report as an attachment.
- Optional Supabase sign-in and cloud file storage; guest file uploads remain in browser IndexedDB.

## 1. Add the matching scaler from your notebook (required)
Your notebook standardizes all 13 input features using `StandardScaler` before training the stacking classifier. The notebook's final save cell stores only `stacking_model` as `model.pkl`; it does not save the scaler. Therefore, the API must have the exact fitted scaler from that same notebook run.

1. Open `research/emp.ipynb` and run the notebook cells through the model training section (including the cell that creates `scaler`).
2. Run the added final cell titled **Export preprocessing scaler for the HeartWise website**. It creates `scaler.pkl` beside the notebook.
3. Copy that file to `backend/models/scaler.pkl`.

The uploaded original classifier is already included at `backend/models/model.pkl`. Do not rename it to `Hybrid.pkl` or retrain it.

The API health endpoint `/health` reports whether both `model.pkl` and `scaler.pkl` are present. Prediction requests intentionally fail with a clear message if the scaler is missing rather than silently using unscaled values.

## 2. Run locally (Windows PowerShell)
Install Node.js 20+ and Python 3.10 or 3.11.

```powershell
npm install
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r api/requirements.txt
```

Start the backend in one terminal:
```powershell
uvicorn api.index:app --reload --port 8000
```

Start the frontend in a second terminal:
```powershell
npm run dev
```

Create `.env.local` for the frontend and set:
```env
VITE_API_URL=http://127.0.0.1:8000
```
For local email delivery, create a separate `.env` file in the project root (the backend loads it) and add `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, and `SMTP_FROM` from the email section below. Open the Vite URL shown in the terminal (normally `http://localhost:5173`).

## 3. Enable sending PDF reports by email
The app sends the PDF from the backend using SMTP. The recipient enters their email address in the prediction result panel. Configure these variables on the backend host only:

```env
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USERNAME=your-sender@gmail.com
SMTP_PASSWORD=your-google-app-password
SMTP_FROM=your-sender@gmail.com
```

For Gmail, use a Google App Password (requires 2-Step Verification); do not use your normal Google account password. Keep SMTP credentials out of frontend variables, source code, and GitHub; the local `.env` file is git-ignored. On Vercel, add the SMTP variables under Project Settings → Environment Variables. If the Python function deployment cannot support the ML dependencies or outbound SMTP, host the FastAPI backend on a Python service that supports them and set `VITE_API_URL` to that service's HTTPS URL.

## 4. Optional Supabase storage
Guest access works without Supabase. To enable accounts and cloud upload history:
1. Create a Supabase project.
2. Run `supabase/schema.sql` in the Supabase SQL Editor.
3. Enable Email under Authentication → Providers.
4. Add your local and deployed URLs in Authentication → URL Configuration.
5. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local` and your frontend deployment environment. Never expose a service-role key.

## 5. Deploy
1. Push this project folder to GitHub and import it into Vercel.
2. Use build command `npm run build` and output directory `dist`.
3. Ensure both `backend/models/model.pkl` and `backend/models/scaler.pkl` are included in the deployment.
4. Set `VITE_API_URL=/api` if using Vercel API routing, and configure SMTP variables for email delivery.
5. Deploy and check `/api/health`. Both artifact flags must be `true` before trying predictions.

CatBoost + XGBoost + scikit-learn can make serverless Python deployments large or slow. If Vercel build size, timeout, or SMTP restrictions occur, deploy `api/index.py` as a separate FastAPI service and point `VITE_API_URL` to it. Restrict CORS to your website domain for production.

## Notebook input order
`age, sex, cp, trestbps, chol, fbs, restecg, thalachh, exang, oldpeak, slope, ca, thal`.

## Health notice
HeartWise is an educational/research demonstration, not a medical device. It does not diagnose or rule out heart disease and must not be used for treatment or emergency decisions. A qualified healthcare professional should interpret health information.
