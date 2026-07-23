# Skill File: PlantUML for Testing — Reading Architecture Diagrams
**Version:** 0.1 (Initial AI Draft — Awaiting Expert Review)
**Domain:** OSS Service Assurance — Test Case Generation Pipeline
**Agent:** QA Engineer (Agent 4) and QA Lead (Agent 5)
**Status:** DRAFT — This is a cross-cutting skill file. It covers reading PlantUML diagrams to extract test steps and coverage gaps. It does not cover writing PlantUML (that is Agent 3's skill file).

---

## How to use this file

This file teaches Agents 4 and 5 how to read PlantUML diagrams produced by Agent 3 and extract actionable information for test case design and coverage review. You do not need to write PlantUML — only read and interpret it.

---

## SECTION 1: Why PlantUML Diagrams Matter for Testing

PlantUML diagrams from Agent 3 encode the following information that is critical for test design:

- **Sequence diagrams** → test steps and expected results for each interaction
- **Component diagrams** → scope boundaries, integration points to be tested
- **Activity diagrams** → decision branches, each branch is a test scenario

Every `alt` block in a sequence diagram is a separate test scenario. Every decision point (diamond) in an activity diagram is a separate test scenario. Your job is to extract these systematically.

---

## SECTION 2: Reading Sequence Diagrams

### 2.1 How to extract test steps from a sequence diagram

A sequence diagram shows messages flowing between participants in time order. Each message becomes a test step or an expected result.

**Example sequence diagram fragment:**
```
SE -> CMDB: GET /devices?since={last_sync_timestamp}
CMDB --> SE: 200 OK — device list (delta)
SE -> IM: POST /inventory {device_data}
IM --> SE: 201 Created
```

**Extracted test steps:**
1. Trigger sync engine execution
2. Verify sync engine calls CMDB API: `GET /devices` with `since` parameter set to the last sync timestamp
3. Verify CMDB API returns HTTP 200 with device list
4. Verify sync engine calls Inventory Manager: `POST /inventory` with the device data from CMDB
5. Verify Inventory Manager returns HTTP 201 Created

### 2.2 How to extract test scenarios from `alt` blocks

Every `alt` block in a sequence diagram represents a branching point. Each branch is a separate test scenario — the happy path and each alternative (usually failure or error) path.

**Example:**
```
alt CMDB API available
    CMDB --> SE: 200 OK — device list
    [happy path continues]
else CMDB API unavailable
    CMDB --> SE: 503 / timeout
    SE -> AM: Raise alert: CMDB sync failure
end
```

**Extracted test scenarios:**
- **Scenario A (happy path):** CMDB API available and returns 200 OK
- **Scenario B (failure path):** CMDB API unavailable — verify alert is raised and sync halts gracefully

### 2.3 Notes in sequence diagrams

Notes (lines beginning with `note`) contain important test context:
- Timing constraints (`Polling interval: 15 min` → test must verify polling frequency)
- Thresholds (`Alert if consecutive failures > threshold` → test must use the threshold value as a boundary condition)
- Assumptions (`Assumed: max 1000 records per page` → test must include a pagination scenario)

---

## SECTION 3: Reading Component Diagrams

### 3.1 How to identify what to test

Component diagrams define scope. The rule is simple:
- Components inside "IN SCOPE FOR TESTING" rectangles → must have test coverage
- Components inside "EXTERNAL DEPENDENCIES" rectangles → must be mocked or stubbed in tests, not tested directly

### 3.2 How to identify integration points

Every arrow between components in a component diagram is an integration point that needs at least one test case. The annotation on the arrow tells you the protocol and API — use this for test preconditions.

**Example:**
```
CA --> CAPI : REST GET /devices (TM Forum TMF639)
```

**What this tells you:**
- An API call from the CMDB Adapter to the CMDB REST API must be tested
- The test must verify the correct endpoint is called
- The test must cover what happens when this call fails (CAPI is in external dependencies → stub the failure)

### 3.3 Notes in component diagrams

Notes on component diagrams (especially on external dependencies) contain assumed behaviours. These become test preconditions:
```
Assumed behaviour:
- Returns delta since timestamp
- Max 1000 records per page
- Rate limit: 100 req/min
- Timeout: 30s
```

This tells you:
- Tests should set up the stub to return delta data since a timestamp
- Tests should include a pagination scenario (multiple pages)
- Tests should include a rate limit scenario (if applicable to scope)
- Tests should include a timeout scenario (stub returns no response within 30s)

---

## SECTION 4: Reading Activity Diagrams

### 4.1 How to extract test scenarios from decision points

Every `if/else` decision in an activity diagram is a test scenario boundary. Each branch is a separate scenario.

**Counting scenarios from an activity diagram:**
1. Count the number of `if/else` blocks
2. Each `if/else` produces at least 2 scenarios (yes branch and no branch)
3. Nested `if/else` blocks multiply the scenarios

**Example activity diagram fragment:**
```
if (API response received within 30s?) then (yes)
    if (HTTP 200?) then (yes)
        if (Device list non-empty?) then (yes)
            [process devices]
        else (empty)
            [log no changes]
        endif
    else (HTTP error)
        [log error]
    endif
else (timeout)
    [raise alert]
endif
```

**Scenarios derived:**
1. API responds within 30s, HTTP 200, device list non-empty → process devices
2. API responds within 30s, HTTP 200, device list empty → log no changes
3. API responds within 30s, HTTP error → log error
4. API does not respond within 30s (timeout) → raise alert

### 4.2 Loop blocks

`loop` blocks in activity diagrams indicate iteration. For each loop, create:
- A test with zero iterations (empty loop — what if there is nothing to iterate over?)
- A test with one iteration (single item)
- A test with multiple iterations (typical case)
- A test with a failure inside the loop (one item fails mid-loop — does the loop continue or abort?)

---

## SECTION 5: Coverage Verification Using Diagrams (Agent 5)

### 5.1 How Agent 5 uses diagrams for coverage review

Agent 5 uses the PlantUML diagrams from Agent 3 as a coverage checklist:

**Sequence diagram coverage check:**
- Every `alt` block in every sequence diagram → at least one test case in Agent 4's suite
- Every `note` containing a threshold or timing constraint → at least one boundary test case

**Component diagram coverage check:**
- Every arrow between in-scope components → at least one integration test case
- Every external dependency → at least one mocked failure test case

**Activity diagram coverage check:**
- Every decision branch → at least one test case
- Every loop → tests for empty, single, and multiple iterations

### 5.2 Coverage gap identification

When reviewing Agent 4's test suite against the diagrams:

1. List every `alt` block from all sequence diagrams
2. For each `alt` block, find the corresponding test case(s) in Agent 4's output
3. Mark as covered, partially covered, or not covered
4. Repeat for activity diagram decision points
5. Repeat for component diagram integration arrows

Any `alt` block, decision branch, or integration arrow with no corresponding test case is a **coverage gap** that must be flagged.

---

## Document Control

| Field | Value |
|---|---|
| File name | plantuml_for_testing.md |
| Version | 0.1 |
| Status | Initial AI Draft |
| Created | May 2026 |