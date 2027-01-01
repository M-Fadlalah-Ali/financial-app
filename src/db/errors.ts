/**
 * Base error for domain-level failures.
 */
export class DomainError extends Error {
  constructor(message: string) {
    super(message);
  }
}

/**
 * Used when input values are invalid.
 */
export class ValidationError extends DomainError {
  constructor(message: string) {
    super(message);
  }
}

/**
 * Used when an operation would violate the wallet's no-negative-balance rule.
 * Reference: 01 §3.2.
 */
export class InsufficientBalanceError extends DomainError {
  constructor(message: string) {
    super(message);
  }
}

/**
 * Used when an operation would create a historical negative balance.
 * Reference: 03 §6.15.
 */
export class HistoricalNegativeBalanceError extends DomainError {
  constructor(message: string) {
    super(message);
  }
}

/**
 * Used when an operation targets an archived entity where modification is prohibited.
 * Reference: 03 §6.8.
 */
export class ArchivedEntityError extends DomainError {
  constructor(message: string) {
    super(message);
  }
}

/**
 * Used for concurrency-related domain failures.
 * Reference: 03 §6.16.
 */
export class ConcurrencyError extends DomainError {
  constructor(message: string) {
    super(message);
  }
}

/**
 * Used when a save fails because device storage is full.
 * Reference: 2.38.0 — QA review item 4 (owner-approved round).
 */
export class StorageFullError extends DomainError {
  constructor(message: string) {
    super(message);
  }
}