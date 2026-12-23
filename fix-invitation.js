const fs = require('fs');

let content = fs.readFileSync('src/app/api/invitations/[token]/route.ts', 'utf8');

// Fix the JSON.stringify issues
content = content.replace(/data: JSON\.stringify\(\{ status: 'EXPIRED' \},/g, "data: { status: 'EXPIRED' },");
content = content.replace(/data: JSON\.stringify\(\{ status: 'ACCEPTED', recipientId: session\.user\.id, acceptedAt: new Date\(\) \},/g, "data: { status: 'ACCEPTED', recipientId: session.user.id, acceptedAt: new Date() },");
content = content.replace(/data: JSON\.stringify\(\{ status: 'REVOKED' \},/g, "data: { status: 'REVOKED' },");

fs.writeFileSync('src/app/api/invitations/[token]/route.ts', content);
console.log('Fixed invitation route');