import type {
  ApprovalAuditEntry,
  ApprovalDraftItem,
  ApprovalTeamMember,
  ChatMessage,
  ChatThread,
  ConnectedAccount,
  Feature,
  MoatItem,
  NavLink,
  Pillar,
  Product,
  SocialLink,
  TeamMember,
  WorkflowStep,
} from "@/types";

export const siteConfig = {
  name: "FED Labs",
  tagline:
    "Products curated by the FED Society engineering team - built for founders",
  fedMainUrl:
    process.env.NEXT_PUBLIC_FED_MAIN_URL ?? "http://localhost:5173",
  contactEmail: "labs@fedkiit.org",
};

export const heroContent = {
  subtitle:
    "We design and ship software for founders - marketing automation, team tooling, and the infrastructure to grow faster.",
  stats: [
    { label: "Team", value: "FED Engineering" },
    { label: "Focus", value: "Founders" },
    { label: "Status", value: "Shipping" },
  ],
};

export const flagshipProduct = {
  id: "unify",
  name: "Unify",
  fullName: "Unify Agents",
  tagline: "Unified AI agents for founder marketing",
  description:
    "One minimal interface to connect Reddit, X, and more - yours and your team's - then run AI marketing agents that post, engage, and grow on autopilot.",
};

export const navLinks: NavLink[] = [
  { label: "About", href: "#about" },
  { label: "Unify", href: "#unify" },
  { label: "Features", href: "#capabilities" },
  { label: "Contact", href: "#contact" },
];

export const heroRotatingWords = [
  "Innovate.",
  "Build.",
  "Ship.",
  "Empower.",
  "Create.",
  "Deliver.",
];

export const pillars: Pillar[] = [
  {
    title: "Built by",
    highlight: "FED Engineering",
    description:
      "FED Labs is the product studio inside FED Society - we ship tools founders use every day for distribution and growth.",
  },
  {
    title: "Curated for",
    highlight: "founders",
    description:
      "No bloated martech stacks. Unify is opinionated around startup marketing: Reddit seeding, X threads, and team-coordinated social presence.",
  },
  {
    title: "Team-first",
    highlight: "by design",
    description:
      "Connect your accounts and your co-founders' - agents run with clear permissions, approval flows, and a single shared workspace.",
  },
];

export const products: Product[] = [
  {
    id: "unify",
    name: "Unify",
    tagline: flagshipProduct.tagline,
    description: flagshipProduct.description,
    status: "preview",
    icon: "agents",
    featured: true,
    href: "#unify",
    highlights: [
      "Reddit + X connectors",
      "Team account linking",
      "Marketing AI agents",
      "Approval & scheduling",
    ],
  },
  {
    id: "founder-os",
    name: "Founder OS",
    tagline: "Startup intelligence & execution",
    description:
      "Autonomous intelligence infrastructure - simulate outcomes, compound founder memory, and run strategic agents.",
    status: "coming-soon",
    icon: "terminal",
    highlights: ["Digital twin", "AI board room", "Memory graph"],
  },
  {
    id: "event-forge",
    name: "Event Forge",
    tagline: "Hackathons & founder events",
    description:
      "Registration, teams, and live insights - extending FED Society events into cohesive founder experiences.",
    status: "coming-soon",
    icon: "events",
    highlights: ["Live events", "Team tooling", "Sponsor dashboards"],
  },
];

export const teamMembers: TeamMember[] = [
  {
    id: "hardik",
    name: "Hardik",
    role: "Engineering · Unify",
    access: "member",
    status: "online",
  },
  {
    id: "rajatava",
    name: "Rajatava",
    role: "Engineering · Unify",
    access: "member",
    status: "online",
  },
  {
    id: "krishna",
    name: "Krishna",
    role: "Engineering · Unify",
    access: "member",
    status: "away",
  },
];

export const connectedAccounts: ConnectedAccount[] = [
  {
    platform: "reddit",
    handle: "u/founder_alex",
    owner: "You",
    status: "connected",
  },
  {
    platform: "reddit",
    handle: "u/sarah_pm",
    owner: "Sarah · Co-founder",
    status: "connected",
  },
  {
    platform: "x",
    handle: "@buildinpublic",
    owner: "You",
    status: "connected",
  },
  {
    platform: "x",
    handle: "@sarahbuilds",
    owner: "Sarah · Co-founder",
    status: "connected",
  },
  {
    platform: "linkedin",
    handle: "Company page",
    owner: "Team",
    status: "pending",
  },
];

export const chatThreads: ChatThread[] = [
  {
    id: "launch-campaign",
    title: "Launch campaign",
    preview: "Draft launch posts and refine the tone.",
    messages: [
      {
        id: "reddit-a1",
        role: "assistant",
        content:
          "I can help shape a launch campaign from one brief. Share the product, audience, and tone, then I will turn it into draft posts you can review.",
      },
      {
        id: "reddit-u1",
        role: "user",
        content:
          "We are launching a founder marketing workspace. Make the copy practical and not hype-heavy.",
      },
      {
        id: "reddit-a2",
        role: "assistant",
        content:
          "**Draft direction:** lead with the pain of managing scattered marketing tools, then show Unify as a single chat workspace for planning, drafting, and coordinating posts.\n\nI would keep the hook founder-first and end with a question that invites feedback.",
      },
    ],
  },
  {
    id: "launch-thread",
    title: "Launch thread outline",
    preview: "Turn launch notes into a short thread.",
    messages: [
      {
        id: "x-a1",
        role: "assistant",
        content:
          "Let us turn the launch into a tight thread. I will keep each post short, concrete, and easy to edit before your team schedules it.",
      },
      {
        id: "x-u1",
        role: "user",
        content:
          "Create a 6-part outline around why founders need one place to plan marketing.",
      },
      {
        id: "x-a2",
        role: "assistant",
        content:
          "**Thread outline:**\n1. The problem: marketing work is split across too many tools.\n2. The cost: context gets lost between idea, draft, approval, and post.\n3. The shift: chat becomes the planning surface.\n4. The workflow: brief, draft, review, schedule.\n5. The team angle: co-founders stay aligned.\n6. The close: invite founders to test the preview.",
      },
    ],
  },
  {
    id: "engage-replies",
    title: "Engagement replies",
    preview: "Prepare thoughtful replies from context.",
    messages: [
      {
        id: "engage-a1",
        role: "assistant",
        content:
          "Paste a mention, comment, or objection here. I will draft a reply that sounds helpful, specific, and human.",
      },
      {
        id: "engage-u1",
        role: "user",
        content:
          "Someone asked how this is different from a scheduling tool.",
      },
      {
        id: "engage-a2",
        role: "assistant",
        content:
          "**Reply draft:** Scheduling tools help you publish after the work is done. Unify starts earlier: it helps plan the campaign, draft the content, coordinate the team, and then hand things off for scheduling.",
      },
    ],
  },
];

export const chatSeedMessages: ChatMessage[] = [
  {
    id: "m1",
    role: "assistant",
    content:
      "Hi - I'm your Unify marketing agent. I can help shape campaign briefs, launch posts, reply drafts, and team-ready content. What would you like to work on?",
  },
];

export const chatSuggestedPrompts = [
  "Draft a launch announcement",
  "Plan a 6-part founder story",
  "Turn product notes into campaign copy",
  "Write replies to common objections",
];

export const chatMockReply =
  "Here is a clean draft path:\n\n**Campaign angle** - Position Unify as a focused chat workspace for founder marketing, not another dashboard.\n\n**Next step** - I can turn this into a launch post, a short thread outline, or a reply set for your team to review.";

export const agentRuns = [
  {
    name: "Reddit seeding",
    platform: "Reddit",
    status: "Running",
    detail: "4 subreddits · founder + Sarah",
  },
  {
    name: "X launch thread",
    platform: "X",
    status: "Scheduled",
    detail: "Tomorrow 9:00 AM · 6 posts",
  },
  {
    name: "Engagement replies",
    platform: "X",
    status: "Draft",
    detail: "Awaiting approval",
  },
];

export const features: Feature[] = [
  {
    id: "unified-ui",
    title: "AI chat interface",
    teaser: "ChatGPT-style agent chat - draft campaigns, get post ideas, and approve actions in conversation.",
    icon: "agent",
  },
  {
    id: "reddit",
    title: "Reddit connections",
    teaser: "Link your Reddit and teammates' accounts for coordinated community marketing.",
    icon: "reddit",
  },
  {
    id: "x",
    title: "X (Twitter) automation",
    teaser: "Schedule threads, replies, and engagement runs from a single command center.",
    icon: "xLogo",
  },
  {
    id: "team",
    title: "Team member accounts",
    teaser: "Invite co-founders and grant per-platform permissions - everyone posts in sync.",
    icon: "team",
  },
  {
    id: "connect",
    title: "Multi-platform connect",
    teaser: "OAuth-ready connectors for Reddit, X, LinkedIn, and more channels on the roadmap.",
    icon: "connect",
  },
  {
    id: "schedule",
    title: "Smart scheduling",
    teaser: "Queue posts across accounts with timezone-aware windows and rate limits.",
    icon: "schedule",
  },
  {
    id: "approval",
    title: "Approval workflows",
    teaser:
      "Review, edit, approve, or reject AI drafts before publishing — solo checkpoints or role-based team guardrails.",
    icon: "approval",
  },
  {
    id: "analytics",
    title: "Run analytics",
    teaser: "Track impressions, replies, and conversion signals per agent and per account.",
    icon: "analytics",
  },
];

export const workflowSteps: WorkflowStep[] = [
  {
    step: 1,
    title: "Connect accounts",
    description:
      "Link Reddit, X, and other platforms - yours and each team member's - in under a minute.",
  },
  {
    step: 2,
    title: "Configure agents",
    description:
      "Pick marketing agents for seeding, threads, or engagement. Set voice, subreddits, and guardrails.",
  },
  {
    step: 3,
    title: "Automate & approve",
    description:
      "Agents draft and schedule. You approve when needed. Everything runs from one minimal dashboard.",
  },
];

export const moatItems: MoatItem[] = [
  { label: "Team-scoped permissions" },
  { label: "Cross-platform orchestration" },
  { label: "Founder-tuned agent prompts" },
  { label: "Audit log for every post" },
];

export const socialLinks: SocialLink[] = [
  {
    label: "LinkedIn",
    href: "https://www.linkedin.com/company/fedkiit/",
  },
  {
    label: "Instagram",
    href: "https://www.instagram.com/fedkiit?igsh=amNpM3UxMjE1d3Iy",
  },
  {
    label: "X (Twitter)",
    href: "http://twitter.com/federation_kiit",
  },
  {
    label: "YouTube",
    href: "https://youtube.com/@federationkiit",
  },
  {
    label: "Medium",
    href: "http://medium.com/@fedkiit",
  },
];

export const footerExploreLinks: NavLink[] = [
  { label: "About", href: "#about" },
  { label: "Unify", href: "#unify" },
  { label: "Features", href: "#capabilities" },
  { label: "Contact", href: "#contact" },
];

export const statusLabels: Record<
  Product["status"],
  { label: string; className: string }
> = {
  live: {
    label: "Live",
    className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
  },
  preview: {
    label: "In preview",
    className: "border-accent-orange/30 bg-accent-orange/10 text-accent-orange",
  },
  "coming-soon": {
    label: "Coming soon",
    className: "border-white/15 bg-white/5 text-text-muted",
  },
};

export const approvalTeamMembers: ApprovalTeamMember[] = [
  {
    id: "alex",
    name: "Alex Rivera",
    title: "Founder · Workspace Admin",
    role: "admin",
    canApprove: true,
    canPublish: true,
    platforms: ["reddit", "x", "linkedin"],
  },
  {
    id: "sarah",
    name: "Sarah Chen",
    title: "Co-founder · Brand Reviewer",
    role: "reviewer",
    canApprove: true,
    canPublish: true,
    platforms: ["reddit", "x", "linkedin"],
  },
  {
    id: "hardik",
    name: "Hardik Patel",
    title: "Growth Ops · Contributor",
    role: "contributor",
    canApprove: false,
    canPublish: false,
    platforms: ["reddit", "x"],
  },
  {
    id: "rajatava",
    name: "Rajatava Das",
    title: "Product Lead · Reviewer",
    role: "reviewer",
    canApprove: true,
    canPublish: false,
    platforms: ["x", "linkedin"],
  },
];

export const approvalDrafts: ApprovalDraftItem[] = [
  {
    id: "draft-reddit-seeding",
    title: "r/SaaS founder pain-point post",
    platform: "reddit",
    targetHandle: "u/founder_alex",
    channelLabel: "r/SaaS",
    agentName: "Growth agent",
    objective: "Product discovery & feedback",
    scheduledFor: "Today · 4:30 PM",
    status: "pending",
    assignedReviewerId: "sarah",
    content:
      "Most early-stage teams don't fail at product—they burn hours jumping between Notion docs, Reddit tabs, and schedulers just to get one launch post out. We built Unify so founders can brief an AI agent in one chat, review every draft before it ships, and keep co-founders aligned in one queue. Curious how your team handles pre-publish checks today?",
    checkpoints: {
      brandIdentity: true,
      communicationStyle: true,
      marketingObjective: false,
    },
    updatedAt: "2m ago",
  },
  {
    id: "draft-x-launch-thread",
    title: "X launch thread (6-part story)",
    platform: "x",
    targetHandle: "@buildinpublic",
    channelLabel: "X · Main feed",
    agentName: "Launch agent",
    objective: "Waitlist signups",
    scheduledFor: "Tomorrow · 9:00 AM",
    status: "pending",
    assignedReviewerId: "alex",
    content:
      "1/ Marketing shouldn't feel like herding 6 browser tabs.\n\n2/ Between Reddit seeding, X threads, and co-founder approvals, great launch ideas die in Slack DMs.\n\n3/ With Unify, AI agents draft platform-native posts—and nothing goes live until you or your designated reviewer signs off.",
    checkpoints: {
      brandIdentity: true,
      communicationStyle: false,
      marketingObjective: true,
    },
    updatedAt: "14m ago",
  },
  {
    id: "draft-engage-reply",
    title: "Engagement reply on scheduling tools",
    platform: "x",
    targetHandle: "@sarahbuilds",
    channelLabel: "X · Reply thread",
    agentName: "Engage agent",
    objective: "Positioning clarity",
    scheduledFor: "Today · 6:15 PM",
    status: "changes_requested",
    assignedReviewerId: "sarah",
    content:
      "Scheduling tools only help after the copy is finished. Unify starts upstream: plan the campaign in chat, let the agent draft in your voice, and route through team approval before anything is scheduled.",
    checkpoints: {
      brandIdentity: true,
      communicationStyle: true,
      marketingObjective: true,
    },
    reviewerNote:
      "Keep the tone conversational and add a concrete example of Reddit + X team guardrails.",
    updatedAt: "38m ago",
  },
  {
    id: "draft-linkedin-recap",
    title: "LinkedIn weekly founder memo",
    platform: "linkedin",
    targetHandle: "FED Labs",
    channelLabel: "LinkedIn · Company page",
    agentName: "Launch agent",
    objective: "Brand authority",
    scheduledFor: "Thu · 11:00 AM",
    status: "approved",
    assignedReviewerId: "alex",
    content:
      "Automated marketing only works when founders trust what goes out under their name. That's why every AI agent run in Unify includes structured brand checkpoints and role-based publishing controls—whether you're shipping solo or with a team.",
    checkpoints: {
      brandIdentity: true,
      communicationStyle: true,
      marketingObjective: true,
    },
    updatedAt: "1h ago",
  },
  {
    id: "draft-reddit-hype",
    title: "r/startups promo announcement",
    platform: "reddit",
    targetHandle: "u/founder_alex",
    channelLabel: "r/startups",
    agentName: "Growth agent",
    objective: "Awareness",
    scheduledFor: "Blocked",
    status: "rejected",
    assignedReviewerId: "alex",
    content:
      "🚀 GAME CHANGER ALERT!! Replace your entire marketing department overnight with 10x autonomous AI bots!! Sign up right now!",
    checkpoints: {
      brandIdentity: false,
      communicationStyle: false,
      marketingObjective: true,
    },
    reviewerNote:
      "Too hype-heavy and violates community guidelines—conflicts with FED Labs' practical founder voice.",
    updatedAt: "2h ago",
  },
];

export const approvalAuditSeed: ApprovalAuditEntry[] = [
  {
    id: "audit-1",
    draftId: "draft-reddit-seeding",
    draftTitle: "r/SaaS founder pain-point post",
    actor: "Growth agent",
    actorRole: "AI Agent",
    action: "generated",
    detail: "Generated draft for r/SaaS and held at pre-publish checkpoint.",
    timestamp: "15:18",
  },
  {
    id: "audit-2",
    draftId: "draft-engage-reply",
    draftTitle: "Engagement reply on scheduling tools",
    actor: "Sarah Chen",
    actorRole: "Reviewer",
    action: "changes_requested",
    detail: "Requested a concrete Reddit + X guardrail example before publishing.",
    timestamp: "14:45",
  },
  {
    id: "audit-3",
    draftId: "draft-linkedin-recap",
    draftTitle: "LinkedIn weekly founder memo",
    actor: "Alex Rivera",
    actorRole: "Admin",
    action: "approved",
    detail: "Approved all 3 brand checkpoints and queued for Thu · 11:00 AM.",
    timestamp: "14:10",
  },
  {
    id: "audit-4",
    draftId: "draft-reddit-hype",
    draftTitle: "r/startups promo announcement",
    actor: "Alex Rivera",
    actorRole: "Admin",
    action: "rejected",
    detail: "Blocked off-brand promotional copy from publishing.",
    timestamp: "13:20",
  },
];

export const approvalSampleDrafts: Omit<
  ApprovalDraftItem,
  "id" | "status" | "updatedAt"
>[] = [
  {
    title: "r/Entrepreneurship workflow breakdown",
    platform: "reddit",
    targetHandle: "u/sarah_pm",
    channelLabel: "r/Entrepreneurship",
    agentName: "Growth agent",
    objective: "Community engagement",
    scheduledFor: "Fri · 10:30 AM",
    assignedReviewerId: "sarah",
    content:
      "When two co-founders share brand accounts, the hardest part isn't writing posts—it's making sure automated replies still sound like you. Here is our 3-step review checklist before any AI-drafted post leaves the workspace.",
    checkpoints: {
      brandIdentity: true,
      communicationStyle: true,
      marketingObjective: false,
    },
  },
  {
    title: "X product changelog spotlight",
    platform: "x",
    targetHandle: "@buildinpublic",
    channelLabel: "X · Main feed",
    agentName: "Launch agent",
    objective: "Feature adoption",
    scheduledFor: "Tomorrow · 2:00 PM",
    assignedReviewerId: "alex",
    content:
      "Shipped role-based approval guardrails in Unify today: admins assign platform reviewers, contributors iterate on AI drafts, and nothing publishes until the checkpoint turns green.",
    checkpoints: {
      brandIdentity: true,
      communicationStyle: true,
      marketingObjective: true,
    },
  },
  {
    title: "LinkedIn team alignment note",
    platform: "linkedin",
    targetHandle: "FED Labs",
    channelLabel: "LinkedIn · Company page",
    agentName: "Engage agent",
    objective: "Founder trust",
    scheduledFor: "Mon · 9:30 AM",
    assignedReviewerId: "rajatava",
    content:
      "Speed without guardrails creates brand noise. Unify pairs AI drafting speed with structured human checkpoints—built for solo founders and lean teams who care about every word they publish.",
    checkpoints: {
      brandIdentity: true,
      communicationStyle: false,
      marketingObjective: true,
    },
  },
];
