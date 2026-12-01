"""
Deterministic Clinical Snapshot Builder for HealthVault Doctor Portal
Generates strictly permission-scoped clinical snapshot projections from canonical patient records:
1. Patient header & access/consent status
2. Safety information (Allergies state distinction, Relevant Conditions, Current Medications, Review Status)
3. Current health status measurement cards (actual readings only, no invented metrics)
4. Recent clinical activity timeline (5-8 newest events + full chronological timeline)
5. Missing, conflicting & outdated record-quality notices
6. Deterministic SHA-256 snapshot context hash for AI cache invalidation & review staleness
"""

import hashlib
import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional


_NKDA_TOKENS = {"none", "nkda", "no known allergies", "no allergies", "nil"}
_OUTDATED_DAYS = 90


def _parse_dt(raw: Optional[str]) -> Optional[datetime]:
    if not raw:
        return None
    s = str(raw).strip()
    if not s:
        return None
    try:
        dt = datetime.fromisoformat(s.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError:
        try:
            dt = datetime.strptime(s[:10], "%Y-%m-%d").replace(tzinfo=timezone.utc)
            return dt
        except ValueError:
            return None


def _is_older_than_days(raw_date: Optional[str], days: int = _OUTDATED_DAYS) -> bool:
    dt = _parse_dt(raw_date)
    if not dt:
        return False
    return (datetime.now(timezone.utc) - dt).days > days


def compute_snapshot_context_hash(patient_record: Dict[str, Any]) -> str:
    """
    Computes a deterministic hash over all authorized clinical fields and consent scope.
    When underlying records or consent scope change, this hash changes to invalidate cached AI summaries.
    """
    relevant = {
        "patientId": patient_record.get("patientId"),
        "accessMode": patient_record.get("accessMode"),
        "consentScope": patient_record.get("consentScope"),
        "conditions": patient_record.get("conditions", []),
        "surgeries": patient_record.get("surgeries", []),
        "allergies": patient_record.get("allergies", []),
        "familyHistory": patient_record.get("familyHistory", []),
        "currentMedications": patient_record.get("currentMedications", []),
        "medicationHistory": patient_record.get("medicationHistory", []),
        "doseEvents": patient_record.get("doseEvents", []),
        "reports": [
            {k: v for k, v in r.items() if k != "fileDataUrl"}
            for r in patient_record.get("reports", [])
            if isinstance(r, dict)
        ],
        "bloodPressureReadings": patient_record.get("bloodPressureReadings", []),
        "glucoseReadings": patient_record.get("glucoseReadings", []),
        "heartRateReadings": patient_record.get("heartRateReadings", []),
        "activityRecords": patient_record.get("activityRecords", []),
        "dailyIssues": patient_record.get("dailyIssues", []),
        "consultations": patient_record.get("consultations", []),
        "clinicalNotes": patient_record.get("clinicalNotes", []),
        "aiConversations": patient_record.get("aiConversations", []),
    }
    serialized = json.dumps(relevant, sort_keys=True, default=str)
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()


def _classify_allergies(
    allergies: List[Dict[str, Any]], share_history: bool
) -> Dict[str, Any]:
    if not share_history:
        return {
            "status": "withheld",
            "label": "Withheld by Patient Consent",
            "items": [],
            "unverifiedCount": 0,
        }
    if not allergies:
        return {
            "status": "not_recorded",
            "label": "Not Recorded (Do Not Assume Absence of Allergies)",
            "items": [],
            "unverifiedCount": 0,
        }

    nkda_only = all(
        str(a.get("allergen") or "").strip().lower() in _NKDA_TOKENS
        for a in allergies
    )
    unverified_cnt = sum(
        1 for a in allergies if (a.get("verificationStatus") or "unverified") != "verified"
    )
    if nkda_only:
        return {
            "status": "nkda_documented" if unverified_cnt == 0 else "unverified_nkda",
            "label": "No Known Allergies Documented (NKDA)"
            if unverified_cnt == 0
            else "No Known Allergies Documented (Unverified)",
            "items": allergies,
            "unverifiedCount": unverified_cnt,
        }

    return {
        "status": "recorded_unverified" if unverified_cnt > 0 else "recorded",
        "label": f"{len(allergies)} Recorded Allerg{'y' if len(allergies) == 1 else 'ies'}"
        + (f" ({unverified_cnt} unverified)" if unverified_cnt > 0 else ""),
        "items": allergies,
        "unverifiedCount": unverified_cnt,
    }


def _build_measurements(
    patient_record: Dict[str, Any], scope: Dict[str, bool]
) -> Dict[str, Any]:
    if not scope.get("shareVitals"):
        return {
            "authorized": False,
            "cards": [],
            "unavailableMetrics": ["All vital measurements withheld by patient consent"],
        }

    cards: List[Dict[str, Any]] = []
    unavailable: List[str] = []

    bp_list = sorted(
        patient_record.get("bloodPressureReadings", []),
        key=lambda x: str(x.get("measuredAt") or x.get("recordedDate") or ""),
        reverse=True,
    )
    if bp_list:
        b = bp_list[0]
        cards.append({
            "key": "blood_pressure",
            "label": "Blood Pressure",
            "value": f"{b.get('systolic')}/{b.get('diastolic')}",
            "unit": "mmHg",
            "context": f"Pulse {b.get('pulse')} bpm" if b.get("pulse") else None,
            "measuredAt": b.get("measuredAt") or b.get("recordedDate"),
            "source": b.get("source") or "patient_reported",
            "verificationStatus": b.get("verificationStatus") or "unverified",
            "targetTab": "overview",
        })
    else:
        unavailable.append("Blood pressure")

    hr_list = sorted(
        patient_record.get("heartRateReadings", []),
        key=lambda x: str(x.get("measuredAt") or x.get("recordedDate") or ""),
        reverse=True,
    )
    if hr_list:
        h = hr_list[0]
        cards.append({
            "key": "heart_rate",
            "label": "Heart Rate",
            "value": str(h.get("bpm")),
            "unit": "bpm",
            "context": h.get("context"),
            "measuredAt": h.get("measuredAt") or h.get("recordedDate"),
            "source": h.get("source") or "wearable_sync",
            "verificationStatus": h.get("verificationStatus") or "unverified",
            "targetTab": "overview",
        })
    else:
        unavailable.append("Heart rate")

    glu_list = sorted(
        patient_record.get("glucoseReadings", []),
        key=lambda x: str(x.get("measuredAt") or x.get("recordedDate") or ""),
        reverse=True,
    )
    if glu_list:
        g = glu_list[0]
        cards.append({
            "key": "blood_glucose",
            "label": "Blood Glucose",
            "value": str(g.get("valueMgDl")),
            "unit": "mg/dL",
            "context": g.get("context"),
            "measuredAt": g.get("measuredAt") or g.get("recordedDate"),
            "source": g.get("source") or "wearable_sync",
            "verificationStatus": g.get("verificationStatus") or "unverified",
            "targetTab": "overview",
        })
    else:
        unavailable.append("Blood glucose")

    act_list = sorted(
        patient_record.get("activityRecords", []),
        key=lambda x: str(x.get("recordedDate") or x.get("updatedAt") or ""),
        reverse=True,
    )
    if act_list:
        a = act_list[0]
        steps = a.get("steps")
        cards.append({
            "key": "activity",
            "label": "Walking / Activity",
            "value": f"{int(steps):,}" if isinstance(steps, (int, float)) else str(steps),
            "unit": "steps",
            "context": (
                f"{a.get('durationMinutes')} min · {a.get('activityType') or 'Walking'}"
                if a.get("durationMinutes")
                else a.get("activityType")
            ),
            "measuredAt": a.get("recordedDate") or a.get("updatedAt"),
            "source": a.get("source") or "wearable_sync",
            "verificationStatus": a.get("verificationStatus") or "unverified",
            "targetTab": "overview",
        })
    else:
        unavailable.append("Activity / walking")

    return {
        "authorized": True,
        "cards": cards,
        "unavailableMetrics": unavailable,
    }


def _build_activity_timeline(
    patient_record: Dict[str, Any], scope: Dict[str, bool]
) -> Dict[str, List[Dict[str, Any]]]:
    events: List[Dict[str, Any]] = []

    if scope.get("shareReports"):
        for r in patient_record.get("reports", []):
            events.append({
                "id": f"ev-rep-{r.get('id')}",
                "eventType": "report_uploaded",
                "title": f"Medical Report: {r.get('title')}",
                "timestamp": r.get("updatedAt") or r.get("recordedDate") or r.get("reportDate") or "",
                "details": r.get("summaryText") or r.get("reportType") or "Uploaded medical report",
                "source": r.get("source") or "lab_report",
                "verificationStatus": r.get("verificationStatus") or "unverified",
                "targetTab": "reports",
            })

    if scope.get("shareSymptoms"):
        for s in patient_record.get("dailyIssues", []):
            events.append({
                "id": f"ev-sym-{s.get('id')}",
                "eventType": "symptom_recorded",
                "title": f"Symptom Recorded: {s.get('symptom')} ({s.get('severity')})",
                "timestamp": s.get("loggedAt") or "",
                "details": s.get("notes") or f"Logged via {s.get('reportedVia') or 'patient_portal'}",
                "source": "patient_reported",
                "verificationStatus": "unverified",
                "targetTab": "symptoms_ai",
            })

    if scope.get("shareVitals"):
        for b in patient_record.get("bloodPressureReadings", []):
            events.append({
                "id": f"ev-bp-{b.get('id')}",
                "eventType": "measurement_recorded",
                "title": f"Blood Pressure: {b.get('systolic')}/{b.get('diastolic')} mmHg",
                "timestamp": b.get("measuredAt") or b.get("recordedDate") or "",
                "details": b.get("notes") or (f"Pulse {b.get('pulse')} bpm" if b.get("pulse") else "Blood pressure reading"),
                "source": b.get("source") or "patient_reported",
                "verificationStatus": b.get("verificationStatus") or "unverified",
                "targetTab": "overview",
            })
        for g in patient_record.get("glucoseReadings", []):
            events.append({
                "id": f"ev-glu-{g.get('id')}",
                "eventType": "measurement_recorded",
                "title": f"Blood Glucose: {g.get('valueMgDl')} mg/dL ({g.get('context') or 'reading'})",
                "timestamp": g.get("measuredAt") or g.get("recordedDate") or "",
                "details": g.get("notes") or "Blood glucose measurement",
                "source": g.get("source") or "wearable_sync",
                "verificationStatus": g.get("verificationStatus") or "unverified",
                "targetTab": "overview",
            })
        for h in patient_record.get("heartRateReadings", []):
            events.append({
                "id": f"ev-hr-{h.get('id')}",
                "eventType": "measurement_recorded",
                "title": f"Heart Rate: {h.get('bpm')} bpm ({h.get('context') or 'resting'})",
                "timestamp": h.get("measuredAt") or h.get("recordedDate") or "",
                "details": h.get("notes") or "Heart rate measurement",
                "source": h.get("source") or "wearable_sync",
                "verificationStatus": h.get("verificationStatus") or "unverified",
                "targetTab": "overview",
            })
        for a in patient_record.get("activityRecords", []):
            events.append({
                "id": f"ev-act-{a.get('id')}",
                "eventType": "measurement_recorded",
                "title": f"Activity: {a.get('steps')} steps ({a.get('activityType') or 'Walking'})",
                "timestamp": a.get("updatedAt") or a.get("recordedDate") or "",
                "details": f"Duration: {a.get('durationMinutes')} min" if a.get("durationMinutes") else "Activity log",
                "source": a.get("source") or "wearable_sync",
                "verificationStatus": a.get("verificationStatus") or "unverified",
                "targetTab": "overview",
            })

    if scope.get("shareMedications"):
        for m in patient_record.get("currentMedications", []):
            events.append({
                "id": f"ev-med-{m.get('id')}",
                "eventType": "medication_updated",
                "title": f"Medication Active: {m.get('name')} ({m.get('dosageStrength')})",
                "timestamp": m.get("updatedAt") or m.get("createdAt") or "",
                "details": f"{m.get('dosageInstructions') or m.get('scheduleType')} · Stock: {m.get('currentStock')}",
                "source": "prescription",
                "verificationStatus": "verified",
                "targetTab": "meds",
            })

    for c in patient_record.get("consultations", []):
        events.append({
            "id": f"ev-con-{c.get('id')}",
            "eventType": "consultation_event",
            "title": f"Consultation ({str(c.get('status') or 'pending').upper()}): {c.get('clinicianName')}",
            "timestamp": c.get("updatedAt") or c.get("bookedAt") or c.get("date") or "",
            "details": c.get("doctorNotes") or c.get("notes") or f"Scheduled for {c.get('date')} at {c.get('time')}",
            "source": "clinician_consultation",
            "verificationStatus": "verified",
            "targetTab": "consultations",
        })

    for n in patient_record.get("clinicalNotes", []):
        events.append({
            "id": f"ev-note-{n.get('id')}",
            "eventType": "doctor_note",
            "title": f"Clinician Note: {n.get('title')}",
            "timestamp": n.get("updatedAt") or n.get("createdAt") or "",
            "details": n.get("confirmedDiagnosis") or n.get("content") or "",
            "source": f"clinician ({n.get('doctorName')})",
            "verificationStatus": "verified",
            "targetTab": "notes",
        })

    events.sort(key=lambda e: str(e.get("timestamp") or ""), reverse=True)
    return {
        "recentActivity": events[:8],
        "fullTimeline": events,
    }


def _build_data_quality_notices(
    patient_record: Dict[str, Any],
    scope: Dict[str, bool],
    allergy_safety: Dict[str, Any],
    review_status: Dict[str, Any],
) -> List[Dict[str, Any]]:
    notices: List[Dict[str, Any]] = []

    # 1. Allergy status checks
    if scope.get("shareMedicalHistory"):
        if allergy_safety["status"] == "not_recorded":
            notices.append({
                "id": "dq-allergy-missing",
                "category": "allergy_not_recorded",
                "severity": "attention",
                "title": "Allergy information not recorded",
                "description": "No allergy entries exist in the patient record. Confirm drug and environmental allergies directly rather than assuming no allergies.",
                "targetTab": "overview",
            })
        elif allergy_safety["unverifiedCount"] > 0:
            notices.append({
                "id": "dq-allergy-unverified",
                "category": "unverified_patient_reported",
                "severity": "info",
                "title": "Allergy record awaiting clinician verification",
                "description": f"{allergy_safety['unverifiedCount']} allergy entry is unverified.",
                "targetTab": "overview",
            })

    # 2. Medication review / unconfirmed logs
    if scope.get("shareMedications"):
        if not review_status.get("reviewed"):
            notices.append({
                "id": "dq-meds-unreviewed",
                "category": "meds_not_recently_reviewed",
                "severity": "info",
                "title": "Medication & safety summary not yet marked reviewed",
                "description": "No physician snapshot review has been recorded for the current medication list.",
                "targetTab": "meds",
            })
        elif review_status.get("staleSinceReview"):
            notices.append({
                "id": "dq-meds-stale-review",
                "category": "meds_not_recently_reviewed",
                "severity": "attention",
                "title": "Patient records updated since last doctor review",
                "description": "New or modified patient records were synced after the previous safety review.",
                "targetTab": "meds",
            })

    # 3. Missing measurement data
    if scope.get("shareVitals"):
        missing_vitals = []
        if not patient_record.get("bloodPressureReadings"):
            missing_vitals.append("Blood pressure")
        if not patient_record.get("heartRateReadings"):
            missing_vitals.append("Heart rate")
        if not patient_record.get("glucoseReadings"):
            missing_vitals.append("Blood glucose")
        if missing_vitals:
            notices.append({
                "id": "dq-vitals-missing",
                "category": "measurement_unavailable",
                "severity": "info",
                "title": "Some measurement types unavailable",
                "description": f"No readings documented for: {', '.join(missing_vitals)}.",
                "targetTab": "overview",
            })

    # 4. Reports / OCR verification checks
    if scope.get("shareReports"):
        for r in patient_record.get("reports", []):
            ver = r.get("verificationStatus") or "unverified"
            if ver != "verified":
                notices.append({
                    "id": f"dq-rep-ver-{r.get('id')}",
                    "category": "report_ocr_verification",
                    "severity": "attention",
                    "title": f"Medical report requires verification: {r.get('title')}",
                    "description": f"Status is '{ver}'. Inspect the original uploaded document before relying on extracted text.",
                    "targetTab": "reports",
                })

    # 5. Conflicting patient records
    cond_statuses: Dict[str, set] = {}
    for c in patient_record.get("conditions", []):
        nm = str(c.get("name") or "").strip().lower()
        if nm:
            cond_statuses.setdefault(nm, set()).add(str(c.get("status") or "active"))
    for nm, st in cond_statuses.items():
        if "active" in st and "previous" in st:
            notices.append({
                "id": f"dq-conflict-cond-{nm}",
                "category": "conflicting_records",
                "severity": "attention",
                "title": f"Conflicting condition status: {nm.title()}",
                "description": "Condition appears as both 'active' and 'previous'. Clarify current status with patient.",
                "targetTab": "overview",
            })

    for b in patient_record.get("bloodPressureReadings", []):
        try:
            if float(b.get("systolic", 0)) <= float(b.get("diastolic", 0)):
                notices.append({
                    "id": f"dq-conflict-bp-{b.get('id')}",
                    "category": "conflicting_records",
                    "severity": "attention",
                    "title": "Contradictory blood pressure reading",
                    "description": f"Recorded value {b.get('systolic')}/{b.get('diastolic')} mmHg has systolic <= diastolic.",
                    "targetTab": "overview",
                })
        except (TypeError, ValueError):
            pass

    # 6. Patient-reported info awaiting verification, missing sources, outdated records
    unverified_records = 0
    missing_source_count = 0
    outdated_count = 0

    check_lists = [
        ("overview", patient_record.get("conditions", [])),
        ("overview", patient_record.get("surgeries", [])),
        ("meds", patient_record.get("medicationHistory", [])),
        ("overview", patient_record.get("bloodPressureReadings", [])),
        ("overview", patient_record.get("glucoseReadings", [])),
        ("reports", patient_record.get("reports", [])),
    ]
    for tab, items in check_lists:
        for item in items:
            if not item.get("source"):
                missing_source_count += 1
            if item.get("source") == "patient_reported" and (item.get("verificationStatus") or "unverified") != "verified":
                unverified_records += 1
            dt_val = item.get("measuredAt") or item.get("reportDate") or item.get("recordedDate")
            if _is_older_than_days(dt_val, _OUTDATED_DAYS):
                outdated_count += 1

    if scope.get("shareSymptoms") and patient_record.get("dailyIssues"):
        unverified_sym = sum(1 for s in patient_record["dailyIssues"] if not s.get("discussedWithDoctor"))
        if unverified_sym > 0:
            notices.append({
                "id": "dq-symptoms-unreviewed",
                "category": "patient_reported_unverified",
                "severity": "info",
                "title": f"{unverified_sym} patient-reported symptom entry(s) awaiting clinician review",
                "description": "Self-logged symptoms from Patient Portal have not been marked discussed with a doctor yet.",
                "targetTab": "symptoms_ai",
            })

    if unverified_records > 0:
        notices.append({
            "id": "dq-patient-reported-unverified",
            "category": "patient_reported_unverified",
            "severity": "info",
            "title": f"{unverified_records} patient-reported record(s) unverified",
            "description": "Self-reported items should be confirmed against clinical documentation.",
            "targetTab": "overview",
        })

    if missing_source_count > 0:
        notices.append({
            "id": "dq-missing-source",
            "category": "missing_source",
            "severity": "info",
            "title": f"{missing_source_count} record(s) missing source metadata",
            "description": "Origin attribution (patient reported, lab report, prescription) is absent on some entries.",
            "targetTab": "overview",
        })

    if outdated_count > 0:
        notices.append({
            "id": "dq-outdated-records",
            "category": "outdated_record",
            "severity": "info",
            "title": f"{outdated_count} record(s) older than {_OUTDATED_DAYS} days",
            "description": "Verify whether historical entries or older lab/vital records remain clinically current.",
            "targetTab": "overview",
        })

    return notices


def build_clinical_snapshot(
    patient_record: Dict[str, Any],
    snapshot_review: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Produces the complete Clinical Snapshot view model from an authorized patient projection.
    Zero autonomous clinical conclusions, zero unshared fields, zero fabricated measurements.
    """
    scope = patient_record.get("consentScope") or {}
    context_hash = compute_snapshot_context_hash(patient_record)

    allergy_safety = _classify_allergies(
        patient_record.get("allergies", []),
        bool(scope.get("shareMedicalHistory")),
    )

    conditions_list = patient_record.get("conditions", []) if scope.get("shareMedicalHistory") else []
    meds_list = patient_record.get("currentMedications", []) if scope.get("shareMedications") else []
    dose_events = patient_record.get("doseEvents", []) if scope.get("shareRecentLogs") else []
    adherence_pct: Optional[int] = None
    if dose_events:
        confirmed = sum(1 for d in dose_events if d.get("doseStatus") == "confirmed")
        adherence_pct = round((confirmed / len(dose_events)) * 100)

    review_status = {
        "reviewed": bool(snapshot_review),
        "reviewedByDoctorId": snapshot_review.get("doctorId") if snapshot_review else None,
        "reviewedByDoctorName": snapshot_review.get("doctorName") if snapshot_review else None,
        "reviewedAt": snapshot_review.get("reviewedAt") if snapshot_review else None,
        "reviewNotes": snapshot_review.get("reviewNotes") if snapshot_review else None,
        "staleSinceReview": bool(
            snapshot_review and snapshot_review.get("reviewedSnapshotHash") != context_hash
        ),
    }

    latest_consult = (
        patient_record["consultations"][0] if patient_record.get("consultations") else None
    )
    measurements = _build_measurements(patient_record, scope)
    timeline = _build_activity_timeline(patient_record, scope)
    data_quality = _build_data_quality_notices(
        patient_record, scope, allergy_safety, review_status
    )

    latest_ai = patient_record.get("latestAiSummary")
    ai_stale = False
    if latest_ai:
        cached_hash = latest_ai.get("contextHash")
        ai_stale = bool(cached_hash and cached_hash != context_hash)

    return {
        "contextHash": context_hash,
        "header": {
            "patientId": patient_record.get("patientId"),
            "patientName": patient_record.get("patientName"),
            "age": (patient_record.get("basicInfo") or {}).get("age"),
            "profilePhoto": (patient_record.get("basicInfo") or {}).get("profilePhoto"),
            "accessMode": patient_record.get("accessMode"),
            "consentScope": scope,
            "consentMeta": patient_record.get("consentMeta"),
            "consultation": latest_consult,
            "updatedAt": patient_record.get("updatedAt"),
            "patientNfcUid": patient_record.get("patientNfcUid"),
        },
        "safetyInformation": {
            "allergies": allergy_safety,
            "conditions": {
                "authorized": bool(scope.get("shareMedicalHistory")),
                "items": conditions_list,
                "activeCount": len([c for c in conditions_list if c.get("status") == "active"]),
            },
            "medications": {
                "authorized": bool(scope.get("shareMedications")),
                "items": meds_list,
                "adherencePct": adherence_pct,
                "adherenceAuthorized": bool(scope.get("shareRecentLogs")),
            },
            "reviewStatus": review_status,
        },
        "healthMeasurements": measurements,
        "recentActivity": timeline["recentActivity"],
        "fullTimeline": timeline["fullTimeline"],
        "dataQualityNotices": data_quality,
        "aiSnapshot": latest_ai,
        "aiCacheStale": ai_stale,
    }
