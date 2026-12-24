const fs = require('fs');

const filePath = 'src/app/dashboard/[workspaceId]/settings/settings-content.tsx';
let content = fs.readFileSync(filePath, 'utf8');

// Find the line with the problematic pattern and fix it
// The issue is the ternary operator with <div> wrapper in else branch
// Replace the <div className="space-y-4"> with <> in the else branch
// and </div> with </> 

// Find the ternary else branch start
const elseBranchStart = content.indexOf(') : (\n            <div className="space-y-4">');
if (elseBranchStart !== -1) {
  // Replace the <div> with <>
  content = content.slice(0, elseBranchStart + 6) + '<>' + content.slice(elseBranchStart + 6 + '<div className="space-y-4">'.length);
  console.log('Fixed else branch start');
}

// Find the closing </div> before the )}
const closingDivIdx = content.indexOf('          </div>\n        </TabsContent>', elseBranchStart);
if (closingDivIdx !== -1) {
  // Replace </div> with </>
  content = content.slice(0, closingDivIdx) + '        </>' + content.slice(closingDivIdx + '          </div>'.length);
  console.log('Fixed closing div');
}

// Fix the )} to )}
const mapCloseIdx = content.indexOf('            )}');
if (mapCloseIdx !== -1) {
  content = content.slice(0, mapCloseIdx) + '            )}' + content.slice(mapCloseIdx + '            )}'.length);
  console.log('Fixed map close');
}

fs.writeFileSync(filePath, content);
console.log('Done fixing settings-content.tsx');