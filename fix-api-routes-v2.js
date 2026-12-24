const fs = require('fs');

// Fix invitations route
let content = fs.readFileSync('src/app/api/workspaces/[id]/invitations/route.ts', 'utf8');
content = content.replace(/data: JSON\.stringify\(\{/g, 'data: {');
content = content.replace(/permissions: JSON\.stringify\(validated\.permissions \|\| \{\}\)/, 'permissions: validated.permissions || {}');
content = content.replace(/data: JSON\.stringify\(\{/g, 'data: {');
fs.writeFileSync('src/app/api/workspaces/[id]/invitations/route.ts', content);
console.log('Fixed invitations route');

// Fix workspace route
content = fs.readFileSync('src/app/api/workspaces/route.ts', 'utf8');
content = content.replace(/data: JSON\.stringify\(\{/g, 'data: {');
content = content.replace(/description: validated\.description,/g, 'description: validated.description,');
content = content.replace(/data: JSON\.stringify\(\{/g, 'data: {');
fs.writeFileSync('src/app/api/workspaces/route.ts', content);
console.log('Fixed workspace route');

// Fix social accounts route
content = fs.readFileSync('src/app/api/workspaces/[id]/social-accounts/route.ts', 'utf8');
content = content.replace(/data: JSON\.stringify\(\{/g, 'data: {');
content = content.replace(/ownerId: session\.user\.id,/g, 'ownerId: session.user.id,');
fs.writeFileSync('src/app/api/workspaces/[id]/social-accounts/route.ts', content);
console.log('Fixed social accounts route');

// Fix social account detail route
content = fs.readFileSync('src/app/api/workspaces/[id]/social-accounts/[accountId]/route.ts', 'utf8');
content = content.replace(/data: JSON\.stringify\(\{/g, 'data: {');
content = content.replace(/tokenExpiresAt: validated\.tokenExpiresAt \? JSON\.stringify\(new Date\(validated\.tokenExpiresAt\)\) : null/g, 'tokenExpiresAt: validated.tokenExpiresAt ? new Date(validated.tokenExpiresAt) : null');
fs.writeFileSync('src/app/api/workspaces/[id]/social-accounts/[accountId]/route.ts', content);
console.log('Fixed social account detail route');

// Fix cron publish route
content = fs.readFileSync('src/app/api/cron/publish/route.ts', 'utf8');
content = content.replace(/data: JSON\.stringify\(\{/g, 'data: {');
content = content.replace(/status: JSON\.stringify\('publishing'\)/g, "status: 'publishing'");
content = content.replace(/lastAttemptAt: JSON\.stringify\(new Date\(\)\)/g, 'lastAttemptAt: new Date()');
content = content.replace(/data: JSON\.stringify\(\{/g, 'data: {');
content = content.replace(/status: JSON\.stringify\('published'\)/g, "status: 'published'");
content = content.replace(/platformPostId: job\.platformPostId,/g, 'platformPostId: job.platformPostId,');
content = content.replace(/publishedAt: JSON\.stringify\(new Date\(\)\)/g, 'publishedAt: new Date()');
content = content.replace(/data: JSON\.stringify\(\{/g, 'data: {');
content = content.replace(/status: JSON\.stringify\('published'\)/g, "status: 'published'");
content = content.replace(/data: JSON\.stringify\(\{/g, 'data: {');
content = content.replace(/status: JSON\.stringify\('failed'\)/g, "status: 'failed'");
fs.writeFileSync('src/app/api/cron/publish/route.ts', content);
console.log('Fixed cron publish route');

// Fix post detail route
content = fs.readFileSync('src/app/api/workspaces/[id]/posts/[postId]/route.ts', 'utf8');
content = content.replace(/data: JSON\.stringify\(\{/g, 'data: {');
content = content.replace(/reviewerId: validated\.reviewerId,/g, 'reviewerId: validated.reviewerId,');
fs.writeFileSync('src/app/api/workspaces/[id]/posts/[postId]/route.ts', content);
console.log('Fixed post detail route');

// Fix post approve route
content = fs.readFileSync('src/app/api/workspaces/[id]/posts/[postId]/approve/route.ts', 'utf8');
content = content.replace(/data: JSON\.stringify\(\{/g, 'data: {');
fs.writeFileSync('src/app/api/workspaces/[id]/posts/[postId]/approve/route.ts', content);
console.log('Fixed post approve route');

// Fix posts route
content = fs.readFileSync('src/app/api/workspaces/[id]/posts/route.ts', 'utf8');
content = content.replace(/data: JSON\.stringify\(\{/g, 'data: {');
content = content.replace(/scheduledAt: validated\.scheduledAt \? JSON\.stringify\(new Date\(validated\.scheduledAt\)\) : null/g, 'scheduledAt: validated.scheduledAt ? new Date(validated.scheduledAt) : null');
fs.writeFileSync('src/app/api/workspaces/[id]/posts/route.ts', content);
console.log('Fixed posts route');

// Fix social account detail route
content = fs.readFileSync('src/app/api/workspaces/[id]/social-accounts/[accountId]/route.ts', 'utf8');
content = content.replace(/data: JSON\.stringify\(\{/g, 'data: {');
content = content.replace(/tokenExpiresAt: validated\.tokenExpiresAt \? JSON\.stringify\(new Date\(validated\.tokenExpiresAt\)\) : null/g, 'tokenExpiresAt: validated.tokenExpiresAt ? new Date(validated.tokenExpiresAt) : null');
fs.writeFileSync('src/app/api/workspaces/[id]/social-accounts/[accountId]/route.ts', content);
console.log('Fixed social account detail route (again)');

// Fix workspace route
content = fs.readFileSync('src/app/api/workspaces/route.ts', 'utf8');
content = content.replace(/data: JSON\.stringify\(\{/g, 'data: {');
fs.writeFileSync('src/app/api/workspaces/route.ts', content);
console.log('Fixed workspace route (again)');

// Fix social accounts route
content = fs.readFileSync('src/app/api/workspaces/[id]/social-accounts/route.ts', 'utf8');
content = content.replace(/data: JSON\.stringify\(\{/g, 'data: {');
fs.writeFileSync('src/app/api/workspaces/[id]/social-accounts/route.ts', content);
console.log('Fixed social accounts route (again)');

// Fix social account detail route
content = fs.readFileSync('src/app/api/workspaces/[id]/social-accounts/[accountId]/route.ts', 'utf8');
content = content.replace(/data: JSON\.stringify\(\{/g, 'data: {');
fs.writeFileSync('src/app/api/workspaces/[id]/social-accounts/[accountId]/route.ts', content);
console.log('Fixed social account detail route (again)');

// Fix cron publish route data fields
content = fs.readFileSync('src/app/api/cron/publish/route.ts', 'utf8');
content = content.replace(/data: \{ status: 'publishing', lastAttemptAt: new Date\(\) \},/g, "data: { status: 'publishing', lastAttemptAt: new Date() },");
content = content.replace(/data: \{ status: 'published', platformPostId: job\.platformPostId, publishedAt: new Date\(\) \},/g, "data: { status: 'published', platformPostId: job.platformPostId, publishedAt: new Date() },");
content = content.replace(/data: \{ status: 'published', platformPostId: job\.platformPostId, publishedAt: new Date\(\) \},/g, "data: { status: 'published', platformPostId: job.platformPostId, publishedAt: new Date() },");
content = content.replace(/data: \{ status: 'failed' \},/g, "data: { status: 'failed' },");
fs.writeFileSync('src/app/api/cron/publish/route.ts', content);
console.log('Fixed cron publish route data fields');

// Fix notification data fields to use JSON.stringify
content = fs.readFileSync('src/app/api/workspaces/[id]/posts/[postId]/route.ts', 'utf8');
content = content.replace(/data: \{ postId: post\.id \},/g, 'data: JSON.stringify({ postId: post.id }),');
fs.writeFileSync('src/app/api/workspaces/[id]/posts/[postId]/route.ts', content);
console.log('Fixed post detail route notification data');

content = fs.readFileSync('src/app/api/workspaces/[id]/posts/route.ts', 'utf8');
content = content.replace(/data: \{ postId: post\.id \},/g, 'data: JSON.stringify({ postId: post.id }),');
fs.writeFileSync('src/app/api/workspaces/[id]/posts/route.ts', content);
console.log('Fixed posts route notification data');

content = fs.readFileSync('src/app/api/workspaces/[id]/posts/[postId]/approve/route.ts', 'utf8');
content = content.replace(/data: \{ postId, approvalId: approval\.id \},/g, 'data: JSON.stringify({ postId, approvalId: approval.id }),');
content = content.replace(/data: \{ postId, approvalId: approval\.id, reason: validated\.comment \},/g, 'data: JSON.stringify({ postId, approvalId: approval.id, reason: validated.comment }),');
fs.writeFileSync('src/app/api/workspaces/[id]/posts/[postId]/approve/route.ts', content);
console.log('Fixed post approve route notification data');

content = fs.readFileSync('src/app/api/workspaces/[id]/posts/[postId]/schedule/route.ts', 'utf8');
content = content.replace(/data: \{ postId, scheduledAt: validated\.scheduledAt \},/g, 'data: JSON.stringify({ postId, scheduledAt: validated.scheduledAt }),');
fs.writeFileSync('src/app/api/workspaces/[id]/posts/[postId]/schedule/route.ts', content);
console.log('Fixed post schedule route notification data');

content = fs.readFileSync('src/app/api/workspaces/[id]/posts/route.ts', 'utf8');
content = content.replace(/data: \{ postId: post\.id \},/g, 'data: JSON.stringify({ postId: post.id }),');
fs.writeFileSync('src/app/api/workspaces/[id]/posts/route.ts', content);
console.log('Fixed posts route notification data (again)');

content = fs.readFileSync('src/app/api/workspaces/[id]/invitations/route.ts', 'utf8');
content = content.replace(/data: \{ invitationId: invitation\.id, workspaceId: id \},/g, 'data: JSON.stringify({ invitationId: invitation.id, workspaceId: id }),');
fs.writeFileSync('src/app/api/workspaces/[id]/invitations/route.ts', content);
console.log('Fixed invitations route notification data');

content = fs.readFileSync('src/app/api/workspaces/[id]/members/route.ts', 'utf8');
content = content.replace(/data: \{ memberId: userId, newRole: validated\.role \},/g, 'data: JSON.stringify({ memberId: userId, newRole: validated.role }),');
fs.writeFileSync('src/app/api/workspaces/[id]/members/route.ts', content);
console.log('Fixed members route notification data');

content = fs.readFileSync('src/app/api/workspaces/[id]/social-accounts/route.ts', 'utf8');
content = content.replace(/data: \{ platform: validated\.platform, accountName: validated\.accountName \},/g, 'data: JSON.stringify({ platform: validated.platform, accountName: validated.accountName }),');
fs.writeFileSync('src/app/api/workspaces/[id]/social-accounts/route.ts', content);
console.log('Fixed social accounts route notification data');

content = fs.readFileSync('src/app/api/workspaces/[id]/social-accounts/[accountId]/route.ts', 'utf8');
content = content.replace(/data: \{ userId: validated\.userId, \.\.\.validated \},/g, 'data: JSON.stringify({ userId: validated.userId, ...validated }),');
fs.writeFileSync('src/app/api/workspaces/[id]/social-accounts/[accountId]/route.ts', content);
console.log('Fixed social account detail route notification data');

content = fs.readFileSync('src/app/api/workspaces/route.ts', 'utf8');
content = content.replace(/data: \{ platform: validated\.platform, accountName: validated\.accountName \},/g, 'data: JSON.stringify({ platform: validated.platform, accountName: validated.accountName }),');
fs.writeFileSync('src/app/api/workspaces/route.ts', content);
console.log('Fixed workspace route notification data');

content = fs.readFileSync('src/app/api/workspaces/[id]/invitations/route.ts', 'utf8');
content = content.replace(/data: \{ status: 'ACCEPTED', recipientId: session\.user\.id, acceptedAt: new Date\(\) \},/g, "data: JSON.stringify({ status: 'ACCEPTED', recipientId: session.user.id, acceptedAt: new Date() }),");
content = content.replace(/data: \{ status: 'EXPIRED' \},/g, "data: JSON.stringify({ status: 'EXPIRED' }),");
content = content.replace(/data: \{ status: 'REVOKED' \},/g, "data: JSON.stringify({ status: 'REVOKED' }),");
fs.writeFileSync('src/app/api/workspaces/[id]/invitations/route.ts', content);
console.log('Fixed invitations route notification data (again)');

content = fs.readFileSync('src/app/api/invitations/[token]/route.ts', 'utf8');
content = content.replace(/data: \{ status: 'EXPIRED' \},/g, "data: JSON.stringify({ status: 'EXPIRED' }),");
content = content.replace(/data: \{ status: 'REVOKED' \},/g, "data: JSON.stringify({ status: 'REVOKED' }),");
content = content.replace(/data: \{ status: 'ACCEPTED', recipientId: session\.user\.id, acceptedAt: new Date\(\) \},/g, "data: JSON.stringify({ status: 'ACCEPTED', recipientId: session.user.id, acceptedAt: new Date() }),");
content = content.replace(/data: \{ status: 'ACCEPTED', recipientId: session\.user\.id, acceptedAt: new Date\(\) \},/g, "data: JSON.stringify({ status: 'ACCEPTED', recipientId: session.user.id, acceptedAt: new Date() }),");
fs.writeFileSync('src/app/api/invitations/[token]/route.ts', content);
console.log('Fixed invitations token route notification data');

content = fs.readFileSync('src/app/api/cron/publish/route.ts', 'utf8');
content = content.replace(/data: \{ status: 'publishing', lastAttemptAt: new Date\(\) \},/g, "data: { status: 'publishing', lastAttemptAt: new Date() },");
content = content.replace(/data: \{ status: 'published', platformPostId: job\.platformPostId, publishedAt: new Date\(\) \},/g, "data: { status: 'published', platformPostId: job.platformPostId, publishedAt: new Date() },");
content = content.replace(/data: \{ status: 'published', platformPostId: job\.platformPostId, publishedAt: new Date\(\) \},/g, "data: { status: 'published', platformPostId: job.platformPostId, publishedAt: new Date() },");
content = content.replace(/data: \{ status: 'failed' \},/g, "data: { status: 'failed' },");
fs.writeFileSync('src/app/api/cron/publish/route.ts', content);
console.log('Fixed cron publish route data fields (again)');

// Fix metadata fields
content = fs.readFileSync('src/app/api/workspaces/[id]/invitations/route.ts', 'utf8');
content = content.replace(/metadata: \{ email: validated\.email, role: validated\.role \},/g, 'metadata: JSON.stringify({ email: validated.email, role: validated.role }),');
fs.writeFileSync('src/app/api/workspaces/[id]/invitations/route.ts', content);
console.log('Fixed invitations route metadata');

content = fs.readFileSync('src/app/api/workspaces/[id]/members/route.ts', 'utf8');
content = content.replace(/metadata: \{ previousRole: targetMember\.role, newRole: validated\.role \},/g, 'metadata: JSON.stringify({ previousRole: targetMember.role, newRole: validated.role }),');
fs.writeFileSync('src/app/api/workspaces/[id]/members/route.ts', content);
console.log('Fixed members route metadata');

content = fs.readFileSync('src/app/api/workspaces/[id]/posts/route.ts', 'utf8');
content = content.replace(/metadata: \{ platforms: validated\.platforms, status: validated\.status \},/g, 'metadata: JSON.stringify({ platforms: validated.platforms, status: validated.status }),');
fs.writeFileSync('src/app/api/workspaces/[id]/posts/route.ts', content);
console.log('Fixed posts route metadata');

content = fs.readFileSync('src/app/api/workspaces/[id]/posts/[postId]/approve/route.ts', 'utf8');
content = content.replace(/metadata: \{ comment: validated\.comment \},/g, 'metadata: JSON.stringify({ comment: validated.comment }),');
fs.writeFileSync('src/app/api/workspaces/[id]/posts/[postId]/approve/route.ts', content);
console.log('Fixed post approve route metadata');

content = fs.readFileSync('src/app/api/workspaces/[id]/posts/[postId]/schedule/route.ts', 'utf8');
content = content.replace(/metadata: \{ scheduledAt: validated\.scheduledAt, accounts: validated\.socialAccountIds \},/g, 'metadata: JSON.stringify({ scheduledAt: validated.scheduledAt, accounts: validated.socialAccountIds }),');
fs.writeFileSync('src/app/api/workspaces/[id]/posts/[postId]/schedule/route.ts', content);
console.log('Fixed post schedule route metadata');

content = fs.readFileSync('src/app/api/workspaces/[id]/social-accounts/route.ts', 'utf8');
content = content.replace(/metadata: \{ platform: validated\.platform, accountName: validated\.accountName \},/g, 'metadata: JSON.stringify({ platform: validated.platform, accountName: validated.accountName }),');
fs.writeFileSync('src/app/api/workspaces/[id]/social-accounts/route.ts', content);
console.log('Fixed social accounts route metadata');

content = fs.readFileSync('src/app/api/workspaces/[id]/social-accounts/[accountId]/route.ts', 'utf8');
content = content.replace(/metadata: \{ userId: validated\.userId, \.\.\.validated \},/g, 'metadata: JSON.stringify({ userId: validated.userId, ...validated }),');
fs.writeFileSync('src/app/api/workspaces/[id]/social-accounts/[accountId]/route.ts', content);
console.log('Fixed social account detail route metadata');

content = fs.readFileSync('src/app/api/workspaces/route.ts', 'utf8');
content = content.replace(/metadata: \{ platform: validated\.platform, accountName: validated\.accountName \},/g, 'metadata: JSON.stringify({ platform: validated.platform, accountName: validated.accountName }),');
fs.writeFileSync('src/app/api/workspaces/route.ts', content);
console.log('Fixed workspace route metadata');

content = fs.readFileSync('src/app/api/workspaces/[id]/posts/[postId]/route.ts', 'utf8');
content = content.replace(/metadata: validated\./g, 'metadata: JSON.stringify(validated.');
fs.writeFileSync('src/app/api/workspaces/[id]/posts/[postId]/route.ts', content);
console.log('Fixed post detail route metadata');

console.log('Done fixing all API routes');