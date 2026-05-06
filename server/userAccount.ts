/**
 * User Account Management
 * Handles profile editing, password changes, and account security
 */

import { hashApiKey, generateSalt, verifyApiKey } from "./security";

/**
 * Password strength validation
 */
export function validatePasswordStrength(password: string): {
  valid: boolean;
  reason?: string;
  score: number;
} {
  if (password.length < 8) {
    return { valid: false, reason: "Password must be at least 8 characters long", score: 0 };
  }

  let score = 0;
  
  // Length bonus
  if (password.length >= 12) score += 2;
  else if (password.length >= 10) score += 1;
  
  // Character variety
  if (/[a-z]/.test(password)) score += 1;
  if (/[A-Z]/.test(password)) score += 1;
  if (/[0-9]/.test(password)) score += 1;
  if (/[^a-zA-Z0-9]/.test(password)) score += 2;
  
  // Common patterns (negative score)
  const commonPatterns = [
    /^password/i,
    /^123456/,
    /^qwerty/i,
    /^admin/i,
    /^letmein/i,
  ];
  
  for (const pattern of commonPatterns) {
    if (pattern.test(password)) {
      return { valid: false, reason: "Password is too common", score: 0 };
    }
  }
  
  if (score < 4) {
    return {
      valid: false,
      reason: "Password is too weak. Use a mix of uppercase, lowercase, numbers, and special characters.",
      score,
    };
  }
  
  return { valid: true, score };
}

/**
 * Hash password with salt
 */
export function hashPassword(password: string, salt: string): string {
  return hashApiKey(password, salt);
}

/**
 * Verify password against hash
 */
export function verifyPassword(password: string, hash: string, salt: string): boolean {
  return verifyApiKey(password, hash, salt);
}

/**
 * Generate password salt
 */
export function generatePasswordSalt(): string {
  return generateSalt();
}

/**
 * Validate profile update data
 */
export function validateProfileUpdate(data: {
  name?: string;
  email?: string;
}): { valid: boolean; reason?: string } {
  if (data.name !== undefined) {
    if (data.name.length === 0) {
      return { valid: false, reason: "Name cannot be empty" };
    }
    if (data.name.length > 255) {
      return { valid: false, reason: "Name is too long (max 255 characters)" };
    }
  }
  
  if (data.email !== undefined) {
    if (data.email.length === 0) {
      return { valid: false, reason: "Email cannot be empty" };
    }
    
    // Basic email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(data.email)) {
      return { valid: false, reason: "Invalid email format" };
    }
    
    if (data.email.length > 320) {
      return { valid: false, reason: "Email is too long (max 320 characters)" };
    }
  }
  
  return { valid: true };
}
