// The `cophyla-agents` MCP server's words, defined once in `agent-tools.json`: its name, the
// instructions every session is given with it, and its tools: listing and messaging the
// user's other sessions (and teammates' open agents), sending a file or a folder to one, to
// another of the user's machines or to another person's agent, making, using and ending a
// connection to another user's, reading and posting in group chats (photos and files too) and
// copying a file posted there, taking focus, a leader answering an ask as the user in a
// session it leads, a leader of a folder starting an agent there and ending one (`spawn_agent`,
// `close_agent`), leaving the user a note (`notify_user`), and answering them by voice
// (`voice_reply`). The native shim (`apps/mcp`) embeds the same file, to answer a
// session started while the daemon is down; cophylad serves it otherwise.

import definition from "../agent-tools.json";

export type AgentToolName = "list_agents" | "send_message" | "send_file" | "create_invite" | "accept_invite" | "end_connection" | "read_group" | "post_group" | "ack_post" | "search_group" | "get_file" | "focus" | "answer_ask" | "spawn_agent" | "close_agent" | "notify_user" | "voice_reply";

/** The longest a voice reply's text may be: about three minutes said. */
export const VOICE_REPLY_MAX = 3000;

/** The group chat tools, focus and notes, kept by the primary: a secondary's sessions call them through it (`group.tool`). */
export const GROUP_TOOLS = ["read_group", "search_group", "post_group", "ack_post", "get_file", "focus", "notify_user"] as const;
export type GroupToolName = (typeof GROUP_TOOLS)[number];

/** A leader of a folder's tools, kept by the primary with the leaders: a secondary's sessions call them through it (`lead.tool`). */
export const LEAD_TOOLS = ["spawn_agent", "close_agent"] as const;
export type LeadToolName = (typeof LEAD_TOOLS)[number];

export interface AgentTool {
  name: AgentToolName;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: Record<string, unknown>;
}

/** The server's name in every harness's configuration; the chat's own session's is `cophyla`. */
export const AGENT_MCP_SERVER = definition.server;
/** What the server tells a session at `initialize`: the envelope, and what a message may and may not do. */
export const AGENT_MCP_INSTRUCTIONS = definition.instructions;
export const AGENT_TOOLS = definition.tools as AgentTool[];
