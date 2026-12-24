const fs = require('fs');

const files = [
  'src/app/dashboard/[workspaceId]/page.tsx',
  'src/app/dashboard/[workspaceId]/team/page.tsx',
  'src/app/dashboard/[workspaceId]/calendar/page.tsx',
  'src/app/dashboard/[workspaceId]/content/page.tsx',
  'src/app/dashboard/[workspaceId]/content/new/page.tsx',
  'src/app/dashboard/[workspaceId]/content/[postId]/page.tsx',
  'src/app/dashboard/[workspaceId]/settings/page.tsx',
  'src/app/dashboard/[workspaceId]/activity/page.tsx',
];

for (const file of files) {
  let content = fs.readFileSync(file, 'utf8');
  content = content.replace(/from "..\/layout"/g, 'from "../DashboardLayout"');
  content = content.replace(/from "..\/\.\.\/layout"/g, 'from "../../DashboardLayout"');
  content = content.replace(/from ".\/layout"/g, 'from "./DashboardLayout"');
  fs.writeFileSync(file, content);
  console.log('Updated:', file);
}
console.log('Done');