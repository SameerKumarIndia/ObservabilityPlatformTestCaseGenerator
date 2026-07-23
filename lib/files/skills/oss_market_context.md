# Skill File: OSS Service Assurance — Market Context
**Version:** 0.1 (Initial AI Draft — Awaiting Expert Review)
**Domain:** OSS Service Assurance — Test Case Generation Pipeline
**Agent:** All agents (cross-cutting context file)
**Status:** DRAFT — Lower expert input burden than specialist files. Expert review should focus on validating market accuracy and adding recent developments.

---

## How to use this file

This file provides market, industry, and competitive context for all five agents in the OSS test case generation pipeline. It ensures every agent makes judgements that are grounded in the reality of the OSS/BSS market rather than working from abstract specifications alone.

---

## SECTION 1: The OSS/BSS Market

### 1.1 What OSS and BSS mean

**OSS (Operations Support Systems):** Software systems used by telecom operators to manage their network infrastructure. Covers network inventory, fault management, performance management, service activation, and configuration management.

**BSS (Business Support Systems):** Software systems used to manage the business side — billing, customer management, order management, and revenue assurance. BSS systems interact with OSS systems at service activation and fault management boundaries.

**The boundary is blurring:** Modern platforms increasingly cover both OSS and BSS functions. ServiceNow, for example, is traditionally a BSS/ITSM platform but is increasingly used for OSS workflows including network incident management.

### 1.2 OSS Service Assurance specifically

Service Assurance is the OSS discipline concerned with maintaining service quality. It encompasses:
- **Fault Management:** Detecting, correlating, and resolving network faults
- **Performance Management:** Monitoring KPIs and detecting degradation
- **Service Impact Analysis:** Determining which services and customers are affected by a fault
- **SLA Management:** Tracking compliance with service level commitments
- **Root Cause Analysis:** Identifying the underlying cause of a fault or performance issue

### 1.3 Key market drivers

**Network complexity growth:** 5G, cloud-native network functions, Open RAN, and multi-cloud deployments have dramatically increased the complexity of what OSS systems must manage.

**AIOps adoption:** Operators are increasingly using AI/ML for alarm correlation, anomaly detection, and predictive fault management. This changes the testing challenges — AI-based systems are harder to test deterministically.

**Vendor consolidation:** The OSS market has consolidated around a smaller number of major vendors (Ericsson, Nokia, Amdocs, NetCracker, Comarch, IBM, HP/Micro Focus). Each has different integration approaches and API standards compliance.

**Open standards push:** TM Forum's Open APIs (TMF Open API) are increasingly used for OSS integration. IETF, 3GPP, and ETSI standards define network management interfaces. However, vendor implementations frequently deviate from standards.

**[EXPERT INPUT REQUIRED]:** What are the most significant current market trends in OSS Service Assurance that affect how systems are tested? What new integration patterns are becoming common?

---

## SECTION 2: Key Systems and Platforms

### 2.1 Observability and assurance platforms

Major platforms deployed by telecom operators:
- **Ericsson ENIQ / Network Analytics:** Performance and fault management for Ericsson networks
- **Nokia NetAct:** OSS platform for Nokia networks
- **IBM Tivoli Netcool:** Widely deployed multi-vendor alarm management and event correlation
- **Micro Focus (OpenText) Network Operations Management (NOM):** Multi-vendor OSS
- **Grafana / Prometheus / OpenTelemetry:** Open-source observability stack increasingly used in cloud-native deployments
- **Dynatrace / Datadog / New Relic:** Commercial observability platforms from IT market entering telecom

**[EXPERT INPUT REQUIRED]:** Which observability platforms are most commonly deployed in the target market? What are the known integration behaviours and API characteristics of each?

### 2.2 CMDB platforms

- **ServiceNow CMDB:** Most widely deployed CMDB in telecom operators as of the mid-2020s. Uses CMDB classes and relationships. REST API (Table API) is well-documented.
- **BMC Helix CMDB:** Common in larger enterprises and some operators. REST API available.
- **iTop:** Open-source CMDB used by some operators for network-specific inventory
- **Custom/legacy CMDBs:** Many operators have home-grown or legacy CMDB solutions with proprietary APIs

### 2.3 ITSM and ticketing platforms

- **ServiceNow:** Dominant ITSM platform in telecom. Incident, Change, and Problem management modules.
- **BMC Remedy:** Legacy ITSM platform, still deployed at many operators
- **Jira Service Management:** Growing in cloud-native and DevOps-oriented teams
- **Proprietary OSS-integrated ticketing:** Some operators have ticketing built into their OSS platform

### 2.4 Integration middleware

- **Apache Kafka:** Event streaming widely used for alarm and event distribution
- **MuleSoft / IBM App Connect:** Integration platform for API mediation
- **Custom REST adapters:** Many operators build custom integration adapters
- **TM Forum Open API framework:** Standard REST API definitions for OSS/BSS integration

---

## SECTION 3: Regulatory and Standards Context

### 3.1 Relevant standards bodies

**TM Forum:** Produces the eTOM (enhanced Telecom Operations Map) business process framework and Open API specifications. Most relevant for OSS integration design.

**3GPP:** Defines management interfaces for 3G/4G/5G network functions. 3GPP TS 28.xxx series covers network management.

**ETSI:** European standards for telecom network management. ETSI NFV standards are relevant for virtual and cloud-native network management.

**ITU-T:** International standards for network management. ITU-T M.3010 (TMN architecture) and X.733 (alarm reporting) are most relevant for OSS.

**IETF:** Internet standards including SNMP (RFC 1157/3411), YANG (RFC 7950), and RESTCONF (RFC 8040) for network device management.

### 3.2 Key standards for OSS integration

| Standard | Description | Relevance to testing |
|---|---|---|
| TM Forum TMF639 | Resource Inventory Management API | CMDB integration API standard |
| TM Forum TMF621 | Trouble Ticket API | Incident/ServiceNow integration |
| TM Forum TMF642 | Alarm Management API | Alarm federation and management |
| ITU-T X.733 | Alarm reporting definition | Alarm attribute standards |
| 3GPP TS 28.532 | 5G Fault Management | 5G network alarm management |
| IETF RFC 7950 | YANG data modelling | Network device data models |

---

## SECTION 4: Operational Context

### 4.1 How telecom operators run their networks

**NOC (Network Operations Centre):** The primary operational team monitoring network alarms and performance. Operates 24/7. First-line response to network events.

**NOC tools:** Alarm console (primary), performance dashboards, topology maps, ticketing system, knowledge base.

**Escalation chain:** NOC → L2 Support (specialist engineers) → L3 (vendor support or core engineering) → Major Incident Management

**SLA pressures:** Operators have strict SLAs with enterprise customers and regulators. Major incidents (P1/P2) require response within minutes and resolution within hours. This drives the sensitivity around alarm storm noise reduction and incident display accuracy.

### 4.2 Why integration testing matters operationally

**CMDB sync failures:** If the CMDB sync fails silently, the observability platform may be monitoring devices that no longer exist, or missing devices that were recently added. This leads to false positives (alarms for decommissioned devices) and missed coverage (no monitoring for new devices).

**ServiceNow integration failures:** If incidents stop appearing in the alarm console, NOC operators lose context about ongoing incidents when managing alarms. This increases resolution time and risks duplicate investigation effort.

**[EXPERT INPUT REQUIRED]:** What OSS integration failures have had the most significant operational impact in real deployments? What failure modes are most feared by NOC operations teams?

---

## SECTION 5: Testing Environment Context

### 5.1 Typical OSS test environment characteristics

**Lab environment:** A controlled environment with reduced-scale versions of production systems. May use simulators for network elements. Used for functional and integration testing.

**Pre-production / staging:** An environment that mirrors production configuration. Used for regression testing and acceptance testing.

**Production:** Real network. Some operators permit limited testing in production (canary testing, smoke tests post-deployment). Most testing should occur in pre-production.

### 5.2 Common test environment challenges

**[EXPERT INPUT REQUIRED]:**
- What test environment limitations are most commonly encountered in OSS testing?
- What production behaviours are difficult to replicate in test environments?
- What test data volume and diversity challenges arise in OSS testing?

---

## Document Control

| Field | Value |
|---|---|
| File name | oss_market_context.md |
| Version | 0.1 |
| Status | Initial AI Draft |
| Created | May 2026 |

**Sections requiring expert review:**
- Section 1.3 — current market trends affecting testing
- Section 2.1 — platform-specific integration behaviours
- Section 4.2 — operational impact of integration failures
- Section 5.2 — test environment challenges