const fs = require('fs');

const filePath = 'src/app/dashboard/[workspaceId]/settings/settings-content.tsx';
let content = fs.readFileSync(filePath, 'utf8');

// Fix the malformed fragment
content = content.replace('<>"space-y-4">', '<>');

// Fix the closing fragment if needed
content = content.replace('        </>\n        </TabsContent>', '        </>\n        </TabsContent>');

fs.writeFileSync(filePath, content);
console.log('Fixed fragment');