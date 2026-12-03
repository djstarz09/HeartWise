from pathlib import Path
from datetime import datetime, timezone
from io import BytesIO
from email.message import EmailMessage
import os
import smtplib

from dotenv import load_dotenv
import joblib
import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, EmailStr
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle

app = FastAPI(title="HeartWise Prediction API", version="1.1.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")
MODEL_PATH = BASE_DIR / "backend" / "models" / "model.pkl"
SCALER_PATH = BASE_DIR / "backend" / "models" / "scaler.pkl"
FEATURES = ["age", "sex", "cp", "trestbps", "chol", "fbs", "restecg", "thalachh", "exang", "oldpeak", "slope", "ca", "thal"]
FIELD_LABELS = {
    "age": ("Age", "years"), "sex": ("Sex", ""), "cp": ("Chest pain type", ""),
    "trestbps": ("Resting blood pressure", "mmHg"), "chol": ("Serum cholesterol", "mg/dL"),
    "fbs": ("Fasting blood sugar > 120 mg/dL", ""), "restecg": ("Resting ECG result", ""),
    "thalachh": ("Maximum heart rate achieved", "bpm"), "exang": ("Exercise-induced angina", ""),
    "oldpeak": ("ST depression (oldpeak)", ""), "slope": ("Peak exercise ST slope", ""),
    "ca": ("Major vessels (0–3)", ""), "thal": ("Thalassemia code", ""),
}
_model = None
_scaler = None

class PredictionRequest(BaseModel):
    features: dict = Field(..., description="The 13 fields used by the original emp.ipynb notebook")

class EmailReportRequest(PredictionRequest):
    recipient_email: EmailStr


def load_artifacts():
    global _model, _scaler
    if _model is None:
        if not MODEL_PATH.exists():
            raise HTTPException(status_code=503, detail="model.pkl is missing from backend/models.")
        _model = joblib.load(MODEL_PATH)
    if _scaler is None:
        if not SCALER_PATH.exists():
            raise HTTPException(status_code=503, detail="scaler.pkl is missing. Run the final export cell in emp.ipynb to save the StandardScaler used during training, then copy it into backend/models/.")
        _scaler = joblib.load(SCALER_PATH)
    return _model, _scaler


def calculate_prediction(features: dict):
    missing = [name for name in FEATURES if name not in features]
    if missing:
        raise HTTPException(status_code=422, detail=f"Missing required fields: {', '.join(missing)}")
    try:
        row = np.asarray([[float(features[name]) for name in FEATURES]], dtype=float)
        if not np.all(np.isfinite(row)):
            raise ValueError("All feature values must be finite numbers.")
    except (TypeError, ValueError) as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    model, scaler = load_artifacts()
    try:
        scaled = scaler.transform(row)
        prediction = int(np.asarray(model.predict(scaled)).reshape(-1)[0])
        probability = None
        if hasattr(model, "predict_proba"):
            try:
                probability = float(model.predict_proba(scaled)[0][1])
            except Exception:
                probability = None
        return {
            "prediction": prediction,
            "label": "Heart Disease" if prediction == 1 else "No Heart Disease",
            "probability": probability,
            "model": "CatBoost + XGBoost + SVM Stacking Classifier (Random Forest final estimator)",
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "features": {name: float(features[name]) for name in FEATURES},
            "message": "Educational/research output only. This is not a medical diagnosis."
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Prediction failed: {type(exc).__name__}: {exc}")


def make_pdf(report: dict) -> BytesIO:
    buffer = BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=A4, rightMargin=18*mm, leftMargin=18*mm, topMargin=17*mm, bottomMargin=17*mm)
    styles = getSampleStyleSheet()
    title = ParagraphStyle("ReportTitle", parent=styles["Title"], alignment=TA_CENTER, textColor=colors.HexColor("#243b63"), fontSize=20, spaceAfter=5)
    subtitle = ParagraphStyle("SubTitle", parent=styles["Normal"], alignment=TA_CENTER, textColor=colors.HexColor("#64748b"), fontSize=9, spaceAfter=14)
    story = [Paragraph("HeartWise — Prediction Report", title), Paragraph("Cardiovascular indicator assessment · Educational research report", subtitle)]
    result_data = [["Prediction result", report["label"]], ["Model", report["model"]], ["Generated (UTC)", report["generated_at"]]]
    if report.get("probability") is not None:
        result_data.append(["Model probability for class 1", f"{report['probability']*100:.2f}%"])
    summary = Table(result_data, colWidths=[58*mm, 112*mm])
    summary.setStyle(TableStyle([
        ("BACKGROUND", (0,0), (0,-1), colors.HexColor("#eef2ff")), ("TEXTCOLOR", (0,0), (0,-1), colors.HexColor("#263b63")),
        ("GRID", (0,0), (-1,-1), .4, colors.HexColor("#dbe3ef")), ("VALIGN", (0,0), (-1,-1), "MIDDLE"),
        ("FONTNAME", (0,0), (-1,-1), "Helvetica"), ("FONTSIZE", (0,0), (-1,-1), 9),
        ("LEFTPADDING", (0,0), (-1,-1), 8), ("RIGHTPADDING", (0,0), (-1,-1), 8),
        ("TOPPADDING", (0,0), (-1,-1), 7), ("BOTTOMPADDING", (0,0), (-1,-1), 7),
    ]))
    story += [summary, Spacer(1, 12), Paragraph("Patient input parameters", styles["Heading2"])]
    rows = [["Parameter", "Value", "Unit"]]
    for key in FEATURES:
        label, unit = FIELD_LABELS[key]
        value = report["features"][key]
        if key == "sex": value = "Male" if int(value) == 1 else "Female"
        elif key in ("fbs", "exang"): value = "Yes" if int(value) == 1 else "No"
        rows.append([label, str(value), unit or "—"])
    table = Table(rows, colWidths=[85*mm, 42*mm, 43*mm], repeatRows=1)
    table.setStyle(TableStyle([
        ("BACKGROUND", (0,0), (-1,0), colors.HexColor("#243b63")), ("TEXTCOLOR", (0,0), (-1,0), colors.white),
        ("GRID", (0,0), (-1,-1), .35, colors.HexColor("#dbe3ef")), ("ROWBACKGROUNDS", (0,1), (-1,-1), [colors.white, colors.HexColor("#f8fafc")]),
        ("FONTNAME", (0,0), (-1,0), "Helvetica-Bold"), ("FONTNAME", (0,1), (-1,-1), "Helvetica"),
        ("FONTSIZE", (0,0), (-1,-1), 9), ("LEFTPADDING", (0,0), (-1,-1), 8),
        ("TOPPADDING", (0,0), (-1,-1), 6), ("BOTTOMPADDING", (0,0), (-1,-1), 6),
    ]))
    story += [table, Spacer(1, 14), Paragraph("Important notice", styles["Heading3"]),
              Paragraph("This report contains the output of a machine-learning model for educational and research purposes only. It is not a medical diagnosis, a clinical risk assessment, or a substitute for professional medical advice. Do not use it to make treatment decisions. Consult a qualified healthcare professional for health concerns.", styles["BodyText"])]
    doc.build(story)
    buffer.seek(0)
    return buffer


@app.get("/api/health")
def health():
    return {"status": "ok", "model_file_present": MODEL_PATH.exists(), "scaler_file_present": SCALER_PATH.exists(), "model_file": MODEL_PATH.name, "scaler_file": SCALER_PATH.name}

@app.post("/api/predict")
def predict(payload: PredictionRequest):
    return calculate_prediction(payload.features)

@app.post("/api/report/pdf")
def download_report(payload: PredictionRequest):
    report = calculate_prediction(payload.features)
    pdf = make_pdf(report)
    filename = "HeartWise_Prediction_Report.pdf"
    return StreamingResponse(pdf, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{filename}"'})

@app.post("/api/report/email")
def email_report(payload: EmailReportRequest):
    report = calculate_prediction(payload.features)
    pdf = make_pdf(report)
    host = os.getenv("SMTP_HOST")
    port = int(os.getenv("SMTP_PORT", "587"))
    username = os.getenv("SMTP_USERNAME")
    password = os.getenv("SMTP_PASSWORD")
    sender = os.getenv("SMTP_FROM", username or "")
    if not all([host, username, password, sender]):
        raise HTTPException(status_code=503, detail="Email is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USERNAME, SMTP_PASSWORD and SMTP_FROM in the backend environment.")
    message = EmailMessage()
    message["Subject"] = "Your HeartWise prediction report"
    message["From"] = sender
    message["To"] = str(payload.recipient_email)
    message.set_content("Hello,\n\nAttached is your HeartWise prediction report with the model result and all 13 input parameters.\n\nPlease note: this is an educational/research output, not a medical diagnosis.\n")
    message.add_attachment(pdf.getvalue(), maintype="application", subtype="pdf", filename="HeartWise_Prediction_Report.pdf")
    try:
        with smtplib.SMTP(host, port, timeout=20) as server:
            server.starttls()
            server.login(username, password)
            server.send_message(message)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Could not send email: {type(exc).__name__}: {exc}")
    return {"status": "sent", "recipient": str(payload.recipient_email), "message": "Prediction report emailed successfully."}
