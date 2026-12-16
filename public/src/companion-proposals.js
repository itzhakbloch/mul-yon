// Platform-neutral companion proposal contract and local practice ledger.
// Pure module: no DOM, storage, network, or adapter access. Proposals are inert
// previews until an explicit confirmation object is supplied AND a validator
// approves the exact expected ledger change. Nothing here mints value or lets
// an adapter mutate state directly.

export const COMPANION_PROPOSAL_VERSION = 1;
export const COMPANION_LEDGER_VERSION = 1;
export const COMPANION_LEDGER_STORAGE_KEY = "mulyon.companion.ledger.v1";
export const COMPANION_PROPOSAL_KINDS = Object.freeze(["inventory", "purchase", "schedule"]);
export const COMPANION_PROPOSAL_TOOLS = Object.freeze(COMPANION_PROPOSAL_KINDS.map(kind => `proposal:${kind}`));
export const COMPANION_PROPOSAL_STATUSES = Object.freeze(["pending", "confirmed", "cancelled", "rejected", "expired"]);
export const DEFAULT_PROPOSAL_TTL_MS = 5 * 60 * 1000;
export const MAX_PROPOSAL_QUANTITY = 99;
export const MAX_PROPOSAL_UNIT_PRICE = 100000;
export const MAX_PURCHASE_TOTAL = 1000000;
export const MIN_SCHEDULE_DURATION_MINUTES = 15;
export const MAX_SCHEDULE_DURATION_MINUTES = 240;
export const MAX_SCHEDULE_SLOTS = 12;
export const MAX_INVENTORY_STACK = 99;
export const MAX_INVENTORY_ITEMS = 64;
export const DEFAULT_LEDGER_TOKENS = 20;

const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;
const REQUEST_KEYS = Object.freeze({
  inventory: new Set(["kind", "action", "itemId", "itemName", "quantity"]),
  purchase: new Set(["kind", "itemId", "itemName", "quantity", "unitPrice", "currency"]),
  schedule: new Set(["kind", "slotId", "title", "hour", "durationMinutes"])
});
const PROPOSAL_KEYS = new Set([
  "version", "id", "kind", "tool", "status", "personaId", "personaName",
  "request", "totalCost", "createdAt", "expiresAt", "resolvedAt",
  "resolutionReason", "receipt"
]);
const LEDGER_KEYS = new Set(["version", "inventory", "balances", "schedule"]);
const INVENTORY_ITEM_KEYS = new Set(["itemId", "itemName", "quantity"]);
const SCHEDULE_SLOT_KEYS = new Set(["slotId", "title", "hour", "durationMinutes"]);
const PROPOSAL_TITLES = Object.freeze({
  inventory: "Inventory proposal",
  purchase: "Purchase proposal",
  schedule: "Schedule proposal"
});
const PROPOSAL_STATUS_LABELS = Object.freeze({
  pending: "Awaiting your confirmation",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
  rejected: "Rejected",
  expired: "Expired",
  invalid: "Invalid"
});

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function checkUnknownKeys(errors, value, allowed, path) {
  if (!isPlainObject(value)) {
    errors.push(`${path}: expected an object`);
    return false;
  }
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(`${path}.${key}: unknown field`);
  }
  return true;
}

function cleanDisplayName(value, max) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (trimmed.length < 2 || trimmed.length > max || CONTROL_CHARS.test(trimmed)) return null;
  return trimmed;
}

function validateId(errors, value, path, max = 48) {
  if (typeof value !== "string" || value.length > max || !ID_PATTERN.test(value)) {
    errors.push(`${path}: expected a kebab-case identifier`);
  }
}

function validateRequestShape(request) {
  const errors = [];
  if (!isPlainObject(request)) return ["proposal request: expected an object"];
  const kind = request.kind;
  if (!COMPANION_PROPOSAL_KINDS.includes(kind)) {
    return [`proposal request.kind: expected inventory, purchase, or schedule`];
  }
  checkUnknownKeys(errors, request, REQUEST_KEYS[kind], "proposal request");
  if (kind === "inventory") {
    if (request.action !== "add" && request.action !== "remove") {
      errors.push("proposal request.action: expected add or remove");
    }
    validateId(errors, request.itemId, "proposal request.itemId");
    if (!cleanDisplayName(request.itemName, 60)) errors.push("proposal request.itemName: expected 2-60 printable characters");
    if (!Number.isInteger(request.quantity) || request.quantity < 1 || request.quantity > MAX_PROPOSAL_QUANTITY) {
      errors.push(`proposal request.quantity: expected an integer from 1 to ${MAX_PROPOSAL_QUANTITY}`);
    }
  } else if (kind === "purchase") {
    validateId(errors, request.itemId, "proposal request.itemId");
    if (!cleanDisplayName(request.itemName, 60)) errors.push("proposal request.itemName: expected 2-60 printable characters");
    if (!Number.isInteger(request.quantity) || request.quantity < 1 || request.quantity > MAX_PROPOSAL_QUANTITY) {
      errors.push(`proposal request.quantity: expected an integer from 1 to ${MAX_PROPOSAL_QUANTITY}`);
    }
    if (!Number.isInteger(request.unitPrice) || request.unitPrice < 1 || request.unitPrice > MAX_PROPOSAL_UNIT_PRICE) {
      errors.push(`proposal request.unitPrice: expected an integer from 1 to ${MAX_PROPOSAL_UNIT_PRICE}`);
    }
    if (request.currency !== "tokens") errors.push("proposal request.currency: expected tokens");
    if (Number.isInteger(request.quantity) && Number.isInteger(request.unitPrice)
      && request.quantity * request.unitPrice > MAX_PURCHASE_TOTAL) {
      errors.push(`proposal request: total cost exceeds ${MAX_PURCHASE_TOTAL} tokens`);
    }
  } else if (kind === "schedule") {
    validateId(errors, request.slotId, "proposal request.slotId");
    if (!cleanDisplayName(request.title, 60)) errors.push("proposal request.title: expected 2-60 printable characters");
    if (!Number.isInteger(request.hour) || request.hour < 0 || request.hour > 23) {
      errors.push("proposal request.hour: expected an integer from 0 to 23");
    }
    if (!Number.isInteger(request.durationMinutes)
      || request.durationMinutes < MIN_SCHEDULE_DURATION_MINUTES
      || request.durationMinutes > MAX_SCHEDULE_DURATION_MINUTES
      || request.durationMinutes % 15 !== 0) {
      errors.push("proposal request.durationMinutes: expected 15-240 minutes in 15-minute steps");
    }
  }
  return errors;
}

export function validateCompanionProposalRequest(request) {
  return validateRequestShape(request);
}

export function normalizeCompanionProposalRequest(request) {
  const errors = validateRequestShape(request);
  if (errors.length) throw new Error(`Invalid proposal request: ${errors.join("; ")}`);
  if (request.kind === "inventory") {
    return {
      kind: "inventory",
      action: request.action,
      itemId: request.itemId,
      itemName: cleanDisplayName(request.itemName, 60),
      quantity: request.quantity
    };
  }
  if (request.kind === "purchase") {
    return {
      kind: "purchase",
      itemId: request.itemId,
      itemName: cleanDisplayName(request.itemName, 60),
      quantity: request.quantity,
      unitPrice: request.unitPrice,
      currency: "tokens"
    };
  }
  return {
    kind: "schedule",
    slotId: request.slotId,
    title: cleanDisplayName(request.title, 60),
    hour: request.hour,
    durationMinutes: request.durationMinutes
  };
}

function requestTotalCost(request) {
  return request.kind === "purchase" ? request.quantity * request.unitPrice : 0;
}

export function formatCompanionProposalSummary(request) {
  const normalized = normalizeCompanionProposalRequest(request);
  if (normalized.kind === "inventory") {
    return `${normalized.action === "add" ? "Add" : "Remove"} ${normalized.quantity}× ${normalized.itemName} ${normalized.action === "add" ? "to" : "from"} your inventory.`;
  }
  if (normalized.kind === "purchase") {
    const total = requestTotalCost(normalized);
    return `Buy ${normalized.quantity}× ${normalized.itemName} for ${total} tokens (${normalized.unitPrice} tokens each).`;
  }
  const hour = String(normalized.hour).padStart(2, "0");
  return `Schedule "${normalized.title}" at ${hour}:00 for ${normalized.durationMinutes} minutes (slot ${normalized.slotId}).`;
}

export function validateCompanionProposal(proposal) {
  const errors = [];
  if (!checkUnknownKeys(errors, proposal, PROPOSAL_KEYS, "proposal")) return errors;
  if (proposal.version !== COMPANION_PROPOSAL_VERSION) errors.push(`proposal.version: expected ${COMPANION_PROPOSAL_VERSION}`);
  if (typeof proposal.id !== "string" || proposal.id.length < 1 || proposal.id.length > 64 || !ID_PATTERN.test(proposal.id)) {
    errors.push("proposal.id: expected a kebab-case identifier");
  }
  if (!COMPANION_PROPOSAL_KINDS.includes(proposal.kind)) {
    errors.push("proposal.kind: expected inventory, purchase, or schedule");
  } else if (proposal.tool !== `proposal:${proposal.kind}`) {
    errors.push("proposal.tool: expected the matching proposal tool");
  }
  if (!COMPANION_PROPOSAL_STATUSES.includes(proposal.status)) {
    errors.push("proposal.status: expected pending, confirmed, cancelled, rejected, or expired");
  }
  if (typeof proposal.personaId !== "string" || !ID_PATTERN.test(proposal.personaId)) {
    errors.push("proposal.personaId: expected a kebab-case identifier");
  }
  if (!cleanDisplayName(proposal.personaName, 60)) errors.push("proposal.personaName: expected 2-60 printable characters");
  const requestErrors = validateRequestShape(proposal.request);
  errors.push(...requestErrors);
  if (!requestErrors.length) {
    if (proposal.request.kind !== proposal.kind) errors.push("proposal.request.kind: must match proposal.kind");
    const expectedCost = requestTotalCost(proposal.request);
    if (proposal.totalCost !== expectedCost) errors.push(`proposal.totalCost: expected ${expectedCost}`);
  }
  if (typeof proposal.createdAt !== "number" || !Number.isFinite(proposal.createdAt) || proposal.createdAt < 0) {
    errors.push("proposal.createdAt: expected a non-negative timestamp");
  }
  if (typeof proposal.expiresAt !== "number" || !Number.isFinite(proposal.expiresAt)
    || (Number.isFinite(proposal.createdAt) && proposal.expiresAt <= proposal.createdAt)) {
    errors.push("proposal.expiresAt: expected a timestamp after createdAt");
  }
  if (Object.hasOwn(proposal, "resolvedAt") && (typeof proposal.resolvedAt !== "number" || !Number.isFinite(proposal.resolvedAt))) {
    errors.push("proposal.resolvedAt: expected a timestamp");
  }
  if (Object.hasOwn(proposal, "resolutionReason") && (typeof proposal.resolutionReason !== "string" || proposal.resolutionReason.length > 200)) {
    errors.push("proposal.resolutionReason: expected a string up to 200 characters");
  }
  if (Object.hasOwn(proposal, "receipt") && !isPlainObject(proposal.receipt)) {
    errors.push("proposal.receipt: expected an object");
  }
  if (proposal.status === "confirmed" && !Object.hasOwn(proposal, "resolvedAt")) {
    errors.push("proposal.resolvedAt: required for confirmed proposals");
  }
  return errors;
}

function cloneProposal(proposal) {
  const copy = { ...proposal, request: { ...proposal.request } };
  if (isPlainObject(proposal.receipt)) copy.receipt = { ...proposal.receipt };
  return copy;
}

export function createCompanionProposal(request, {
  personaId,
  personaName = "Companion",
  now = Date.now(),
  ttlMs = DEFAULT_PROPOSAL_TTL_MS,
  proposalId = "p1"
} = {}) {
  const normalized = normalizeCompanionProposalRequest(request);
  if (typeof personaId !== "string" || !ID_PATTERN.test(personaId)) {
    throw new Error("Proposal personaId must be a kebab-case identifier.");
  }
  const cleanPersonaName = cleanDisplayName(personaName, 60);
  if (!cleanPersonaName) throw new Error("Proposal personaName must be 2-60 printable characters.");
  if (typeof proposalId !== "string" || proposalId.length < 1 || proposalId.length > 64 || !ID_PATTERN.test(proposalId)) {
    throw new Error("Proposal id must be a kebab-case identifier.");
  }
  if (!Number.isFinite(now) || now < 0) throw new Error("Proposal timestamp must be a non-negative finite number.");
  if (!Number.isFinite(ttlMs) || ttlMs <= 0) throw new Error("Proposal ttlMs must be a positive finite number.");
  return {
    version: COMPANION_PROPOSAL_VERSION,
    id: proposalId,
    kind: normalized.kind,
    tool: `proposal:${normalized.kind}`,
    status: "pending",
    personaId,
    personaName: cleanPersonaName,
    request: normalized,
    totalCost: requestTotalCost(normalized),
    createdAt: now,
    expiresAt: now + ttlMs
  };
}

export function isCompanionProposalPermitted(persona, kind) {
  if (!isPlainObject(persona) || typeof persona.id !== "string" || !ID_PATTERN.test(persona.id)) return false;
  if (!COMPANION_PROPOSAL_KINDS.includes(kind)) return false;
  const permissions = persona.permissions;
  if (!isPlainObject(permissions)) return false;
  const defaults = Array.isArray(permissions.defaultTools) ? permissions.defaultTools : [];
  const confirmation = Array.isArray(permissions.confirmationRequired) ? permissions.confirmationRequired : [];
  const tool = `proposal:${kind}`;
  return !defaults.includes(tool) && confirmation.includes(tool);
}

export function createCompanionProposalForPersona(persona, request, options = {}) {
  if (!isPlainObject(request) || !COMPANION_PROPOSAL_KINDS.includes(request.kind)) {
    const errors = validateRequestShape(request);
    throw new Error(`Invalid proposal request: ${errors.join("; ")}`);
  }
  if (!isCompanionProposalPermitted(persona, request.kind)) {
    throw new Error(`Companion is not permitted to propose ${request.kind} actions.`);
  }
  const personaName = cleanDisplayName(persona.name, 60);
  if (!personaName) throw new Error("Companion name must be 2-60 printable characters.");
  const safeOptions = isPlainObject(options) ? options : {};
  const { personaId: _ignoredPersonaId, personaName: _ignoredPersonaName, ...rest } = safeOptions;
  return createCompanionProposal(request, {
    ...rest,
    personaId: persona.id,
    personaName
  });
}

export function getCompanionProposalStatus(proposal, now = Date.now()) {
  if (!isPlainObject(proposal) || !COMPANION_PROPOSAL_STATUSES.includes(proposal.status)) return "invalid";
  if (proposal.status !== "pending") return proposal.status;
  if (!Number.isFinite(now) || !Number.isFinite(proposal.expiresAt)) return "invalid";
  return now >= proposal.expiresAt ? "expired" : "pending";
}

function proposalDetail(request) {
  if (request.kind === "inventory") {
    return request.action === "add"
      ? `Target inventory item: ${request.itemName} (${request.itemId}) ×${request.quantity}.`
      : `Remove inventory item: ${request.itemName} (${request.itemId}) ×${request.quantity}.`;
  }
  if (request.kind === "purchase") {
    return `Cost: ${request.quantity * request.unitPrice} tokens · item ${request.itemName} (${request.itemId}) ×${request.quantity}.`;
  }
  return `Slot ${request.slotId} · ${String(request.hour).padStart(2, "0")}:00 · ${request.durationMinutes} minutes.`;
}

export function describeCompanionProposalConsequences(proposal, ledger, { now = Date.now() } = {}) {
  const validation = validateCompanionProposalAgainstLedger(proposal, ledger, { now });
  if (!validation.approved) {
    return `Cannot apply: ${validation.reason || "validation did not approve this proposal."}`;
  }
  const next = validation.nextLedger;
  if (proposal.request.kind === "purchase") {
    const before = ledger.balances.tokens;
    const after = next.balances.tokens;
    return `Spend ${proposal.totalCost} tokens (${before} → ${after}) and add ${proposal.request.itemName} ×${proposal.request.quantity} to inventory.`;
  }
  if (proposal.request.kind === "inventory") {
    const item = next.inventory.find(entry => entry.itemId === proposal.request.itemId);
    if (proposal.request.action === "add") {
      return `Inventory: ${proposal.request.itemName} becomes ×${item ? item.quantity : proposal.request.quantity}.`;
    }
    return item
      ? `Inventory: ${proposal.request.itemName} becomes ×${item.quantity}.`
      : `Inventory: remove ${proposal.request.itemName} entirely.`;
  }
  const slot = next.schedule.find(entry => entry.slotId === proposal.request.slotId);
  return `Schedule: ${slot.title} at ${String(slot.hour).padStart(2, "0")}:00 for ${slot.durationMinutes} minutes becomes active after confirmation.`;
}

export function getCompanionProposalPreview(proposal, { now = Date.now(), ledger = null } = {}) {
  const errors = validateCompanionProposal(proposal);
  if (errors.length) {
    return {
      id: "",
      kind: "",
      tool: "",
      title: "Proposal",
      summary: "Invalid proposal.",
      detail: "",
      consequences: "Invalid proposal.",
      status: "invalid",
      statusLabel: PROPOSAL_STATUS_LABELS.invalid,
      pending: false,
      canConfirm: false,
      canCancel: false,
      validationCode: "invalid-proposal",
      validationReason: errors[0],
      confirmLabel: "Confirm",
      cancelLabel: "Cancel",
      personaName: "",
      expiresAt: null
    };
  }
  const status = getCompanionProposalStatus(proposal, now);
  const pending = status === "pending";
  const hasLedger = ledger !== null && ledger !== undefined;
  let validation = null;
  let consequences = "Confirm to apply after validation.";
  if (hasLedger) {
    validation = validateCompanionProposalAgainstLedger(proposal, ledger, { now });
    consequences = describeCompanionProposalConsequences(proposal, ledger, { now });
  } else if (status === "expired") {
    consequences = "Cannot apply: proposal has expired.";
  } else if (!pending) {
    consequences = "No further changes can be applied.";
  }
  const canConfirm = pending && (!hasLedger || validation?.approved === true);
  return {
    id: proposal.id,
    kind: proposal.kind,
    tool: proposal.tool,
    title: PROPOSAL_TITLES[proposal.kind],
    summary: formatCompanionProposalSummary(proposal.request),
    detail: proposalDetail(proposal.request),
    consequences,
    status,
    statusLabel: PROPOSAL_STATUS_LABELS[status],
    pending,
    canConfirm,
    canCancel: pending,
    validationCode: validation ? validation.code : pending ? "unvalidated" : status,
    validationReason: validation?.approved === false ? validation.reason || "" : "",
    confirmLabel: "Confirm",
    cancelLabel: "Cancel",
    personaName: proposal.personaName,
    expiresAt: proposal.expiresAt
  };
}

function resolveProposal(proposal, status, now, { reason = "", receipt = null } = {}) {
  const resolved = cloneProposal(proposal);
  resolved.status = status;
  if (Number.isFinite(now)) resolved.resolvedAt = now;
  if (reason) resolved.resolutionReason = String(reason).trim().slice(0, 200);
  if (receipt) resolved.receipt = { ...receipt };
  return resolved;
}

function auditTextFor(proposal, status, reason = "") {
  const summary = formatCompanionProposalSummary(proposal.request);
  if (status === "confirmed") return `Proposal ${proposal.id} confirmed: ${summary} Applied after validation.`;
  if (status === "cancelled") return `Proposal ${proposal.id} cancelled: ${summary} No changes were applied.`;
  if (status === "expired") return `Proposal ${proposal.id} expired: ${summary} No changes were applied.`;
  const detail = reason ? ` Reason: ${String(reason).slice(0, 160)}.` : "";
  return `Proposal ${proposal.id} rejected: ${summary}${detail} No changes were applied.`;
}

// Local personal practice ledger. It is explicitly not a shared economy;
// every mutation goes through proposal confirmation and validation above.
export function validateCompanionLedger(ledger) {
  const errors = [];
  if (!checkUnknownKeys(errors, ledger, LEDGER_KEYS, "ledger")) return errors;
  if (ledger.version !== COMPANION_LEDGER_VERSION) errors.push(`ledger.version: expected ${COMPANION_LEDGER_VERSION}`);
  if (!isPlainObject(ledger.balances)) {
    errors.push("ledger.balances: expected an object");
  } else {
    for (const key of Object.keys(ledger.balances)) {
      if (key !== "tokens") errors.push(`ledger.balances.${key}: unknown field`);
    }
    if (!Number.isInteger(ledger.balances.tokens) || ledger.balances.tokens < 0 || !Number.isSafeInteger(ledger.balances.tokens)) {
      errors.push("ledger.balances.tokens: expected a non-negative safe integer");
    }
  }
  if (!Array.isArray(ledger.inventory)) {
    errors.push("ledger.inventory: expected an array");
  } else {
    if (ledger.inventory.length > MAX_INVENTORY_ITEMS) errors.push(`ledger.inventory: at most ${MAX_INVENTORY_ITEMS} items`);
    const seenIds = new Set();
    ledger.inventory.forEach((item, index) => {
      const base = `ledger.inventory[${index}]`;
      if (!checkUnknownKeys(errors, item, INVENTORY_ITEM_KEYS, base)) return;
      validateId(errors, item.itemId, `${base}.itemId`);
      if (!cleanDisplayName(item.itemName, 60)) errors.push(`${base}.itemName: expected 2-60 printable characters`);
      if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > MAX_INVENTORY_STACK) {
        errors.push(`${base}.quantity: expected an integer from 1 to ${MAX_INVENTORY_STACK}`);
      }
      if (typeof item.itemId === "string") {
        if (seenIds.has(item.itemId)) errors.push(`${base}.itemId: duplicate item`);
        seenIds.add(item.itemId);
      }
    });
  }
  if (!Array.isArray(ledger.schedule)) {
    errors.push("ledger.schedule: expected an array");
  } else {
    if (ledger.schedule.length > MAX_SCHEDULE_SLOTS) errors.push(`ledger.schedule: at most ${MAX_SCHEDULE_SLOTS} slots`);
    const seenIds = new Set();
    ledger.schedule.forEach((slot, index) => {
      const base = `ledger.schedule[${index}]`;
      if (!checkUnknownKeys(errors, slot, SCHEDULE_SLOT_KEYS, base)) return;
      validateId(errors, slot.slotId, `${base}.slotId`);
      if (!cleanDisplayName(slot.title, 60)) errors.push(`${base}.title: expected 2-60 printable characters`);
      if (!Number.isInteger(slot.hour) || slot.hour < 0 || slot.hour > 23) errors.push(`${base}.hour: expected an integer from 0 to 23`);
      if (!Number.isInteger(slot.durationMinutes) || slot.durationMinutes < MIN_SCHEDULE_DURATION_MINUTES
        || slot.durationMinutes > MAX_SCHEDULE_DURATION_MINUTES || slot.durationMinutes % 15 !== 0) {
        errors.push(`${base}.durationMinutes: expected 15-240 minutes in 15-minute steps`);
      }
      if (typeof slot.slotId === "string") {
        if (seenIds.has(slot.slotId)) errors.push(`${base}.slotId: duplicate slot`);
        seenIds.add(slot.slotId);
      }
    });
    for (let first = 0; first < ledger.schedule.length; first++) {
      for (let second = first + 1; second < ledger.schedule.length; second++) {
        const a = ledger.schedule[first];
        const b = ledger.schedule[second];
        if (!Number.isInteger(a.hour) || !Number.isInteger(b.hour)
          || !Number.isInteger(a.durationMinutes) || !Number.isInteger(b.durationMinutes)) continue;
        if (a.hour * 60 < b.hour * 60 + b.durationMinutes && b.hour * 60 < a.hour * 60 + a.durationMinutes) {
          errors.push(`ledger.schedule[${second}]: overlaps ledger.schedule[${first}]`);
        }
      }
    }
  }
  return errors;
}

export function createCompanionLedger({ tokens = DEFAULT_LEDGER_TOKENS } = {}) {
  if (!Number.isInteger(tokens) || tokens < 0 || !Number.isSafeInteger(tokens)) {
    throw new Error("Ledger tokens must be a non-negative safe integer.");
  }
  return {
    version: COMPANION_LEDGER_VERSION,
    inventory: [],
    balances: { tokens },
    schedule: []
  };
}

function cloneLedger(ledger) {
  return {
    version: ledger.version,
    inventory: ledger.inventory.map(item => ({ ...item })),
    balances: { tokens: ledger.balances.tokens },
    schedule: ledger.schedule.map(slot => ({ ...slot }))
  };
}

function canonicalLedger(ledger) {
  return JSON.stringify({
    version: ledger.version,
    inventory: [...ledger.inventory].map(item => ({ ...item })).sort((first, second) => first.itemId.localeCompare(second.itemId)),
    balances: { tokens: ledger.balances.tokens },
    schedule: [...ledger.schedule].map(slot => ({ ...slot })).sort((first, second) => first.slotId.localeCompare(second.slotId))
  });
}

export function parseCompanionLedger(raw) {
  if (raw === null || raw === undefined || raw === "") return createCompanionLedger();
  let parsed = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return createCompanionLedger();
    }
  }
  if (!isPlainObject(parsed) || parsed.version !== COMPANION_LEDGER_VERSION) return createCompanionLedger();
  if (validateCompanionLedger(parsed).length) return createCompanionLedger();
  return cloneLedger(parsed);
}

export function serializeCompanionLedger(ledger) {
  const errors = validateCompanionLedger(ledger);
  if (errors.length) throw new Error(`Invalid companion ledger: ${errors.join("; ")}`);
  return JSON.stringify(cloneLedger(ledger));
}

function scheduleConflict(schedule, request) {
  const start = request.hour * 60;
  const end = start + request.durationMinutes;
  for (const slot of schedule) {
    if (slot.slotId === request.slotId) continue;
    const otherStart = slot.hour * 60;
    const otherEnd = otherStart + slot.durationMinutes;
    if (start < otherEnd && otherStart < end) return slot;
  }
  return null;
}

function computeExpectedLedger(request, ledger) {
  const next = cloneLedger(ledger);
  if (request.kind === "inventory") {
    const existing = next.inventory.find(item => item.itemId === request.itemId) || null;
    if (request.action === "add") {
      if (existing) {
        if (existing.itemName.toLowerCase() !== request.itemName.toLowerCase()) {
          return { approved: false, code: "name-mismatch", reason: "Item name does not match the existing inventory item." };
        }
        if (existing.quantity + request.quantity > MAX_INVENTORY_STACK) {
          return { approved: false, code: "stack-limit", reason: `Inventory stack limit (${MAX_INVENTORY_STACK}) would be exceeded.` };
        }
        existing.quantity += request.quantity;
      } else {
        if (next.inventory.length >= MAX_INVENTORY_ITEMS) {
          return { approved: false, code: "inventory-full", reason: "Inventory is full." };
        }
        next.inventory.push({ itemId: request.itemId, itemName: request.itemName, quantity: request.quantity });
      }
      return { approved: true, code: "approved", nextLedger: next, receipt: { kind: "inventory", action: "add" } };
    }
    if (!existing) return { approved: false, code: "missing-item", reason: "Item is not in the inventory." };
    if (existing.itemName.toLowerCase() !== request.itemName.toLowerCase()) {
      return { approved: false, code: "name-mismatch", reason: "Item name does not match the existing inventory item." };
    }
    if (existing.quantity < request.quantity) {
      return { approved: false, code: "insufficient-items", reason: "Not enough of that item is in the inventory." };
    }
    existing.quantity -= request.quantity;
    if (existing.quantity === 0) next.inventory = next.inventory.filter(item => item.itemId !== request.itemId);
    return { approved: true, code: "approved", nextLedger: next, receipt: { kind: "inventory", action: "remove" } };
  }
  if (request.kind === "purchase") {
    const total = requestTotalCost(request);
    if (next.balances.tokens < total) {
      return { approved: false, code: "insufficient-tokens", reason: `Insufficient tokens: need ${total}, have ${next.balances.tokens}.` };
    }
    const existing = next.inventory.find(item => item.itemId === request.itemId) || null;
    if (existing) {
      if (existing.itemName.toLowerCase() !== request.itemName.toLowerCase()) {
        return { approved: false, code: "name-mismatch", reason: "Item name does not match the existing inventory item." };
      }
      if (existing.quantity + request.quantity > MAX_INVENTORY_STACK) {
        return { approved: false, code: "stack-limit", reason: `Inventory stack limit (${MAX_INVENTORY_STACK}) would be exceeded.` };
      }
      existing.quantity += request.quantity;
    } else {
      if (next.inventory.length >= MAX_INVENTORY_ITEMS) {
        return { approved: false, code: "inventory-full", reason: "Inventory is full." };
      }
      next.inventory.push({ itemId: request.itemId, itemName: request.itemName, quantity: request.quantity });
    }
    next.balances.tokens -= total;
    return { approved: true, code: "approved", nextLedger: next, receipt: { kind: "purchase", totalCost: total, currency: "tokens" } };
  }
  if (request.kind === "schedule") {
    const existingIndex = next.schedule.findIndex(slot => slot.slotId === request.slotId);
    if (existingIndex >= 0) {
      const existing = next.schedule[existingIndex];
      if (existing.title.toLowerCase() !== request.title.toLowerCase()) {
        return { approved: false, code: "slot-conflict", reason: `Schedule slot ${request.slotId} is already used by ${existing.title}.` };
      }
    } else if (next.schedule.length >= MAX_SCHEDULE_SLOTS) {
      return { approved: false, code: "schedule-full", reason: `Schedule is full (${MAX_SCHEDULE_SLOTS} slots).` };
    }
    const conflict = scheduleConflict(next.schedule, request);
    if (conflict) {
      return { approved: false, code: "schedule-conflict", reason: `Schedule conflicts with ${conflict.title} at ${String(conflict.hour).padStart(2, "0")}:00.` };
    }
    const slot = {
      slotId: request.slotId,
      title: request.title,
      hour: request.hour,
      durationMinutes: request.durationMinutes
    };
    if (existingIndex >= 0) next.schedule[existingIndex] = slot;
    else next.schedule.push(slot);
    return { approved: true, code: "approved", nextLedger: next, receipt: { kind: "schedule", slotId: slot.slotId, hour: slot.hour } };
  }
  return { approved: false, code: "invalid-kind", reason: "Unsupported proposal kind." };
}

export function validateCompanionProposalAgainstLedger(proposal, ledger, { now = Date.now() } = {}) {
  const proposalErrors = validateCompanionProposal(proposal);
  if (proposalErrors.length) return { approved: false, code: "invalid-proposal", reason: proposalErrors[0] };
  const status = getCompanionProposalStatus(proposal, now);
  if (status === "expired") return { approved: false, code: "expired", reason: "Proposal has expired." };
  if (status !== "pending") return { approved: false, code: "not-pending", reason: "Proposal is no longer pending." };
  const ledgerErrors = validateCompanionLedger(ledger);
  if (ledgerErrors.length) return { approved: false, code: "invalid-ledger", reason: ledgerErrors[0] };
  return computeExpectedLedger(proposal.request, ledger);
}

function safeLedgerCopy(ledger) {
  if (!isPlainObject(ledger) || validateCompanionLedger(ledger).length) return ledger;
  return cloneLedger(ledger);
}

export function confirmCompanionProposal(proposal, ledger, {
  now = Date.now(),
  confirmation = null,
  validator = null
} = {}) {
  const proposalErrors = validateCompanionProposal(proposal);
  if (proposalErrors.length) {
    return { ok: false, code: "invalid-proposal", error: proposalErrors[0], proposal, ledger: safeLedgerCopy(ledger) };
  }
  const ledgerErrors = validateCompanionLedger(ledger);
  if (ledgerErrors.length) {
    return { ok: false, code: "invalid-ledger", error: ledgerErrors[0], proposal: cloneProposal(proposal), ledger };
  }
  const status = getCompanionProposalStatus(proposal, now);
  if (status === "expired") {
    const expired = resolveProposal(proposal, "expired", now, { reason: "Proposal expired before confirmation." });
    return {
      ok: false,
      code: "expired",
      error: "Proposal has expired.",
      proposal: expired,
      ledger: cloneLedger(ledger),
      auditText: auditTextFor(proposal, "expired")
    };
  }
  if (status !== "pending") {
    return { ok: false, code: "not-pending", error: "Proposal is no longer pending.", proposal: cloneProposal(proposal), ledger: cloneLedger(ledger) };
  }
  if (!isPlainObject(confirmation) || confirmation.confirmed !== true) {
    return {
      ok: false,
      code: "confirmation-required",
      error: "Explicit confirmation is required before applying a proposal.",
      proposal: cloneProposal(proposal),
      ledger: cloneLedger(ledger)
    };
  }
  if (confirmation.proposalId !== proposal.id || (confirmation.kind !== undefined && confirmation.kind !== proposal.kind)) {
    return {
      ok: false,
      code: "confirmation-mismatch",
      error: "Confirmation does not match this proposal.",
      proposal: cloneProposal(proposal),
      ledger: cloneLedger(ledger)
    };
  }
  if (typeof validator !== "function") {
    return {
      ok: false,
      code: "validation-required",
      error: "A validator is required before applying a proposal.",
      proposal: cloneProposal(proposal),
      ledger: cloneLedger(ledger)
    };
  }
  let validation;
  try {
    validation = validator(cloneProposal(proposal), cloneLedger(ledger), { now });
  } catch (error) {
    validation = { approved: false, code: "validator-error", reason: error?.message || "Validator failed." };
  }
  if (!isPlainObject(validation) || validation.approved !== true) {
    const reason = String(validation?.reason || "Proposal was not approved by validation.").slice(0, 200);
    const rejected = resolveProposal(proposal, "rejected", now, { reason });
    return {
      ok: false,
      code: validation?.code || "rejected",
      error: reason,
      proposal: rejected,
      ledger: cloneLedger(ledger),
      auditText: auditTextFor(proposal, "rejected", reason)
    };
  }
  const nextLedger = validation.nextLedger;
  if (!isPlainObject(nextLedger) || validateCompanionLedger(nextLedger).length) {
    const reason = "Validator returned an invalid ledger.";
    const rejected = resolveProposal(proposal, "rejected", now, { reason });
    return {
      ok: false,
      code: "invalid-ledger-result",
      error: reason,
      proposal: rejected,
      ledger: cloneLedger(ledger),
      auditText: auditTextFor(proposal, "rejected", reason)
    };
  }
  const expected = computeExpectedLedger(proposal.request, ledger);
  if (!expected.approved) {
    const reason = expected.reason || "Proposal is not valid for the current ledger.";
    const rejected = resolveProposal(proposal, "rejected", now, { reason });
    return {
      ok: false,
      code: expected.code || "rejected",
      error: reason,
      proposal: rejected,
      ledger: cloneLedger(ledger),
      auditText: auditTextFor(proposal, "rejected", reason)
    };
  }
  if (canonicalLedger(nextLedger) !== canonicalLedger(expected.nextLedger)) {
    const reason = "Validator result would change value outside the approved proposal.";
    const rejected = resolveProposal(proposal, "rejected", now, { reason });
    return {
      ok: false,
      code: "invariant-violation",
      error: reason,
      proposal: rejected,
      ledger: cloneLedger(ledger),
      auditText: auditTextFor(proposal, "rejected", reason)
    };
  }
  const confirmed = resolveProposal(proposal, "confirmed", now, {
    receipt: {
      proposalId: proposal.id,
      kind: proposal.kind,
      totalCost: proposal.totalCost,
      appliedAt: now
    }
  });
  return {
    ok: true,
    code: "confirmed",
    proposal: confirmed,
    ledger: cloneLedger(expected.nextLedger),
    auditText: auditTextFor(proposal, "confirmed")
  };
}

export function cancelCompanionProposal(proposal, { now = Date.now(), reason = "" } = {}) {
  const proposalErrors = validateCompanionProposal(proposal);
  if (proposalErrors.length) {
    return { ok: false, code: "invalid-proposal", error: proposalErrors[0], proposal };
  }
  const status = getCompanionProposalStatus(proposal, now);
  if (status === "expired") {
    const expired = resolveProposal(proposal, "expired", now, { reason: "Proposal expired before cancellation." });
    return {
      ok: false,
      code: "expired",
      error: "Proposal has expired.",
      proposal: expired,
      auditText: auditTextFor(proposal, "expired")
    };
  }
  if (status !== "pending") {
    return { ok: false, code: "not-pending", error: "Proposal is no longer pending.", proposal: cloneProposal(proposal) };
  }
  const cancelled = resolveProposal(proposal, "cancelled", now, { reason });
  return {
    ok: true,
    code: "cancelled",
    proposal: cancelled,
    auditText: auditTextFor(proposal, "cancelled")
  };
}

export function formatCompanionLedgerSummary(ledger) {
  if (validateCompanionLedger(ledger).length) return "Local practice ledger unavailable.";
  const tokens = ledger.balances.tokens;
  const tokenLabel = `${tokens} token${tokens === 1 ? "" : "s"}`;
  const items = ledger.inventory.map(item => `${item.itemName} ×${item.quantity}`);
  const inventoryLabel = items.length
    ? `${items.slice(0, 4).join(", ")}${items.length > 4 ? ` +${items.length - 4} more` : ""}`
    : "empty";
  const slots = ledger.schedule.map(slot => `${slot.title} @ ${String(slot.hour).padStart(2, "0")}:00 (${slot.durationMinutes}m)`);
  const scheduleLabel = slots.length
    ? `${slots.slice(0, 3).join(", ")}${slots.length > 3 ? ` +${slots.length - 3} more` : ""}`
    : "none";
  return `Local practice ledger: ${tokenLabel} · inventory: ${inventoryLabel} · schedule: ${scheduleLabel}.`;
}
