const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function createTestUser() {
  console.log('Creating test user with known password...\n');
  
  const email = 'test@fedlabs.dev';
  const password = 'testpassword123';
  const name = 'Test User';
  
  // Check if user already exists
  const existing = await prisma.user.findUnique({
    where: { email },
  });
  
  if (existing) {
    console.log(`User ${email} already exists, updating password...`);
    const passwordHash = await bcrypt.hash(password, 10);
    await prisma.user.update({
      where: { email },
      data: { passwordHash },
    });
    console.log('✓ Password updated');
  } else {
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        email,
        name,
        passwordHash,
      },
    });
    console.log(`✓ User created: ${user.email} (${user.id})`);
  }
  
  console.log(`\nTest credentials:`);
  console.log(`Email: ${email}`);
  console.log(`Password: ${password}`);
  
  await prisma.$disconnect();
}

createTestUser().catch(console.error);