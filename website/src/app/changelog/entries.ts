// Changelog entries, newest first. Used by the page and by the RSS feed.
// Entries before the first public release (v0.1.0) are development milestones, with their commit dates.
export type Entry = {
  /** ISO date (yyyy-mm-dd), also used as the anchor */
  date: string
  title: string
  summary: string
  items: string[]
}

export const ENTRIES: Entry[] = [
  {
    date: "2026-12-19",
    title: "Answers that stay, a better image viewer and tidier terminals",
    summary: "Ladder 0.3.0: what you answered stays in the chat, images open and zoom inside Ladder, and terminals stop piling up.",
    items: [
      "When an agent asks you something, the questions and your answers stay in the chat, also after the turn is done.",
      "Images open fitted to the window. Zoom with a pinch, ⌘ and scroll or ⌘+ and ⌘-, and drag to move around.",
      "Links to pictures and videos outside the session's folder open in Ladder too, instead of your editor.",
      "Terminal tabs stay readable: the state is an icon, and when there are many a menu lists them all and closes the finished ones. The agent's old finished commands close on their own.",
      "Type /plan with a goal in a new chat to get an executable plan right away.",
      "Sessions opened by a plan, a handoff or another agent join the sidebar group of the session they came from.",
      "The agent knows when you write from the phone: it answers briefly and puts text to copy in its own block. Delegated sessions no longer fill the lists on the phone.",
      "Fixed: a session that got new messages before you opened it could show only those, without the rest of the chat.",
      "Fixed: plan limits keep their percentage instead of turning into a plain OK.",
    ],
  },
  {
    date: "2026-12-09",
    title: "Pictures, videos and MCP Apps in the chat",
    summary: "Ladder 0.2.0: what your agent's tools make shows up where you are reading.",
    items: [
      "With Claude, pictures that tools return show under the turn, from an image the agent reads to one an MCP server generates. Click one to see it larger.",
      "When an MCP tool answers with links to pictures or videos, Ladder downloads them and shows them in the chat. Only public https addresses are fetched.",
      "Tools that come with an MCP Apps view show it in the chat, in a sandboxed frame that can reach only the addresses its server declares.",
      "The terminal panel can close the terminals of other sessions, the finished ones or all of them at once.",
      "The live line at the bottom of the chat shows how long the running command has been going.",
    ],
  },
  {
    date: "2026-12-05",
    title: "Ladder on your iPhone",
    summary: "Ladder 0.1.8 and 0.1.9: pair your Mac with the Ladder app for iPhone and follow your agents from anywhere.",
    items: [
      "Settings → Devices pairs your Mac with the Ladder app for iPhone, now on the App Store, with a code and no account. Access from the phone is off until you turn it on; Android follows.",
      "From the phone you approve requests, answer questions, start and follow sessions, and see usage, plan limits, the files each turn changed, branches, pull requests, executable plans and local servers.",
      "Attach PDFs and photos from the phone, and hand a session to another agent when one reaches its limit.",
      "A Live Activity and a widget show who is working and who is waiting, without opening the app.",
      "An error stops counting in the sidebar, the inbox and the project once you have seen the session. The branch map still shows it.",
      "Opening a pull request fills in its title and description, ending with a changelog line.",
      "The agents' slash commands are there right after a restart, and the files tree stays still when you open a folder.",
    ],
  },
  {
    date: "2026-12-02",
    title: "Usage at API prices, PDF attachments and a tidier workspace",
    summary: "Ladder 0.1.7: see what your agents' tokens would cost, attach PDFs, and keep terminals, tabs and errors under control.",
    items: [
      "Settings → Usage shows the tokens of Claude Code and Codex and what they would cost at API prices, by agent, project and model, with a bar per day. It reads the agents' own logs on your Mac, so sessions started outside Ladder count too.",
      "Attach PDFs as well as images. Small PDFs go to Claude inside the message; larger ones, and those for Codex and ACP agents, are saved on your Mac for the agent to read.",
      "Attachments show as compact chips with a small preview; click an image to see it enlarged.",
      "Right-click a file or folder in the files panel: open it, open it in a tab or in your editor, open a terminal there, mention it in the chat, copy its path or show it in Finder.",
      "The terminal panel shows the terminals of the session you are in and of the project; the others are one click away. Tabs scroll when there are many, and a setup that succeeds closes its terminal.",
      "Right-click a session, file or terminal tab to close it, the others, those to the right or all of them.",
      "Opening a session takes you to the bottom, to the first unread message or back where you were reading.",
      "The bottom of the chat says when the agent is waiting for background agents or left commands running.",
      "A new chat no longer pulls you back to it when its session starts while you are working elsewhere.",
      "Errors in Waiting can be marked as read one by one or all together.",
      "A project shows that it is working while its sub-agents run, and subscription marks turn amber near a limit and red when signed out or at the limit.",
    ],
  },
  {
    date: "2026-11-28",
    title: "Commands in visible terminals, sessions that see each other and a localhost mark",
    summary: "Ladder 0.1.6: agents run commands where you can watch them, coordinate with the sessions you started, and Ladder shows what is still running.",
    items: [
      "Shell code blocks in the chat have a Run button: the command runs in a terminal of the session, in its folder or worktree.",
      "Agents run builds, tests, dev servers and scripts in a terminal you can watch, with run_in_terminal, read_terminal and stop_terminal. Plan can't run anything, Ask and Edit ask you first, Full access runs.",
      "Agents see the other sessions of the project, including yours: what each one is doing, the files you both changed, and they can wait for one to finish. A message to a session the agent did not start needs your approval.",
      "The session header shows when an agent is waiting for another session, and when two sessions changed the same files.",
      "A mark next to a project's name when a server listens on localhost from its folder or a worktree, with its ports, Open and Stop.",
      "A session says how many commands its agent left running after the turn, for Claude and Codex.",
      "A delegate that writes files can be moved between Ask, Edit and Full access from its own message box.",
      "Settings → Workspace → Worktrees on disk shows the worktrees left behind, their size and what they still hold, and removes the ones nothing needs. Branches stay; files git ignores go with the folder.",
      "Drag groups, and the sessions inside a group, into the order you want.",
      "The branch menu tells a background command apart from an agent at work in the main checkout.",
    ],
  },
  {
    date: "2026-11-26",
    title: "Agents that work together, executable plans and a ladder command",
    summary: "Ladder 0.1.4 and 0.1.5: hand work from one agent to another, run plans task by task, drive Ladder from the terminal, and one more agent.",
    items: [
      "Hand a session over to another agent with /handoff: the current agent writes a summary and the work continues in a linked session. Hand it back to resume the first one.",
      "Ask another agent for advice with /advisor, or two to four with /committee. They read the work read-only and answer in a card you can send to your agent.",
      "Open a plan as a document, comment on its lines and implement it with any agent.",
      "Agents can delegate a task to an agent from another provider. The delegate runs as a child session in the agent map, and you can stop it, or after a restart resume or dismiss it. Preferred delegates go in [[agents.delegates]] in .ladder/settings.toml.",
      "When an agent reaches its plan limit, a card proposes another agent to continue with. A per-project setting can switch automatically.",
      "Optional cross-review: after a turn with changes, another agent reads the diff and a serious verdict goes back to the first agent.",
      "Executable plans: an agent proposes a plan, you edit and approve it, and each task runs in its own session in dependency order. Writing tasks run in parallel in separate worktrees and are merged back. Stop points, review loops, retry, reassign, skip, recovery after a restart and saved templates.",
      "Type /plan and a goal to ask the agent for an executable plan.",
      "The ladder command (projects, ls, new, send, wait, attach, stop) drives sessions from the terminal, and agents can start and follow sessions the same way, within their own permissions. Install it from Settings → Data and system. Sessions started from the terminal or by another agent show where they came from.",
      "The Claude agent is now called Claude in the app. It still runs the Claude Code CLI.",
      "Grok Build joins the curated agents, with its own sign-in.",
      "The sub-agent map opens as a list, with a graph from left to right when you want to see who started whom. The group of finished agents opens by itself when all of them are done.",
      "Cmd+K clears the terminal when it has focus, and Cmd+Shift+P opens the command palette from anywhere.",
      "A notification for a waiting request now arrives unless that very session is on screen, even if another one in the same project is open.",
      "Claude and Codex keep answering in the language you write in, also when a turn starts from a background task.",
      "The bottom of the sidebar shows your linked subscriptions, and an expired sign-in turns red.",
      "Ladder is open source under the Apache License 2.0, and the app includes the licenses of the third-party software it ships with.",
    ],
  },
  {
    date: "2026-11-24",
    title: "Intel Macs, updates on their own and a branch map",
    summary: "Ladder 0.1.1 to 0.1.3: builds for every Mac that keep themselves up to date.",
    items: [
      "Builds for Intel Macs as well as Apple Silicon.",
      "Installed copies update on their own, with a notice when an update is ready.",
      "A branch map: switch branches from the top bar, and see the main checkout and the history with the same graphics.",
      "The built-in browser opens in a column next to the chat.",
      "Restart agent, for when an agent gets stuck.",
      "Shortcut labels follow your keyboard layout.",
      "Two new dark themes, Carbon and Fern.",
    ],
  },
  {
    date: "2026-11-23",
    title: "Merge with one main action, previews and calmer limits",
    summary: "The merge panel now leads with a single next step, and files you'd normally open elsewhere open in Ladder.",
    items: [
      "The session header shows the branch's git state: ahead, behind, uncommitted changes.",
      "The merge panel has one main action at a time; push and merge always ask for confirmation.",
      "Images, PDFs, audio and video open in a preview inside Ladder.",
      "No cap on active sessions: Ladder warns you as you get close to your plan limits instead.",
    ],
  },
  {
    date: "2026-11-22",
    title: "Accounts, the ACP catalog and ready-to-use worktrees",
    summary: "A big batch of the work that makes Ladder feel like home after a week of daily use.",
    items: [
      "Sign in to Claude, Codex and GitHub from inside Ladder, with more than one account per agent.",
      "A catalog of ACP agents with verified installs: checksum, download host and, where available, the Apple Developer ID.",
      "A built-in browser in tabs, and a browser the agent can drive.",
      "Commit messages, pull request titles and descriptions written by a model.",
      "Session profiles with default model, effort and permission level.",
      "A sub-agent map, with rows in the chat and a detail view.",
      "Project sections, side-by-side sessions and drag and drop in the sidebar.",
      "Customisable shortcuts, with VS Code and Cursor presets.",
      "Readability, external editor, data and system settings.",
      "Worktrees that set themselves up, and dev servers with a port of their own.",
    ],
  },
  {
    date: "2026-11-19",
    title: "Signed builds and plan limits",
    summary: "Ladder is now built, signed and notarized for distribution.",
    items: [
      "Signed and notarized macOS build for Apple Silicon.",
      "Plan limits with refresh, shown right from the message box.",
      "Redesigned approval cards.",
    ],
  },
  {
    date: "2026-11-08",
    title: "Codex, ACP agents and many projects at once",
    summary: "Ladder stops being a Claude Code client and becomes a place for every agent.",
    items: [
      "Codex in chat through its App Server, with its own approval decisions and resumable threads.",
      "Any agent that speaks the Agent Client Protocol, from the official registry or a command of your own.",
      "The Waiting view collects approvals and questions from every project.",
      "macOS notifications, a Dock badge and Do not disturb.",
      "Merge panel with pull request, CI, review comments and conflicts.",
      "Ask a second agent to review the changes of the first.",
      "English by default, with an Italian translation.",
    ],
  },
  {
    date: "2026-11-07",
    title: "The first version",
    summary: "Sessions, chat, diffs and a terminal, in Ladder's own Circuit look.",
    items: [
      "Real projects and Claude Code sessions with your own login, with their state in the sidebar.",
      "Chat with streaming, file references, per-turn changes and checkpoints.",
      "Approvals and questions with shortcuts, an editable message queue and four permission levels.",
      "Inspector with changes, files and history; an integrated terminal.",
      "The Circuit identity and twelve light and dark themes.",
    ],
  },
]

export const formatDate = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })
