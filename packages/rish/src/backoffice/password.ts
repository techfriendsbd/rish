import { randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { passwordCharacters, validStaffPassword } from "./contracts.ts";

const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 32, options, (error, key) => error ? reject(error) : resolve(key));
  });
}

export async function hashStaffPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `scrypt:${salt.toString("hex")}:${key.toString("hex")}`;
}

export async function verifyStaffPassword(password: string, hash: string) {
  const parts = /^scrypt:([a-f0-9]{32}):([a-f0-9]{64})$/.exec(hash);
  if (!parts) return false;
  return timingSafeEqual(await derive(password, Buffer.from(parts[1], "hex")), Buffer.from(parts[2], "hex"));
}

export function generateSuperadminPassword() {
  let password: string;
  do {
    password = Array.from({ length: 12 }, () => passwordCharacters[randomInt(passwordCharacters.length)]).join("");
  } while (!validStaffPassword(password, true));
  return password;
}
