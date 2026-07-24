import { useEffect, useMemo, useState } from "react";
import type { CallResult, MissionInput } from "./domain";

type DraftTarget = Omit<MissionInput["targets"][number], "approved">;

type Draft = {
  itemType: string;
  safeDescription: string;
  privateProof: string;
  lostWindow: string;
  lastSeen: string;
  targets: DraftTarget[];
};

type Health = {
  ok: boolean;
  mode: "mock" | "real";
  realCallsConfigured: boolean;
};

const emptyTarget = (): DraftTarget => ({
  id: crypto.randomUUID(),
  venueName: "",
  phoneE164: "",
  department: "Lost and Found",
  visitedAt: ""
});

const emptyDraft: Draft = {
  itemType: "",
  safeDescription: "",
  privateProof: "",
  lostWindow: "",
  lastSeen: "",
  targets: [emptyTarget()]
};

const demoDraft: Draft = {
  itemType: "black over-ear headphones",
  safeDescription:
    "Black over-ear headphones with a small silver hinge and a worn fabric headband.",
  privateProof:
    "The serial number ends in 4821. The left ear cup has a tiny red paint mark underneath.",
  lostWindow: "Thursday, July 23 between 6:00 PM and 10:00 PM",
  lastSeen: "on the table beside the lobby window at Harbor Hotel",
  targets: [
    {
      id: "demo-cafe",
      venueName: "Corner Cafe",
      phoneE164: "+12025550101",
      department: "Front desk",
      visitedAt: "6:20 PM"
    },
    {
      id: "demo-hotel",
      venueName: "Harbor Hotel",
      phoneE164: "+12025550102",
      department: "Security",
      visitedAt: "8:00 PM"
    },
    {
      id: "demo-venue",
      venueName: "Lantern Hall",
      phoneE164: "+12025550103",
      department: "Guest services",
      visitedAt: "9:10 PM"
    }
  ]
};

const outcomeLabels: Record<CallResult["outcome"], string> = {
  found: "Found",
  possible_match: "Possible match",
  not_found: "Not found",
  closed: "Closed",
  voicemail: "Voicemail",
  refused: "Declined",
  follow_up_required: "Follow up",
  unknown: "Unknown"
};

function LogoMark() {
  return (
    <svg aria-hidden="true" className="logo-mark" viewBox="0 0 42 42">
      <path d="M9 12.5h24v16H20.5L14 34v-5.5H9z" />
      <path d="M15 18.5h12M15 23h8" />
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20">
      <path d="M4 10h11M11 6l4 4-4 4" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20">
      <rect x="4.5" y="8.5" width="11" height="8" rx="2" />
      <path d="M7 8.5v-2a3 3 0 0 1 6 0v2" />
    </svg>
  );
}

function PhoneIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20">
      <path d="M5.2 3.6 7.5 7 6 8.7c1.2 2.4 2.9 4.1 5.3 5.3l1.7-1.5 3.4 2.3-.5 2.1c-.2.7-.9 1.1-1.6 1-6.5-.9-11.3-5.7-12.2-12.2-.1-.7.3-1.4 1-1.6z" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20">
      <path d="m4 10.5 3.5 3.5L16 5.5" />
    </svg>
  );
}

function loadDraft(): Draft {
  try {
    const stored = localStorage.getItem("foundline-draft");
    return stored ? (JSON.parse(stored) as Draft) : emptyDraft;
  } catch {
    return emptyDraft;
  }
}

function App() {
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<Draft>(loadDraft);
  const [approved, setApproved] = useState(false);
  const [results, setResults] = useState<CallResult[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    localStorage.setItem("foundline-draft", JSON.stringify(draft));
  }, [draft]);

  useEffect(() => {
    fetch("/api/health")
      .then((response) => response.json())
      .then((data: Health) => setHealth(data))
      .catch(() => setHealth({ ok: false, mode: "mock", realCallsConfigured: false }));
  }, []);

  const reportReady =
    draft.itemType.trim().length >= 2 &&
    draft.safeDescription.trim().length >= 8 &&
    draft.lostWindow.trim().length >= 3 &&
    draft.lastSeen.trim().length >= 2;

  const routeReady =
    draft.targets.length > 0 &&
    draft.targets.every(
      (target) =>
        target.venueName.trim().length >= 2 &&
        /^\+[1-9]\d{7,14}$/.test(target.phoneE164.trim())
    );

  const possibleMatch = results.find((result) => result.outcome === "possible_match");

  const stepLabels = ["Item", "Route", "Review", "Results"];

  const safePreview = useMemo(
    () => [
      draft.itemType || "Item type",
      draft.safeDescription || "General description",
      draft.lostWindow || "Approximate time",
      draft.lastSeen || "Last seen location"
    ],
    [draft]
  );

  function updateDraft<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function updateTarget(id: string, field: keyof DraftTarget, value: string) {
    updateDraft(
      "targets",
      draft.targets.map((target) => (target.id === id ? { ...target, [field]: value } : target))
    );
  }

  function removeTarget(id: string) {
    if (draft.targets.length === 1) return;
    updateDraft(
      "targets",
      draft.targets.filter((target) => target.id !== id)
    );
  }

  function loadDemo() {
    setDraft(demoDraft);
    setApproved(false);
    setResults([]);
    setError("");
    setStep(0);
  }

  async function runMission() {
    if (!approved || !reportReady || !routeReady) return;

    setRunning(true);
    setError("");
    setResults([]);
    setStep(3);

    const mission: MissionInput = {
      id: crypto.randomUUID(),
      ...draft,
      disclosureAccepted: true,
      targets: draft.targets.map((target) => ({ ...target, approved: true }))
    };

    try {
      const response = await fetch("/api/missions/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mission)
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || "The mission could not be started.");
      }
      await new Promise((resolve) => window.setTimeout(resolve, 850));
      setResults(payload.results);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The mission could not be started.");
    } finally {
      setRunning(false);
    }
  }

  function resetMission() {
    setDraft(emptyDraft);
    setResults([]);
    setApproved(false);
    setError("");
    setStep(0);
    localStorage.removeItem("foundline-draft");
  }

  return (
    <div className="app-shell">
      <header className="site-header">
        <a className="brand" href="#" onClick={() => setStep(0)}>
          <LogoMark />
          <span>FoundLine</span>
        </a>
        <div className="header-actions">
          <div className={`mode-pill ${health?.mode === "real" ? "real" : ""}`}>
            <span className="mode-dot" />
            {health?.mode === "real" ? "CALL-E ready" : "Safe demo mode"}
          </div>
          <button className="text-button" onClick={loadDemo}>
            Load demo
          </button>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="eyebrow">A calmer way to retrace your steps</div>
          <h1>
            You retrace the route.
            <br />
            <em>We retrace the calls.</em>
          </h1>
          <p>
            Tell us what went missing and where you have been. FoundLine calls the places you
            approve and brings every answer back into one private timeline.
          </p>
        </section>

        <nav aria-label="Mission progress" className="stepper">
          {stepLabels.map((label, index) => (
            <button
              className={index === step ? "active" : index < step ? "complete" : ""}
              disabled={index > step || running}
              key={label}
              onClick={() => index < step && setStep(index)}
            >
              <span>{index < step ? <CheckIcon /> : index + 1}</span>
              {label}
            </button>
          ))}
        </nav>

        <section className="workspace">
          {step === 0 && (
            <div className="panel report-panel">
              <div className="panel-heading">
                <div>
                  <span className="section-number">01</span>
                  <h2>What went missing?</h2>
                </div>
                <p>Start broad. Keep the details that prove ownership private.</p>
              </div>

              <div className="form-grid">
                <label className="field wide">
                  <span>Item</span>
                  <input
                    autoFocus
                    onChange={(event) => updateDraft("itemType", event.target.value)}
                    placeholder="Black over-ear headphones"
                    value={draft.itemType}
                  />
                </label>

                <label className="field wide safe-field">
                  <span>
                    Safe description
                    <small>Shared during calls</small>
                  </span>
                  <textarea
                    onChange={(event) => updateDraft("safeDescription", event.target.value)}
                    placeholder="Color, shape, brand, and visible wear. Do not include serial numbers, passcodes, or exact contents."
                    rows={4}
                    value={draft.safeDescription}
                  />
                  <div className="field-note">
                    <CheckIcon />
                    Safe for a first-pass lost-and-found search
                  </div>
                </label>

                <label className="field wide private-field">
                  <span>
                    Private ownership proof
                    <small>Never shared by FoundLine</small>
                  </span>
                  <textarea
                    onChange={(event) => updateDraft("privateProof", event.target.value)}
                    placeholder="Serial number, hidden mark, lock screen, or something only the owner would know."
                    rows={3}
                    value={draft.privateProof}
                  />
                  <div className="field-note">
                    <LockIcon />
                    Saved for you to prove ownership directly
                  </div>
                </label>

                <label className="field">
                  <span>When could it have gone missing?</span>
                  <input
                    onChange={(event) => updateDraft("lostWindow", event.target.value)}
                    placeholder="Yesterday, 6 PM to 10 PM"
                    value={draft.lostWindow}
                  />
                </label>

                <label className="field">
                  <span>Last place you remember having it</span>
                  <input
                    onChange={(event) => updateDraft("lastSeen", event.target.value)}
                    placeholder="Harbor Hotel lobby"
                    value={draft.lastSeen}
                  />
                </label>
              </div>

              <div className="panel-footer">
                <div className="privacy-promise">
                  <LockIcon />
                  Private proof stays out of every call.
                </div>
                <button
                  className="primary-button"
                  disabled={!reportReady}
                  onClick={() => setStep(1)}
                >
                  Build my route
                  <ArrowIcon />
                </button>
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="panel route-panel">
              <div className="panel-heading">
                <div>
                  <span className="section-number">02</span>
                  <h2>Where should we call?</h2>
                </div>
                <p>You choose every location. Nothing is discovered or dialed automatically.</p>
              </div>

              <div className="route-list">
                {draft.targets.map((target, index) => (
                  <article className="target-card" key={target.id}>
                    <div className="route-index">{String(index + 1).padStart(2, "0")}</div>
                    <div className="target-fields">
                      <label className="field">
                        <span>Place</span>
                        <input
                          onChange={(event) =>
                            updateTarget(target.id, "venueName", event.target.value)
                          }
                          placeholder="Harbor Hotel"
                          value={target.venueName}
                        />
                      </label>
                      <label className="field">
                        <span>Phone number</span>
                        <input
                          onChange={(event) =>
                            updateTarget(target.id, "phoneE164", event.target.value)
                          }
                          placeholder="+12025550123"
                          value={target.phoneE164}
                        />
                      </label>
                      <label className="field">
                        <span>Department</span>
                        <input
                          onChange={(event) =>
                            updateTarget(target.id, "department", event.target.value)
                          }
                          placeholder="Lost and Found"
                          value={target.department}
                        />
                      </label>
                      <label className="field">
                        <span>When were you there?</span>
                        <input
                          onChange={(event) =>
                            updateTarget(target.id, "visitedAt", event.target.value)
                          }
                          placeholder="Around 8 PM"
                          value={target.visitedAt}
                        />
                      </label>
                    </div>
                    <button
                      aria-label={`Remove ${target.venueName || "location"}`}
                      className="remove-button"
                      disabled={draft.targets.length === 1}
                      onClick={() => removeTarget(target.id)}
                    >
                      ×
                    </button>
                  </article>
                ))}
              </div>

              <button
                className="add-button"
                disabled={draft.targets.length >= 5}
                onClick={() => updateDraft("targets", [...draft.targets, emptyTarget()])}
              >
                <span>+</span>
                Add another place
                <small>{draft.targets.length}/5</small>
              </button>

              <div className="panel-footer">
                <button className="secondary-button" onClick={() => setStep(0)}>
                  Back
                </button>
                <button
                  className="primary-button"
                  disabled={!routeReady}
                  onClick={() => setStep(2)}
                >
                  Review the calls
                  <ArrowIcon />
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="panel review-panel">
              <div className="panel-heading">
                <div>
                  <span className="section-number">03</span>
                  <h2>Review before anything happens</h2>
                </div>
                <p>FoundLine cannot start until you approve the recipients and disclosure.</p>
              </div>

              <div className="review-grid">
                <article className="review-card">
                  <header>
                    <span className="review-icon safe">
                      <PhoneIcon />
                    </span>
                    <div>
                      <small>Shared during calls</small>
                      <h3>Search details</h3>
                    </div>
                  </header>
                  <ul>
                    {safePreview.map((detail) => (
                      <li key={detail}>
                        <CheckIcon />
                        {detail}
                      </li>
                    ))}
                  </ul>
                </article>

                <article className="review-card protected">
                  <header>
                    <span className="review-icon">
                      <LockIcon />
                    </span>
                    <div>
                      <small>Protected</small>
                      <h3>Ownership proof</h3>
                    </div>
                  </header>
                  <p>{draft.privateProof || "No private ownership proof added."}</p>
                  <div className="never-shared">Never sent to CALL-E</div>
                </article>
              </div>

              <div className="call-script">
                <span className="script-label">Opening disclosure</span>
                <blockquote>
                  “Hi, I’m an AI assistant from FoundLine, calling for someone who may have lost
                  an item at your location. Is this a good time for one quick lost-and-found
                  question?”
                </blockquote>
              </div>

              <div className="recipient-summary">
                <h3>{draft.targets.length} approved recipients</h3>
                {draft.targets.map((target) => (
                  <div key={target.id}>
                    <span>{target.venueName}</span>
                    <small>{target.phoneE164}</small>
                    <b>{target.department || "Lost and Found"}</b>
                  </div>
                ))}
              </div>

              <label className={`approval-check ${approved ? "checked" : ""}`}>
                <input
                  checked={approved}
                  onChange={(event) => setApproved(event.target.checked)}
                  type="checkbox"
                />
                <span className="check-box">{approved && <CheckIcon />}</span>
                <span>
                  <strong>I approve this search mission.</strong>
                  FoundLine may contact only the locations above and share only the details shown
                  as safe.
                </span>
              </label>

              <div className="panel-footer">
                <button className="secondary-button" onClick={() => setStep(1)}>
                  Back
                </button>
                <button
                  className="primary-button call-button"
                  disabled={!approved}
                  onClick={runMission}
                >
                  <PhoneIcon />
                  Start search mission
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="panel results-panel">
              <div className="panel-heading results-heading">
                <div>
                  <span className="section-number">04</span>
                  <h2>{running ? "Retracing the calls..." : "Recovery timeline"}</h2>
                </div>
                <p>
                  {health?.mode === "real"
                    ? "Live CALL-E results"
                    : "Demo outcomes. No phone calls were placed."}
                </p>
              </div>

              {running && (
                <div className="calling-state">
                  <div className="signal">
                    <span />
                    <span />
                    <span />
                  </div>
                  <h3>Contacting approved locations</h3>
                  <p>Private ownership proof is staying on this device.</p>
                </div>
              )}

              {error && (
                <div className="error-banner">
                  <strong>Mission paused</strong>
                  {error}
                </div>
              )}

              {!running && results.length > 0 && (
                <>
                  {possibleMatch && (
                    <div className="match-banner">
                      <div className="match-badge">
                        <CheckIcon />
                      </div>
                      <div>
                        <small>Possible match</small>
                        <h3>{possibleMatch.venueName} may have your item.</h3>
                        <p>{possibleMatch.followUpInstructions}</p>
                      </div>
                      <div className="claim-box">
                        <small>Claim reference</small>
                        <strong>{possibleMatch.claimReference}</strong>
                      </div>
                    </div>
                  )}

                  <div className="timeline">
                    {results.map((result, index) => (
                      <article className={`timeline-item ${result.outcome}`} key={result.targetId}>
                        <div className="timeline-line">
                          <span>{index + 1}</span>
                        </div>
                        <div className="timeline-time">
                          {new Date(result.completedAt).toLocaleTimeString([], {
                            hour: "numeric",
                            minute: "2-digit"
                          })}
                        </div>
                        <div className="timeline-content">
                          <header>
                            <div>
                              <h3>{result.venueName}</h3>
                              <p>{result.departmentReached || "No department reached"}</p>
                            </div>
                            <span className={`outcome-pill ${result.outcome}`}>
                              {outcomeLabels[result.outcome]}
                            </span>
                          </header>
                          <p className="result-copy">{result.followUpInstructions}</p>
                          {result.evidence.length > 0 && (
                            <div className="evidence">
                              <span>Evidence</span>
                              {result.evidence[0]}
                            </div>
                          )}
                          <div className="confidence">
                            Confidence: <b>{result.confidence}</b>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                </>
              )}

              {!running && (
                <div className="results-actions">
                  <button className="secondary-button" onClick={() => setStep(2)}>
                    Review mission
                  </button>
                  <button className="primary-button" onClick={resetMission}>
                    Start a new mission
                    <ArrowIcon />
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        <section className="trust-strip">
          <div>
            <LockIcon />
            <span>
              <strong>Private by design</strong>
              Proof stays out of calls
            </span>
          </div>
          <div>
            <PhoneIcon />
            <span>
              <strong>Approval required</strong>
              You choose every number
            </span>
          </div>
          <div>
            <CheckIcon />
            <span>
              <strong>AI disclosed</strong>
              No impersonation
            </span>
          </div>
        </section>
      </main>

      <footer>
        <span>FoundLine</span>
        <p>Lost something? We’ll retrace the calls.</p>
        <button onClick={resetMission}>Delete local draft</button>
      </footer>
    </div>
  );
}

export default App;
