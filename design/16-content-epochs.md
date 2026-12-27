<!-- Generated compatibility pointer. Do not edit directly. -->

> Canonical content is in [10-design.md](10-design.md). This file preserves pre-migration relative links and section anchors only.

# Content Epochs — Live Content Without a Reload

## 1. The Gap This Closes

## 2. Terms

## 3. Data Model

### 3.1 The log carries epoch entries

### 3.2 Sequence numbers and randomness

### 3.3 Format version

### 3.4 The archive

### 3.5 A migrated load leaves a migration entry

## 4. Module Boundaries

### 4.1 The engine resolves by state

### 4.2 The channel is a session-layer port

### 4.3 The in-memory archive

## 5. Control Flow

### 5.1 Publishing

### 5.1a Restoring at boot

### 5.2 Creating a session

### 5.3 The adoption points

### 5.4 `adoptContent`, step by step

### 5.5 The story-graph rule

### 5.6 Replay and branching

### 5.7 Strings across an adoption

### 5.8 Simulation and world-graph: rewrite what was copied

### 5.9 The simulation rule

### 5.10 The world-graph rule

## 6. Distribution

## 7. Failure Modes

## 8. Concurrency and Ordering

## 9. Alternatives Considered

## 10. Story Extension Is Subsumed

## 11. Open Questions
