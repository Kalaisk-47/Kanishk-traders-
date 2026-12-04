require("dotenv").config();

const { countOwners, createOwner } = require("../models/ownerModel");
const { hashPassword } = require("../utils/password");
const { closePool } = require("../config/db");

const MIN_USERNAME_LENGTH = 3;
const MIN_PASSWORD_LENGTH = 8;

/**
 * Initializes the sole owner account using OWNER_USERNAME and OWNER_PASSWORD
 * from environment variables. Refuses to create a second owner account.
 */
async function seedOwner() {
  const rawUsername = process.env.OWNER_USERNAME || "";
  const rawPassword = process.env.OWNER_PASSWORD || "";
  const username = rawUsername.trim();

  if (username.length < MIN_USERNAME_LENGTH) {
    throw new Error(
      `OWNER_USERNAME must be set and at least ${MIN_USERNAME_LENGTH} characters long.`
    );
  }

  if (rawPassword.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `OWNER_PASSWORD must be set and at least ${MIN_PASSWORD_LENGTH} characters long.`
    );
  }

  try {
    const existingCount = await countOwners();
    if (existingCount > 0) {
      console.log("Owner account already exists. Skipping creation (single-owner rule enforced).");
      return;
    }

    const passwordHash = await hashPassword(rawPassword);
    const owner = await createOwner({ username, passwordHash });
    console.log(`Owner account created successfully (id: ${owner.id}, username: ${owner.username}).`);
  } finally {
    await closePool();
  }
}

seedOwner().catch((error) => {
  console.error("Failed to seed owner account:", error.message);
  process.exitCode = 1;
});
