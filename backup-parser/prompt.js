import { createInterface } from "node:readline";

/**
 * Ask the user a yes/no question via the terminal.
 * Resolves `true` for 'y' / 'yes', `false` for 'n' / 'no'.
 * @param {string} question
 * @returns {Promise<boolean>}
 */
export function askYesNo(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(`${question} (y/n) `, (answer) => {
      rl.close();
      const normalized = answer.trim().toLowerCase();
      resolve(normalized === "y" || normalized === "yes");
    });
  });
}

export async function askReadyToUpload() {
  const ready = await askYesNo("Are you ready to upload all activities to the API?");
  if (!ready) {
    console.log("Upload cancelled by user.");
    process.exit(0);
  }
}
