const fs = require('fs');

// Fix invitations route
let content = fs.readFileSync('src/app/api/workspaces/[id]/invitations/route.ts', 'utf8');
content = content.replace(/data: JSON\.stringify\(\{/g, 'data: {');
content = content.replace(/permissions: JSON\.stringify\(validated\.permissions \|\| \{\}\)/, 'permissions: validated.permissions || {}');
content = content.replace(/token,/g, 'token,');
content = content.replace(/expiresAt,/g, 'expiresAt,');
content = content.replace(/data: JSON\.stringify\(\{/g, 'data: {');
fs.writeFileSync('src/app/api/workspaces/[id]/invitations/route.ts', content);
console.log('Fixed invitations route');

// Fix members route
content = fs.readFileSync('src/app/api/workspaces/[id]/members/route.ts', 'utf8');
content = content.replace(/data: JSON\.stringify\(\{/g, 'data: {');
content = content.replace(/permissions: JSON\.stringify\(validated\.permissions\)/g, 'permissions: validated.permissions');
fs.writeFileSync('src/app/api/workspaces/[id]/members/route.ts', content);
console.log('Fixed members route');

// Fix posts route
content = fs.readFileSync('src/app/api/workspaces/[id]/posts/route.ts', 'utf8');
content = content.replace(/data: JSON\.stringify\(\{/g, 'data: {');
content = content.replace(/scheduledAt: validated\.scheduledAt \? JSON\.stringify\(new Date\(validated\.scheduledAt\)\) : null/g, 'scheduledAt: validated.scheduledAt ? new Date(validated.scheduledAt) : null');
fs.writeFileSync('src/app/api/workspaces/[id]/posts/route.ts', content);
console.log('Fixed posts route');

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

// Fix members route permissions
content = fs.readFileSync('src/app/api/workspaces/[id]/members/route.ts', 'utf8');
content = content.replace(/permissions: JSON\.stringify\(validated\.permissions\)/g, 'permissions: validated.permissions');
fs.writeFileSync('src/app/api/workspaces/[id]/members/route.ts', content);
console.log('Fixed members route permissions');

console.log('Done fixing API routes');