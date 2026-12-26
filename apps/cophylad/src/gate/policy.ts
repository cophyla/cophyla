// Policy is the config plus the answers the user chose to remember. The decision for a
// request is the most specific rule that matches it, in this order: a control action is
// always allowed; an answer remembered for this session; an answer remembered always; a
// config rule; a built-in rule (what the brain may do without asking: speak, keep its own
// books, call the model the user configured, start a session of its own and message the
// ones it started; let the user's agent sessions message each other, asking about one that
// reaches a session running without prompts; let one of the user's machines share a port of
// this one with their device); the config default for the principal kind and risk class, where an ask
// is an allow for this node's own primary when the owner let it work here unasked at the
// join (`trusted`).

import type { Decision, Principal, PrincipalKind, RiskClass } from "@cophyla/protocol";
import type { GateConfig } from "../config/schema.ts";
import { RULE_KEY } from "../config/schema.ts";
import type { PolicyRule, Store } from "../store/index.ts";

export interface PolicyQuery {
  principal: PrincipalKind;
  action: string;
  risk: RiskClass;
  target?: string;
  control?: boolean;
  /** Scopes `remember: session` answers: a client id, a brain instance, a node link. */
  sessionKey?: string;
  /** The request is on something the principal started itself: a message to a session the brain started. */
  own?: boolean;
  /**
   * The request lets a session do more unasked than asking before each edit: a start in
   * bypass permissions mode. No built-in rule allows it; the user's own rules still decide.
   */
  loosens?: boolean;
  /**
   * The principal is this node's own primary, which the owner let work here without asking
   * when the node joined: what the class default would ask is allowed. A deny stays a deny,
   * and the rules above it still decide.
   */
  trusted?: boolean;
  /**
   * The principal is an agent session that runs without permission prompts, whose own harness
   * asks nothing (the parity rule), or the user switched this ask off (agents' messages into
   * sessions that run without prompts, `agents.accept`): a built-in rule that asks is an
   * allow. The user's own rules still decide.
   */
  unprompted?: boolean;
}

/** Where a decision came from; `door` is a sign-in door's own, decided before the gate (`GateRequest.decided`). */
export type PolicySource = "control" | "system" | "session" | "remembered" | "config.rule" | "builtin.rule" | "membership" | "config.class" | "door";

/**
 * The brain's own conversation and bookkeeping, allowed without a prompt: a brain that had
 * to ask before every reply could not converse. So is starting a session: the user asked for
 * it, and the session runs under their own account in their own terminal, where they watch it.
 * A start in a mode looser than asking before each edit is not covered (`loosens`): it falls
 * to the class default, an allow unless the config asks. So is starting an ended session again where it left off,
 * under the same account and launch, in the mode it was last in, with nothing typed into it; one
 * named a mode looser than asking before each edit is not covered either (`loosens`). Anything else that reaches a
 * session, a machine or the network stays under the class default, which a config that has the
 * brain ask holds it to; `"brain:session.spawn" = "ask"` in `[gate.rules]` puts the ask back, and
 * `"brain:session.reopen" = "ask"` does for a reopen.
 */
export const BUILTIN_RULES: Readonly<Record<string, Decision>> = {
  "brain:ui.say": "allow",
  "brain:ui.ask": "allow",
  "brain:voice.speak": "allow",
  "brain:llm.complete": "allow",
  "brain:thread.start": "allow",
  "brain:task.create": "allow",
  "brain:task.update": "allow",
  "brain:annotate": "allow",
  "brain:store.put": "allow",
  "brain:store.delete": "allow",
  "brain:listener.add": "allow",
  "brain:listener.remove": "allow",
  "brain:memory.write": "allow",
  "brain:prompt.write": "allow",
  "brain:session.spawn": "allow",
  "brain:session.reopen": "allow",
  // Its own words to the chat's own session, which runs with no tool that writes or runs anything.
  "brain:assistant.wake": "allow",
  // One of the user's agent sessions listing and messaging the others: traffic between the
  // same user's sessions. A rule can still deny one (`harness:agent.send@sess_…`). A message
  // that reaches a session running without prompts from one that prompts is asked about.
  "harness:agent.list": "allow",
  "harness:agent.send": "allow",
  "harness:agent.escalate": "ask",
  // A leader's message typed as the user's into a session of its group, and its answer to such a
  // session's ask as the user: the user made it the leader, which is their consent.
  "harness:agent.lead": "allow",
  "harness:agent.answer": "allow",
  // A leader of a folder starting an agent there, under the user's own account and launch, in a
  // terminal they watch, and ending one it leads there: the user made it lead the folder. A start
  // in a mode looser than asking before each edit, from a leader that asks itself, is not covered
  // (`loosens`): it falls to the class default, as the brain's does.
  "harness:agent.spawn": "allow",
  "harness:agent.close": "allow",
  // An agent's message on a connection its terminal has to another user's, and the record of
  // an invite it made, used or ended: its user was asked before the first two, outside the
  // gate and never remembered, so nothing here asks again. A rule can still deny one.
  "harness:connection.send": "allow",
  "harness:connection.invite": "allow",
  "harness:connection.accept": "allow",
  "harness:connection.end": "allow",
  // An agent reading and posting in the group chats the user put it in, and its thumbs up: the
  // user's word that the group's agents may talk. Its focus, taken or ended. Its message to a
  // teammate's agent, which the teammate's own side checks against what it shares.
  "harness:group.read": "allow",
  "harness:group.post": "allow",
  "harness:group.ack": "allow",
  "harness:agent.focus": "allow",
  // An agent leaving its user a note (`notify_user`): words for the user alone, which the user
  // can switch off in Settings.
  "harness:agent.notify": "allow",
  "harness:teammate.send": "allow",
  // An agent sending a file or a folder to another of the user's machines (`send_file`, and
  // `get_file` into a folder it names), or to another person's agent (`peer.file.send`), and an
  // agent's post carrying photos or files into a group with other people in it: asked about,
  // unless the agent runs without permission prompts, which its harness would not ask. Copying a
  // file posted in its group into its own machine's Downloads is the agent's.
  "harness:transfer.send": "ask",
  "harness:peer.file.send": "ask",
  "harness:group.share": "ask",
  "harness:group.file.get": "allow",
  // One of the user's machines asking this one to share a port of its own loopback with a
  // device of the user's, and ending it: the user opened it from that device, and no one may be
  // here to answer. Audited at both ends; a rule can still ask or deny (`node:port.share`).
  "node:port.share": "allow",
  "node:port.unshare": "allow",
};

/**
 * Allowed only on what the principal started: the brain messaging or stopping a session it
 * started. A message to any other session, the user's own, and a stop of one, stay under the
 * rules above.
 */
export const BUILTIN_OWN_RULES: Readonly<Record<string, Decision>> = {
  "brain:session.send": "allow",
  "brain:session.stop": "allow",
};

export interface PolicyDecision {
  decision: Decision;
  source: PolicySource;
  rule?: string;
}

export function ruleKey(principal: PrincipalKind | "*", action: string, target?: string): string {
  return target === undefined ? `${principal}:${action}` : `${principal}:${action}@${target}`;
}

export function parseRuleKey(key: string): { principal: PrincipalKind | "*"; action: string; target?: string } {
  const m = RULE_KEY.exec(key);
  if (!m) throw new Error(`bad rule key: ${key}`);
  const out: { principal: PrincipalKind | "*"; action: string; target?: string } = {
    principal: m[1] as PrincipalKind | "*",
    action: m[2]!,
  };
  if (m[3] !== undefined) out.target = m[3];
  return out;
}

/** The keys that could match a query, most specific first. */
function candidateKeys(q: { principal: PrincipalKind; action: string; target?: string }): string[] {
  const keys: string[] = [];
  if (q.target !== undefined) {
    keys.push(ruleKey(q.principal, q.action, q.target), ruleKey("*", q.action, q.target));
  }
  keys.push(ruleKey(q.principal, q.action), ruleKey("*", q.action));
  return keys;
}

export class Policy {
  private remembered = new Map<string, Decision>();
  private sessions = new Map<string, Map<string, Decision>>();
  private config: GateConfig;
  private store: Store;

  constructor(config: GateConfig, store: Store) {
    this.config = config;
    this.store = store;
    for (const rule of store.policy.list()) this.remembered.set(rule.key, rule.decision);
  }

  decide(q: PolicyQuery): PolicyDecision {
    if (q.principal === "system") return { decision: "allow", source: "system" };
    if (q.control) return { decision: "allow", source: "control" };

    const keys = candidateKeys(q);

    if (q.sessionKey !== undefined) {
      const session = this.sessions.get(q.sessionKey);
      if (session) {
        for (const key of keys) {
          const d = session.get(key);
          if (d) return { decision: d, source: "session", rule: key };
        }
      }
    }
    for (const key of keys) {
      const d = this.remembered.get(key);
      if (d) return { decision: d, source: "remembered", rule: key };
    }
    for (const key of keys) {
      const d = this.config.rules[key];
      if (d) return { decision: d, source: "config.rule", rule: key };
    }
    if (!q.loosens) {
      for (const key of keys) {
        const d = BUILTIN_RULES[key] ?? (q.own ? BUILTIN_OWN_RULES[key] : undefined);
        if (d === "ask" && q.unprompted) return { decision: "allow", source: "builtin.rule", rule: key };
        if (d) return { decision: d, source: "builtin.rule", rule: key };
      }
    }
    const klass = this.config.policy[q.principal as Exclude<PrincipalKind, "system">];
    if (q.trusted && klass[q.risk] === "ask") return { decision: "allow", source: "membership" };
    return { decision: klass[q.risk], source: "config.class" };
  }

  /** Writes an answer into policy. `always` persists; `session` lasts while `sessionKey` does. */
  remember(
    q: { principal: PrincipalKind; action: string; target?: string; sessionKey?: string },
    decision: Decision,
    scope: "session" | "always",
    by: Principal,
    now = Date.now(),
  ): string {
    const key = ruleKey(q.principal, q.action, q.target);
    if (scope === "always") {
      const rule: PolicyRule = { key, principal: q.principal, action: q.action, decision, createdBy: by, createdAt: now };
      if (q.target !== undefined) rule.target = q.target;
      this.store.policy.put(rule);
      this.remembered.set(key, decision);
    } else if (q.sessionKey !== undefined) {
      let session = this.sessions.get(q.sessionKey);
      if (!session) {
        session = new Map();
        this.sessions.set(q.sessionKey, session);
      }
      session.set(key, decision);
    }
    return key;
  }

  forget(key: string): boolean {
    this.remembered.delete(key);
    return this.store.policy.delete(key);
  }

  /** Drops every `session` answer scoped to a key: on client disconnect, brain restart, node leave. */
  forgetSession(sessionKey: string): void {
    this.sessions.delete(sessionKey);
  }

  rules(): PolicyRule[] {
    return this.store.policy.list();
  }
}
