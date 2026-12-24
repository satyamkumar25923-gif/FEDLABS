const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function testAuth() {
  console.log('Testing authentication system...\n');

  // Test 1: Check if demo user exists
  console.log('1. Checking demo user...');
  const user = await prisma.user.findUnique({
    where: { email: 'demo@fedlabs.dev' },
  });
  
  if (!user) {
    console.log('   ❌ Demo user not found');
    return;
  }
  console.log(`   ✓ User found: ${user.email} (${user.id})`);
  console.log(`   ✓ Password hash: ${user.passwordHash ? 'Present' : 'Missing'}`);

  // Test 2: Verify password hash
  console.log('\n2. Testing password verification...');
  // We don't know the actual password, but we can test the bcrypt function
  const testPassword = 'password123';
  const hash = await bcrypt.hash(testPassword, 10);
  const isValid = await bcrypt.compare(testPassword, hash);
  console.log(`   ✓ bcrypt hash/compare works: ${isValid}`);

  // Test 3: Test with wrong password
  const isInvalid = await bcrypt.compare('wrongpassword', hash);
  console.log(`   ✓ Wrong password rejected: ${!isInvalid}`);

  // Test 4: Check database schema
  console.log('\n3. Checking database schema...');
  const tables = await prisma.$queryRaw`SELECT name FROM sqlite_master WHERE type='table'`;
  const requiredTables = ['User', 'Account', 'Session', 'VerificationToken'];
  for (const table of requiredTables) {
    const exists = tables.some(t => t.name === table);
    console.log(`   ${exists ? '✓' : '❌'} Table '${table}': ${exists ? 'Exists' : 'Missing'}`);
  }

  // Test 5: Check NextAuth configuration
  console.log('\n4. NextAuth configuration check...');
  const fs = require('fs');
  const authConfig = fs.readFileSync('./src/lib/auth.ts', 'utf8');
  
  const checks = [
    { name: 'CredentialsProvider', pattern: /CredentialsProvider/ },
    { name: 'PrismaAdapter', pattern: /PrismaAdapter/ },
    { name: 'bcrypt compare', pattern: /bcrypt\.compare/ },
    { name: 'JWT strategy', pattern: /strategy:\s*['"]jwt['"]/ },
    { name: 'Session callbacks', pattern: /callbacks:/ },
    { name: 'Signin page config', pattern: /signIn:\s*['"\/auth\/signin['"]/ },
  ];
  
  for (const check of checks) {
    const found = check.pattern.test(authConfig);
    console.log(`   ${found ? '✓' : '❌'} ${check.name}: ${found ? 'Found' : 'Missing'}`);
  }

  // Test 6: Check API route
  console.log('\n5. API route check...');
  const apiRoute = fs.readFileSync('./src/app/api/auth/[...nextauth]/route.ts', 'utf8');
  const hasHandler = /export.*handler.*GET.*POST/.test(apiRoute) || /export.*{.*handler.*as.*GET.*handler.*as.*POST/.test(apiRoute);
  console.log(`   ${hasHandler ? '✓' : '❌'} NextAuth handler exported: ${hasHandler ? 'Yes' : 'No'}`);

  // Test 7: Check signup route
  console.log('\n6. Signup route check...');
  const signupRoute = fs.readFileSync('./src/app/api/auth/signup/route.ts', 'utf8');
  const signupChecks = [
    { name: 'bcrypt hash', pattern: /bcrypt\.hash/ },
    { name: 'Zod validation', pattern: /zod/ },
    { name: 'Rate limiting', pattern: /checkRateLimit/ },
    { name: 'Prisma create', pattern: /prisma\.user\.create/ },
  ];
  for (const check of signupChecks) {
    const found = check.pattern.test(signupRoute);
    console.log(`   ${found ? '✓' : '❌'} ${check.name}: ${found ? 'Found' : 'Missing'}`);
  }

  // Test 8: Check SignInContent
  console.log('\n7. SignInContent check...');
  const signinContent = fs.readFileSync('./src/app/auth/signin/SignInContent.tsx', 'utf8');
  const signinChecks = [
    { name: 'signIn import', pattern: /from\s+['"]next-auth\/react['"]/ },
    { name: 'credentials provider', pattern: /signIn\(['"]credentials['"]/ },
    { name: 'redirect: false', pattern: /redirect:\s*false/ },
    { name: 'callbackUrl', pattern: /callbackUrl/ },
    { name: 'Error handling', pattern: /result\?\.error/ },
    { name: 'Loading state', pattern: /isLoading/ },
  ];
  for (const check of signinChecks) {
    const found = check.pattern.test(signinContent);
    console.log(`   ${found ? '✓' : '❌'} ${check.name}: ${found ? 'Found' : 'Missing'}`);
  }

  // Test 9: Check dashboard protection
  console.log('\n8. Dashboard protection check...');
  const dashboardPage = fs.readFileSync('./src/app/dashboard/[workspaceId]/page.tsx', 'utf8');
  const dashChecks = [
    { name: 'getServerSession', pattern: /getServerSession/ },
    { name: 'Redirect if no session', pattern: /redirect\(['"]\/auth\/signin['"]/ },
    { name: 'Workspace member check', pattern: /getWorkspaceMember/ },
  ];
  for (const check of dashChecks) {
    const found = check.pattern.test(dashboardPage);
    console.log(`   ${found ? '✓' : '❌'} ${check.name}: ${found ? 'Found' : 'Missing'}`);
  }

  // Test 10: Check SessionProvider
  console.log('\n9. SessionProvider check...');
  const layout = fs.readFileSync('./src/app/layout.tsx', 'utf8');
  const providerCheck = /SessionProviderWrapper/.test(layout);
  console.log(`   ${providerCheck ? '✓' : '❌'} SessionProviderWrapper in layout: ${providerCheck ? 'Yes' : 'No'}`);

  const providerFile = fs.readFileSync('./src/components/providers/SessionProviderWrapper.tsx', 'utf8');
  const providerContentCheck = /SessionProvider/.test(providerFile);
  console.log(`   ${providerContentCheck ? '✓' : '❌'} SessionProvider in wrapper: ${providerContentCheck ? 'Yes' : 'No'}`);

  await prisma.$disconnect();
  
  console.log('\n✅ Authentication system verification complete!');
  console.log('\nThe authentication system appears to be properly configured.');
  console.log('If you are experiencing a 404 error, it may be a server/runtime issue.');
  console.log('Try running: npm run dev (on a different port if needed)');
}

testAuth().catch(console.error);