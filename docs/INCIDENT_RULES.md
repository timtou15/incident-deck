# Incident rules

Every number on screen comes from the rules below. They live in `src/engine/` as pure functions. The concepts are common practice in incident response; the weights are illustrative.

## 1. From alerts to groups (`alerts.js`)

| Step | Rule | Default | Why |
|---|---|---|---|
| Hold | An alert that clears by itself sooner than this never pages anyone | 2 min | Most short blips need no person |
| Dedupe | Same monitor on the same service, repeated inside the window, is one signal. The host is ignored | 10 min | Forty pods with one problem are one problem |
| Flapping | A signal that fires, clears and fires again this many times in an hour is held | 4 cycles | It is a monitor to fix, not an incident |
| Correlate | Signals join a group when they are close in time **and** one service depends on the other | 15 min, 2 calls | A failing database also makes its callers alert |

Details that matter:

- **Cycles, not alerts.** Six hosts failing at the same moment is an outage. A new cycle only starts after everything has cleared.
- **Sharing a dependency is not a link.** `notifications` and `webhooks` both use `event-bus`. If neither needs the other, they stay apart, otherwise the message bus would merge half of the platform.
- **Probable origin** is the failing service that explains most of the others, meaning they depend on it.

## 2. Severity (`severity.js`)

| Factor | Points |
|---|---|
| Service tier | tier 1: 30, tier 2: 18, tier 3: 8 |
| Customer impact | 0.7 per percent of active customers, up to 35 |
| Symptom | errors or unavailable 15, slowness 10, delay 6, near its limit 4, failed job 3 |
| Moves money | 10 |
| Spread | 2 per extra service alerting, up to 10 |
| Workaround exists | −10 |

SEV-1 from 70 points, SEV-2 from 48, SEV-3 from 25, SEV-4 below. A person can set another level. Going **below** the suggestion needs a written reason.

For a group that nobody has declared yet, impact is estimated: the share of customers who use the service, times how much of it the symptom touches, reduced to 40% when the alert is only a warning.

## 3. Clocks (`sla.js`)

| | Acknowledge | Public update | Resolve |
|---|---|---|---|
| SEV-1 | 5 min | every 30 min | 1 h |
| SEV-2 | 15 min | every 30 min | 4 h |
| SEV-3 | 1 h | none | 24 h |
| SEV-4 | 8 h | none | 72 h |

A clock is at risk from 75% of its time. The queue shows the clock that needs attention first: late, then at risk, then the nearest one.

## 4. Lifecycle and guards (`lifecycle.js`)

`triggered → investigating → identified → monitoring → resolved`, one step at a time.

| To | Needs |
|---|---|
| Investigating | someone to acknowledge the page |
| Identified | a cause: change, capacity, configuration, provider or bug |
| Monitoring | a note saying what stopped the impact |
| Resolved | for SEV-1 and SEV-2, at least one public update |

Risky runbook steps (failover, rollback, purge) need an incident commander who is not the person acting.

## 5. Public updates (`comms.js`)

| Finding | Effect | Example |
|---|---|---|
| Shorter than 40 characters | blocks | "We are on it" |
| Internal name, host, IP or metric | blocks | "payments-api is failing" |
| Blame | blocks | "human error" |
| Promise of a time | warns | "fixed in 10 minutes" |
| No customer impact | warns | |
| No next update | warns, except when resolved | |

Only hyphenated service names are treated as internal. "Notifications" is an ordinary word.

## 6. Error budget and uptime (`slo.js`)

`budget = 30 days × (1 − SLO)`. An SLO of 99.95% allows 21.6 minutes. Minutes count in full for a SEV-1, 30% for a SEV-2, 5% for a SEV-3 and nothing for a SEV-4. Impact ends when the incident is mitigated, not when it is closed. Only the main service of an incident spends its budget.

## 7. Metrics (`metrics.js`)

| Metric | From | To | Target |
|---|---|---|---|
| MTTD | impact starts | first alert | |
| MTTA | first alert | acknowledged | 5 min |
| MTTR | first alert | resolved | 45 min |
| Updates on time | | no silence longer than promised | 90% |
| Noise removed | | 1 − groups ÷ alerts | 85% |

The averages use SEV-1 and SEV-2 only, because those page people. A post-mortem is due five days after a SEV-1 or SEV-2 is resolved.

## 8. Tuning lab (`lab.js`)

The synthetic alerts carry the failure that caused them, so a setting can be judged:

- **Split**: one failure reached people as several groups.
- **Mixed**: one group held unrelated failures.
- **Missed**: a real failure never reached anyone. A setting that misses more than today is *unsafe* and needs an explicit confirmation.
- **False alarms**: groups with no real failure.

With the default data, waiting 8 minutes instead of 2 cuts the groups from 74 to 21 and loses 3 real failures. That trade-off is the point of the screen.

In production nobody has this ground truth. Teams approximate it by labelling past pages as useful or not.
