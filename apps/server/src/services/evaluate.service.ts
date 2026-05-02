import type { Extraction, Medication, Diag } from "@test-evals/shared";
import stringSimilarity from "string-similarity";

export class EvaluationService {
  evaluate(prediction: Extraction, gold: Extraction) {
    const scores: Record<string, number> = {};

    // 1. Chief Complaint - Fuzzy Match
    scores.chief_complaint = this.fuzzyMatch(prediction.chief_complaint, gold.chief_complaint);

    // 2. Vitals - Exact match with tolerance
    scores.vitals = this.evaluateVitals(prediction.vitals, gold.vitals);

    // 3. Medications - Set-based F1
    scores.medications = this.evaluateMedications(prediction.medications, gold.medications);

    // 4. Diagnoses - Set-based F1
    scores.diagnoses = this.evaluateDiagnoses(prediction.diagnoses, gold.diagnoses);

    // 5. Plan - Set-based F1
    scores.plan = this.evaluatePlan(prediction.plan, gold.plan);

    // 6. Follow up
    scores.follow_up = this.evaluateFollowUp(prediction.follow_up, gold.follow_up);

    // Hallucination check (grounding)
    // For simplicity, we'll return the raw scores for now.
    // Hallucinations will be handled in a separate pass or integrated here.
    
    return {
      scores,
      aggregate_f1: Object.values(scores).reduce((a, b) => a + b, 0) / Object.keys(scores).length,
    };
  }

  private fuzzyMatch(a: string, b: string): number {
    if (!a || !b) return a === b ? 1 : 0;
    return stringSimilarity.compareTwoStrings(a.toLowerCase(), b.toLowerCase());
  }

  private evaluateVitals(pred: any, gold: any): number {
    const fields = ["bp", "hr", "temp_f", "spo2"];
    let matched = 0;
    for (const field of fields) {
      const p = pred[field];
      const g = gold[field];
      if (p === g) {
        matched++;
      } else if (field === "temp_f" && typeof p === "number" && typeof g === "number") {
        if (Math.abs(p - g) <= 0.2) matched++;
      }
    }
    return matched / fields.length;
  }

  private evaluateMedications(pred: Medication[], gold: Medication[]): number {
    return this.computeSetF1(pred, gold, (p, g) => {
      const nameMatch = this.fuzzyMatch(p.name, g.name) > 0.8;
      const doseMatch = this.normalize(p.dose) === this.normalize(g.dose);
      const freqMatch = this.normalize(p.frequency) === this.normalize(g.frequency);
      return nameMatch && doseMatch && freqMatch;
    });
  }

  private evaluateDiagnoses(pred: Diag[], gold: Diag[]): number {
    return this.computeSetF1(pred, gold, (p, g) => {
      const descMatch = this.fuzzyMatch(p.description, g.description) > 0.8;
      const icdMatch = p.icd10 === g.icd10;
      return descMatch || icdMatch; // Bonus for ICD match
    });
  }

  private evaluatePlan(pred: string[], gold: string[]): number {
    return this.computeSetF1(pred, gold, (p, g) => this.fuzzyMatch(p, g) > 0.8);
  }

  private evaluateFollowUp(pred: any, gold: any): number {
    const intervalMatch = pred.interval_days === gold.interval_days ? 1 : 0;
    const reasonMatch = this.fuzzyMatch(pred.reason, gold.reason);
    return (intervalMatch + reasonMatch) / 2;
  }

  private computeSetF1<T>(pred: T[], gold: T[], matcher: (a: T, b: T) => boolean): number {
    if (pred.length === 0 && gold.length === 0) return 1;
    if (pred.length === 0 || gold.length === 0) return 0;

    let truePositives = 0;
    const matchedGold = new Set<number>();

    for (const p of pred) {
      for (let i = 0; i < gold.length; i++) {
        if (!matchedGold.has(i) && matcher(p, gold[i])) {
          truePositives++;
          matchedGold.add(i);
          break;
        }
      }
    }

    const precision = truePositives / pred.length;
    const recall = truePositives / gold.length;

    if (precision + recall === 0) return 0;
    return (2 * precision * recall) / (precision + recall);
  }

  private normalize(val: string | null): string {
    if (!val) return "";
    return val.toLowerCase().replace(/[^a-z0-9]/g, "");
  }

  detectHallucinations(prediction: Extraction, transcript: string): string[] {
    const hallucinations: string[] = [];
    const transcriptLower = transcript.toLowerCase();

    // Check grounding for chief complaint
    if (prediction.chief_complaint && !this.isGrounded(prediction.chief_complaint, transcriptLower)) {
      hallucinations.push(`chief_complaint: ${prediction.chief_complaint}`);
    }

    // Check grounding for medications
    for (const med of prediction.medications) {
      if (!this.isGrounded(med.name, transcriptLower)) {
        hallucinations.push(`medication: ${med.name}`);
      }
    }

    // Check grounding for diagnoses
    for (const diag of prediction.diagnoses) {
      if (!this.isGrounded(diag.description, transcriptLower)) {
        hallucinations.push(`diagnosis: ${diag.description}`);
      }
    }

    return hallucinations;
  }

  private isGrounded(text: string, transcript: string): boolean {
    const normalized = text.toLowerCase();
    if (transcript.includes(normalized)) return true;
    
    // Fuzzy check for grounding
    const words = normalized.split(/\s+/);
    for (const word of words) {
        if (word.length > 3 && transcript.includes(word)) return true;
    }
    
    return false;
  }
}
