type YesNo = "yes" | "no";
type InhalerStatus = "none" | "dual" | "triple";
type EosBand = "<100" | "100-299" | ">=300";

function toInt(value: string, fallback: number): number {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : fallback;
}

function eosBand(eos: number): EosBand {
  if (eos < 100) return "<100";
  if (eos < 300) return "100-299";
  return ">=300";
}

function buildRecommendation(input: {
  confirmedCopd: YesNo;
  inhalerStatus: InhalerStatus;
  moderateExac: number;
  severeExac: YesNo;
  eos: number;
  fev1pct: number; // use 999 if unknown
  chronicBronchitis: YesNo;
  mucusNow: YesNo;
  dyspneaPersists: YesNo;
  smoker: YesNo;
  stillExacerbating: YesNo;
  emphysemaPred: YesNo;
}): string {
  const lines: string[] = [];
  const add = (s = "") => lines.push(s);

  if (input.confirmedCopd !== "yes") {
    add("COPD not confirmed (or unknown).");
    add(
      "Next step: confirm with spirometry (post-BD FEV1/FVC < 0.70), then re-run.",
    );
    return lines.join("\n");
  }

  const isGroupE = input.moderateExac >= 2 || input.severeExac === "yes";
  const band = eosBand(input.eos);

  add("COPD confirmed ✅");
  add(
    `Exacerbations (12 mo): moderate=${input.moderateExac}, severe(hospital)=${input.severeExac}`,
  );
  add(`Blood eosinophils: ${input.eos} cells/µL (${band})`);
  add(`Current regimen: ${input.inhalerStatus.toUpperCase()}`);

  add("");
  add("== Inhaler Escalation (Exacerbation-Driven) ==");

  if (!isGroupE) {
    add("Risk bucket: Group A/B style (0–1 moderate, no hospitalization).");
    if (input.inhalerStatus === "none") {
      add("- Start LABA + LAMA (dual bronchodilator).");
    } else if (input.inhalerStatus === "dual") {
      add("- Continue LABA + LAMA.");
      add(
        "- If symptoms persist: check technique/adherence + add pulmonary rehab.",
      );
      if (band === ">=300") {
        add(
          "- Note: eos ≥300 suggests ICS responsiveness, but ICS is typically driven by exacerbation history and/or asthma overlap.",
        );
      }
    } else {
      add("- Already on triple therapy with low exacerbation history.");
      add("- Re-check indication + risk/benefit (clinician decision).");
    }
  } else {
    add("Risk bucket: Group E style (≥2 moderate OR ≥1 severe/hospitalized).");

    if (band === "<100") {
      add("Eosinophils <100: minimal ICS benefit; pneumonia risk higher.");
      add(
        "- Prefer LABA + LAMA as the base (avoid/stop ICS unless another indication).",
      );
      add("- If still exacerbating, consider add-ons by phenotype:");
      if (input.chronicBronchitis === "yes" && input.fev1pct < 50) {
        add("  • Chronic bronchitis + FEV1 <50% → consider roflumilast.");
      } else {
        add(
          "  • Chronic bronchitis + severe airflow limitation → roflumilast is the classic add-on.",
        );
      }
      if (input.smoker === "no") {
        add(
          "  • Non-smoker → azithromycin prophylaxis may be considered in selected patients.",
        );
      } else {
        add(
          "  • Current smoker → prioritize smoking cessation; azithro is less favored.",
        );
      }
    } else if (band === "100-299") {
      add("Eosinophils 100–299: moderate ICS benefit.");
      if (input.inhalerStatus === "triple") {
        add("- Continue triple therapy if exacerbations drove escalation.");
      } else {
        add(
          "- Consider escalating to triple therapy if exacerbations persist on dual therapy.",
        );
      }
    } else {
      add("Eosinophils ≥300: strong ICS responsiveness signal.");
      if (input.inhalerStatus !== "triple") {
        add("- Escalate to triple therapy (LABA + LAMA + ICS).");
      } else {
        add("- Already on triple therapy.");
      }
    }

    if (input.inhalerStatus === "triple" && input.stillExacerbating === "yes") {
      add("");
      add("== Persistent Exacerbations on Triple Therapy ==");
      if (band === ">=300") {
        add("Eosinophils ≥300 AND still exacerbating:");
        add("- Consider biologic add-on:");
        add("  • Dupilumab (preferred)");
        add("  • Mepolizumab (alternative)");
      } else {
        add("Still exacerbating, eos <300:");
        add("- Consider add-ons by phenotype:");
        if (input.chronicBronchitis === "yes" && input.fev1pct < 50) {
          add("  • Chronic bronchitis + FEV1 <50% → roflumilast");
        }
        if (input.smoker === "no") {
          add(
            "  • Non-smoker → consider azithromycin prophylaxis (selected patients)",
          );
        }
        add(
          "  • Consider ensifentrine (nebulized) for persistent dyspnea where available.",
        );
      }
    }
  }

  add("");
  add("== Dyspnea Management (Symptom-Driven Track) ==");
  if (input.dyspneaPersists !== "yes") {
    add("Dyspnea not flagged as persistent.");
    add("- Maintain conditioning + pulmonary rehab as baseline.");
  } else {
    add("Dyspnea persists despite current regimen:");
    if (input.mucusNow === "yes") {
      add("- Mucus present: airway clearance emphasis:");
      add("  • OPEP devices");
      add("  • Mucolytics (e.g., NAC where appropriate)");
      add("  • Infection action plan");
    } else {
      add("- Minimal mucus: mechanics/hyperinflation emphasis:");
      add("  • Pursed-lip breathing");
      add("  • Forward-leaning/tripod postures");
      add("  • Inspiratory muscle training (IMT)");
      add("  • Handheld fan therapy");
      if (input.emphysemaPred === "yes") {
        add(
          "  • Emphysema-predominant note: mucus-clearance tools are low-yield without secretions.",
        );
      }
    }
    add("- Add/continue pulmonary rehab (home-based or center-based).");
  }

  add("");
  add("== Always-On Baseline ==");
  add("- Smoking cessation (if applicable)");
  add("- Pulmonary rehab / structured exercise");
  add("- Vaccinations (flu/COVID/pneumo/RSV as appropriate)");
  add("- Technique/adherence check for inhalers");

  add("");
  add("== Limitations ==");
  add(
    "- Does not capture asthma overlap, pneumonia history, ABGs/O2 sat, comorbidities, imaging, or clinician-only contraindications.",
  );
  add("- Use as a structured checklist, not medical advice.");

  return lines.join("\n");
}

function getValue(id: string): HTMLInputElement | HTMLSelectElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element: #${id}`);
  return el as HTMLInputElement | HTMLSelectElement;
}

function readInputs() {
  const confirmedCopd = (getValue("confirmedCopd").value as YesNo) ?? "no";
  const inhalerStatus =
    (getValue("inhalerStatus").value as InhalerStatus) ?? "none";
  const moderateExac = toInt(getValue("moderateExac").value, 0);
  const severeExac = (getValue("severeExac").value as YesNo) ?? "no";
  const eos = toInt(getValue("eos").value, 0);
  const fev1pct = toInt(getValue("fev1pct").value, 999);

  const chronicBronchitis =
    (getValue("chronicBronchitis").value as YesNo) ?? "no";
  const mucusNow = (getValue("mucusNow").value as YesNo) ?? "no";
  const dyspneaPersists = (getValue("dyspneaPersists").value as YesNo) ?? "no";
  const smoker = (getValue("smoker").value as YesNo) ?? "no";
  const stillExacerbating =
    (getValue("stillExacerbating").value as YesNo) ?? "no";
  const emphysemaPred = (getValue("emphysemaPred").value as YesNo) ?? "no";

  return {
    confirmedCopd,
    inhalerStatus,
    moderateExac,
    severeExac,
    eos,
    fev1pct,
    chronicBronchitis,
    mucusNow,
    dyspneaPersists,
    smoker,
    stillExacerbating,
    emphysemaPred,
  };
}

function writeOutput(text: string) {
  const out = document.getElementById("output");
  if (!out) throw new Error("Missing #output element");
  out.textContent = text;
}

function resetDefaults() {
  (getValue("confirmedCopd") as HTMLSelectElement).value = "yes";
  (getValue("inhalerStatus") as HTMLSelectElement).value = "dual";
  (getValue("moderateExac") as HTMLInputElement).value = "0";
  (getValue("severeExac") as HTMLSelectElement).value = "no";
  (getValue("eos") as HTMLInputElement).value = "150";
  (getValue("fev1pct") as HTMLInputElement).value = "55";

  (getValue("chronicBronchitis") as HTMLSelectElement).value = "no";
  (getValue("mucusNow") as HTMLSelectElement).value = "no";
  (getValue("dyspneaPersists") as HTMLSelectElement).value = "no";
  (getValue("smoker") as HTMLSelectElement).value = "no";
  (getValue("stillExacerbating") as HTMLSelectElement).value = "no";
  (getValue("emphysemaPred") as HTMLSelectElement).value = "no";

  writeOutput("(Run to see recommendations.)");
}

function run() {
  const input = readInputs();
  const text = buildRecommendation(input);
  writeOutput(text);
}

function main() {
  const runBtn = document.getElementById("runBtn");
  const resetBtn = document.getElementById("resetBtn");

  if (!runBtn || !resetBtn) throw new Error("Missing run/reset buttons");

  runBtn.addEventListener("click", run);
  resetBtn.addEventListener("click", () => {
    resetDefaults();
  });

  resetDefaults();
}

main();
